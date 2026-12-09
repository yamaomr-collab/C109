/* ========== 共通：スプシ（日別シートの探し方・「集計」の手前まで・列の見出し・ID・アプリ用シート・タイムゾーン） ========== */

function ss_() {
  const id = PROP.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID が未設定です（setupPrototype を実行してください）');
  return SpreadsheetApp.openById(id);
}

function daySheets_(ss) {
  // 1〜3日目それぞれ最初の1枚だけ、日の順に
  const byDay = {};
  ss.getSheets().map(s => s.getName()).forEach(n => {
    const m = n.match(DAY_SHEET_PATTERN);
    if (m && !byDay[m[1]]) byDay[m[1]] = n;
  });
  return Object.keys(byDay).sort().slice(0, MAX_DAYS).map(k => byDay[k]);
}

// 配置の先頭（東・西・南）からホールを推定（ホール列が空のとき）
function hallFromPlace_(place) {
  const c = String(place || '').trim().charAt(0);
  return '東西南'.indexOf(c) >= 0 && c ? c : '';
}

function isYellow_(hex) {
  const m = String(hex || '').match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16));
  // 黄色系（濃い黄色〜薄い黄色）：赤と緑が近く、青が低い
  return r >= 200 && g >= 180 && Math.abs(r - g) <= 45 && b <= Math.min(r, g) - 30;
}

// 日別シートの終わり：アプリが使うのはこの行の上まで（下は人が作った集計の欄）。
// A列が「行を10追加」の行（行を足すチェックボックスの行。集計のすぐ上）か、
// 左の3列のどこかに「集計」「<集計>」「＜集計＞」とだけ書いてある行、
// または A列が「サークル数合計」「未入力サークル数」で始まる行（「＜集計＞」の見出しを消したときの予備）の、先に出てくるほう。
// 「行を10追加→」のように後ろに矢印などを足しても見つける。0始まりの行番号、なければ -1
const SUM_MARK_ = /^[<＜〈【\[]?\s*集計\s*[>＞〉】\]]?$/;
const SUM_LABEL_ = /^(サークル数合計|未入力サークル数)/;

const ADD_MARK_ = /^行を\d+(行)?追加(?![\p{L}\p{N}])/u;

const isAddRow_ = row => ADD_MARK_.test(String(row[0]).normalize('NFKC').replace(/\s/g, ''));

const isSumRow_ = row => row.slice(0, 3).some(v => SUM_MARK_.test(String(v).normalize('NFKC').trim()))
  || SUM_LABEL_.test(String(row[0]).normalize('NFKC').replace(/\s/g, ''));

function sumRowIdx_(values) {
  for (let r = 1; r < values.length; r++) if (isAddRow_(values[r]) || isSumRow_(values[r])) return r;
  return -1;
}

// 日別シートの値（見出し＋「集計」の上まで）。F があれば、集計の欄にうっかり付いたIDを消す
function dayValues_(sh, F) {
  const all = sh.getDataRange().getValues();
  const end = sumRowIdx_(all);
  if (end < 0) return all;
  if (F && F.iid != null) {
    const ids = [];
    for (let r = end; r < all.length; r++) if (/^i[0-9a-z]{6,}$/.test(str_(all[r][F.iid]))) ids.push(r + 1);
    if (ids.length) sh.getRangeList(ids.map(r => colLetter_(F.iid + 1) + r)).clearContent();
  }
  return all.slice(0, end);
}

function fields_(header) {
  const first = header.map(firstLine_);
  const find = names => {
    names = [].concat(names);
    for (const name of names) { const i = first.indexOf(name); if (i >= 0) return i; }
    for (const name of names) { const i = first.findIndex(h => h.indexOf(name) === 0); if (i >= 0) return i; }
    return null;
  };
  const F = {};
  Object.keys(FIELD_HEADERS).forEach(k => { F[k] = find(FIELD_HEADERS[k]); });
  F.m = {};
  members_().forEach(m => { const i = first.indexOf(m); F.m[m] = i < 0 ? null : i; });
  return F;
}

function itemKey_(place, circle, item) { return [place, circle, item].join('|'); }

// 頒布物の固定ID：空欄の行に採番する（人が入力する必要はない）
function newItemId_() { return 'i' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); }

function ensureIds_(sh, F, values) {
  if (F.iid == null) return values;
  const missing = [];
  for (let r = 1; r < values.length; r++) {
    const has = str_(values[r][F.circle]) || str_(values[r][F.item]);
    if (has && !str_(values[r][F.iid])) missing.push(r);
  }
  if (!missing.length) return values;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const col = sh.getRange(2, F.iid + 1, values.length - 1, 1);
    const cur = col.getValues();
    missing.forEach(r => { if (!str_(cur[r - 1][0])) cur[r - 1][0] = newItemId_(); values[r][F.iid] = cur[r - 1][0]; });
    col.setValues(cur);
  } finally {
    lock.releaseLock();
  }
  return values;
}

// 時刻の表示（HH:mm）や締め切りはコードで日本時間（Asia/Tokyo）に固定している。
// ただし、スプシに書く日時（完了時刻・ログなど）はスプシのタイムゾーンで記録されるので、スプシが日本時間でないと時刻がずれて見える。
// GASのプロジェクトのタイムゾーンは、ログの時刻やトリガーの表示に使われる（プロジェクトの設定で変更）
const TZ = 'Asia/Tokyo';

function tzStatus_(ss) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('tz');
  if (hit) return JSON.parse(hit);
  const st = { sheet: ss.getSpreadsheetTimeZone(), script: Session.getScriptTimeZone() };
  cache.put('tz', JSON.stringify(st), 600);
  return st;
}

// 幹部の画面に出す警告（問題がなければ空）
function tzWarn_(ss) {
  try {
    const st = tzStatus_(ss);
    const bad = [];
    if (st.sheet !== TZ) bad.push(`スプシが ${st.sheet}（ファイル → 設定 → タイムゾーンを「(GMT+09:00) 東京」に）`);
    if (st.script !== TZ) bad.push(`GASが ${st.script}（プロジェクトの設定 → タイムゾーンを「(GMT+09:00) 日本標準時 - 東京」に）`);
    return bad.length ? 'タイムゾーンが日本時間ではありません：' + bad.join('／') : '';
  } catch (e) { return ''; }
}

// みんなが事前に触るシート（日別シートなど）だけが見えるように、アプリ用のシートは作った時点で非表示にする。
// 幹部が中身を見たいときは、スプシの「表示 → 非表示のシート」か、showAppSheets を実行
// メンバー表（(幹)メンバー）は幹部が直接さわるので隠さない
const APP_SHEETS = [LOG_SHEET, ORDER_SHEET, GUIDE_SHEET, POST_SHEET, HANDOVER_SHEET, BANK_SHEET, WISH_SHEET,
  SHUTTER_SHEET, MORNING_SHEET, WALLET_SHEET, BANKTX_SHEET, REPORT_SHEET, 'お品書き取得', '振り返り'];

function newSheet_(ss, name) {
  const sh = ss.insertSheet(name);
  try { sh.hideSheet(); } catch (e) { /* 見えるシートが他にないときは隠せない */ }
  return sh;
}

// タブがオレンジ系のシートは、みんなが使うシートなので隠さない
function isOrangeTab_(sh) {
  const m = String(sh.getTabColor() || '').match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16));
  return r >= 200 && g >= 80 && g <= 200 && b <= 100;
}

function hideAppSheets_(ss) {
  APP_SHEETS.forEach(n => {
    const sh = ss.getSheetByName(n);
    if (sh && !sh.isSheetHidden() && !isOrangeTab_(sh)) { try { sh.hideSheet(); } catch (e) {} }
  });
}

// 日別シートで、アプリが書き込む列（状況〜ID）を隠す。みんなが入力する列だけが見えるように
function hideResultColumns_(ss) {
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(firstLine_);
    RESULT_COLS.concat(['振替先']).forEach(c => { const i = header.indexOf(c); if (i >= 0) sh.hideColumns(i + 1); });
  });
}
