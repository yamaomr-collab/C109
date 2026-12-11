/**
 * コミケ買い物管理 試作版 v2（GAS API）
 *
 * ※ Code.gs は gas/ フォルダの .gs をつなげて自動で作っている（node tools/build-gas.js）。
 *    直すときは gas/ の中を直して作り直す。GASに貼るのは Code.gs（1ファイル）のまま
 *
 * - 画面（index.html）は GitHub Pages に置き、このGASはデータの受け渡しだけを行う
 * - ログインは Discord（identify）。「メンバー」シートの Discord ID で誰かを判定する
 *
 * スクリプトプロパティ
 *   SPREADSHEET_ID         … 接続先スプシ（setupPrototype が自動で入れる）
 *   DISCORD_WEBHOOK_URL    … チャンネル通知用 Webhook URL
 *   DISCORD_BOT_TOKEN      … 依頼者へのDM通知用 Bot のトークン（なければWebhookでメンション）
 *   NOTIFY_DONE            … "1" で「購入完了」もチャンネルに通知
 *   NOTIFY_REQUESTER_DONE  … "1" で「購入完了」も依頼者にDM（既定は完売・一部・買わないのみ）
 *   OSHI_FOLDER_ID         … お品書き画像の保存先フォルダ（初回アップロード時に自動作成）
 *   LIST_FOLDER_ID         … 「リスト印刷」で作るPDFの保存先フォルダ（初回に自動作成）
 */

const SERVER_VERSION = '1.4'; // 表示用の版。やまの指示があるまで変えない（index.html の APP_VERSION と同じ値にする）
const PROP = PropertiesService.getScriptProperties();
const LOG_SHEET = '当日ログ';
const MEMBER_SHEET = '(幹)メンバー'; // 旧名「メンバー」や、名前に「メンバー」を含むシートも探す（memberSheet_）
const ORDER_SHEET = '並び順';
const GUIDE_SHEET = '案内';
const POST_SHEET = '投稿';
const HANDOVER_SHEET = '受け渡し';
const BANK_SHEET = '銀行';
const WISH_SHEET = 'リクエスト';
const SHUTTER_SHEET = '抽出';
const SHUTTER_HEADER = ['日', 'ホール列', '並ぶ人', '前後', '初手', '整列時刻', '放出時刻', '記録者'];
const SHUTTER_LINES = ['東1右', '東1左', '東2右', '東2左', '東3右', '東3左', '東7右', '東7中', '東7左', '西右', '西左', '南2右', '南2左'];
// 「欲しい！」の受付締め切り：各日の前日のこの時刻（日本時間）まで。
// スクリプトプロパティ WISH_DEADLINE_TIME（例 "21:00"）があればそちらを優先
const WISH_DEADLINE_TIME = '21:00';
const EVENT_YEAR = 2026, EVENT_MONTH = 12; // 日別シート名の「29日」などを日付にするための年月
const BANK_BUFFER = 20000;
const MORNING_SHEET = '朝の受付';   // 幹部用：カンパ・通行証の受付（1行＝1日×1人）
const MORNING_HEADER = ['日', '名前', 'カンパ額', '通行証', '完了', '完了時刻', '対応者', 'メモ', '並び'];
const WALLET_SHEET = 'カンパ財布'; // 財布の出入り（合計＝財布の中身）
const WALLET_HEADER = ['日時', '日', '区分', '摘要', '金額', '記録者', '操作ID'];
const BANKTX_SHEET = '銀行授受';   // 精算の支払い・受け取りの記録（双方の確認＋証拠画像）
const BANKTX_HEADER = ['ID', '日時', '日', '名前', '区分', '金額', '方法', '記録者', '証拠(ファイルID)', 'メモ', '確認者', '確認時刻', '状態'];
const REPORT_SHEET = '戻り報告';  // 買い物完了（戻り予定）・受け渡し所に到着 の報告
const REPORT_HEADER = ['日', '名前', '種類', '戻り予定', '時刻', '通知先', 'ひとこと'];
// 通行証＝誰のチケットで入るか（例：やま①・やま②）。メンバー表の「○日目通行証」の値が受付の初期値・候補になる。
// ここは、それ以外にいつも候補に出すもの（スタッフは各自で入場）
const PASS_TYPES = ['スタッフ（各自）'];
const PASS_SHARED_OK = ['スタッフ（各自）', '不要']; // 何人に付いても重複の警告を出さないもの
// 日別シート＝「1日目_29日(火)」の形（「1日目_精算」などは日別シートではない）
// 日別シートは「1日目_29日(火)」「2日目_…」「3日目_…」の3枚だけ（4日目以降・「1日目_精算」などは絶対に扱わない）
const DAY_SHEET_PATTERN = /^([1-3])日目_\d{1,2}日/;
const MAX_DAYS = 3;
// 初期メンバー（setupPrototype・メンバーシート新規作成時のみ使用。以降は「メンバー」シートが正）
const DEFAULT_MEMBERS = ['やま', '銀閣', 'がが', '弟', 'カンタ', 'シキサカス', 'トム', '津野', 'じろ', 'あくあ', 'きつね'];
const RESULT_COLS = ['状況', '実際の価格', '購入数', '移行先', '並び始め', '完了時刻', '更新者', '更新時刻', 'メモ', 'お品書き', '内訳', 'ID'];
const LOG_HEADER = ['日時', '日', '行', '操作', '対象', '実行者', '内容', '前の完了からの分', '並び時間(分)', '操作ID', 'ホール', '配置'];
const CLOSED = ['購入済', '一部', '完売', '買わない'];

// 内部キー → 見出し（1行目の最初の行）。配列は別名
const FIELD_HEADERS = {
  place: '配置', circle: 'サークル名', item: '頒布物', price: '価格',
  total: '合計', amount: '必要金額', buyer: '当日買う人', priority: '優先度', order: '順番',
  note: '備考', hall: 'ホール', type: '種類',
  status: '状況', actualPrice: '実際の価格', qty: '購入数', transfer: ['移行先', '振替先'],
  start: '並び始め', done: '完了時刻', updBy: '更新者', updAt: '更新時刻', memo: 'メモ',
  oshi: ['お品書き', 'おしながき'],
  alloc: '内訳', iid: 'ID',
};
const RESULT_KEYS = ['status', 'actualPrice', 'qty', 'transfer', 'start', 'done', 'updBy', 'updAt', 'memo', 'oshi', 'alloc'];

/* ========== 共通：小物（文字・数値・日時・列の記号） ========== */

function firstLine_(h) { return String(h).split('\n')[0].trim(); }

function colLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function str_(v) { return v == null ? '' : String(v).trim(); }

// 「順番」の列：数字ならそのまま。記号（S・A+++・A++・A+・A・B++・B+・B・なし）なら並べる順の数字に
const ORDER_MARKS = ['S', 'A+++', 'A++', 'A+', 'A', 'B++', 'B+', 'B'];
function orderRank_(v) {
  const n = num_(v);
  if (n != null) return n;
  const t = String(v == null ? '' : v).normalize('NFKC').replace(/\s/g, '').toUpperCase();
  if (!t) return null;
  const i = ORDER_MARKS.indexOf(t);
  return i >= 0 ? i + 1 : ORDER_MARKS.length + 1;
}

function num_(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

function iso_(v) { return v instanceof Date ? v.toISOString() : ''; }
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
/* ========== 共通：メンバー表（(幹)メンバー） ========== */

// メンバーシート: A=名前 B=Discord ID C=チーム D=幹部（何か入っていれば幹部）
// メンバー表のシート。「(幹)メンバー」→ 旧名「メンバー」→ 名前に「メンバー」を含む最初のシート
function memberSheet_(ss) {
  ss = ss || ss_();
  return ss.getSheetByName(MEMBER_SHEET) || ss.getSheetByName('メンバー') ||
    ss.getSheets().find(s => s.getName().indexOf('メンバー') >= 0) || null;
}

// メンバー表の新しく作るときの見出し（列は見出しの名前で探すので、順番を入れ替えても動く）
const MEMBER_HEADER = ['名前', 'Discord ID（数字・文字列として入力）', '幹部（○を入れる）',
  '1日目参加チーム\nN/Aならチームに属さないけど参加', '2日目参加チーム\nN/Aならチームに属さないけど参加', '3日目参加チーム\nN/Aならチームに属さないけど参加',
  '1日目通行証', '2日目通行証', '3日目通行証'];

// 見出し（1行目の1行目の文字）から列の位置を探す。0始まり。見つからなければ null
function memberCols_(header) {
  const h = header.map(x => firstLine_(x).normalize('NFKC'));
  const find = re => { const i = h.findIndex(x => re.test(x)); return i >= 0 ? i : null; };
  const byDay = re => { const o = {}; h.forEach((x, i) => { const m = x.match(re); if (m && o[m[1] + '日目'] == null) o[m[1] + '日目'] = i; }); return o; };
  const c = {
    name: find(/^名前/), id: find(/^Discord/i), admin: find(/^幹部/),
    team: find(/^チーム/),                                    // 旧：全日共通のチーム
    teamDay: byDay(/^([1-3])日目参加チーム/), passDay: byDay(/^([1-3])日目通行証/),
  };
  // 見出しが読めない古い表は、昔の並び（名前・ID・チーム・幹部）とみなす
  if (c.name == null && c.id == null) return { name: 0, id: 1, team: 2, admin: 3, teamDay: {}, passDay: {} };
  if (c.name == null) c.name = 0;
  return c;
}

// チーム欄の「無所属」「N/A」「#N/A」「-」「なし」は、チームなし（参加はする）
const noTeam_ = t => !t || /^(#?N\/?A|-|－|ー|なし|無し|無所属|むしょぞく)$/i.test(String(t).normalize('NFKC').trim());

function memberMap_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('members');
  if (c) return JSON.parse(c);
  const sh = memberSheet_();
  if (!sh) throw new Error('メンバー表のシート（(幹)メンバー）が見つかりません');
  const all = sh.getDataRange().getDisplayValues();
  const col = memberCols_(all[0] || []);
  const at = (r, i) => (i == null ? '' : String(r[i] || '').trim());
  const byId = {}, byName = {}, team = {}, admin = {}, names = [], teamDay = {}, passDay = {};
  Object.keys(col.teamDay).forEach(d => { teamDay[d] = {}; });
  Object.keys(col.passDay).forEach(d => { passDay[d] = {}; });
  all.slice(1).forEach(r => {
    const name = at(r, col.name), id = at(r, col.id);
    if (!name) return;
    if (names.indexOf(name) < 0) names.push(name);
    if (id) { byId[id] = name; byName[name] = id; }
    const t = at(r, col.team);
    if (!noTeam_(t)) team[name] = t;
    Object.keys(col.teamDay).forEach(d => { const v = at(r, col.teamDay[d]); if (!noTeam_(v)) teamDay[d][name] = v; });
    Object.keys(col.passDay).forEach(d => { const v = at(r, col.passDay[d]); if (v) passDay[d][name] = v; });
    const a = at(r, col.admin);
    if (a && a.toUpperCase() !== 'FALSE') admin[name] = true;
  });
  const map = { byId, byName, team, teamDay, passDay, admin, names };
  cache.put('members', JSON.stringify(map), 120);
  return map;
}

// その日のチーム（「1日目参加チーム」などの列があればその日の列、なければ全日共通の「チーム」列）
function teamsFor_(mm, day) {
  const d = mm.teamDay && mm.teamDay[dayLabel_(day)];
  if (d) return d;
  return Object.keys(mm.teamDay || {}).length ? {} : (mm.team || {});
}

function members_() { return memberMap_().names; }
/* ========== 共通：日別シートに行を足す（「行を10追加」の上に。書式・数式・集計の範囲も） ========== */

// 最後のデータ行の下の空き行を使う。空き行は「集計」の直前に1行だけ残し（集計の数式の範囲がのびるように）、
// 足りないぶんはその残した空き行の前に挿入する。数式（合計・必要金額など）は最後のデータ行と同じ形で入れる。
// 戻り値：使える行の最初の行番号（1始まり）。そこから n 行が空いている
// force：空き行があっても必ず n 行挿入する（スプシの「行を10追加」。押すたびに増える）
function addDayRows_(sh, n, force) {
  const all = sh.getDataRange().getValues();
  const F = fields_(all[0]);
  const end = sumRowIdx_(all);            // 「集計」の行（0始まり）。なければ -1
  const limit = end < 0 ? all.length : end;
  const has = r => [F.place, F.circle, F.item].some(c => c != null && str_(all[r][c]));
  let lastData = 0;                       // 最後のデータ行（0始まり。0＝見出しだけ）
  for (let r = 1; r < limit; r++) if (has(r)) lastData = r;
  let start = lastData + 2;               // 書き始める行（1始まり）
  if (end >= 0) {
    const blanks = end - lastData - 1;    // データと「集計」のあいだの空き行
    const usable = force ? 0 : Math.max(0, blanks - 1);
    let added = 0;
    if (n > usable) {
      added = n - usable;
      if (blanks >= 1) sh.insertRowsBefore(end, added);   // 残した空き行（＝集計の直前の行。1始まりで end 行目）の前に
      else sh.insertRowsBefore(end + 1, added);           // 空き行がないときは「集計」の行の前に
      if (force) start = blanks >= 1 ? end : end + 1;     // 挿入した行の先頭
    }
    extendSumRanges_(sh, lastData + 1, end + 1, end + 1 + added);
  } else {
    sh.insertRowsAfter(lastData + 1, n);
  }
  // 書式（罫線・文字・表示形式など）とプルダウン（入力規則）を、最後のデータ行からコピーする
  if (lastData >= 1) copyRowFormat_(sh, F, lastData + 1, start, n);
  // 数式を上の行（最後のデータ行）と同じ形で入れる。メンバー列・結果列・ID・配置・サークル名・ホールには入れない
  if (lastData >= 1) {
    const skip = {};
    Object.keys(F.m).forEach(m => { if (F.m[m] != null) skip[F.m[m]] = 1; });
    RESULT_KEYS.concat(['iid', 'place', 'circle', 'hall', 'item', 'price']).forEach(k => { if (F[k] != null) skip[F[k]] = 1; });
    const lastCol = sh.getLastColumn();
    const tpl = sh.getRange(lastData + 1, 1, 1, lastCol).getFormulasR1C1()[0];
    tpl.forEach((f, i) => {
      if (!f || skip[i]) return;
      const rng = sh.getRange(start, i + 1, n, 1);
      // 人が値を入れているセルがあれば、その列はさわらない
      const cur = rng.getValues(), fs = rng.getFormulas();
      if (cur.some((v, j) => v[0] !== '' && !fs[j][0])) return;
      rng.setFormulasR1C1(cur.map(() => [f]));
    });
  }
  return start;
}

// 行の書式をコピー：罫線・文字の大きさ・表示形式・揃え・プルダウン。
// 背景色はコピーしない（配置の黄色＝シャッター、取り込みの青など、行ごとの意味がある色のため）。条件付き書式の範囲ものばす
function copyRowFormat_(sh, F, tplRow, start, n) {
  const cols = sh.getLastColumn();
  const tpl = sh.getRange(tplRow, 1, 1, cols);
  const dst = sh.getRange(start, 1, n, cols);
  const bgs = dst.getBackgrounds();                        // 今の背景色はあとで戻す
  tpl.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  tpl.copyTo(dst, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  dst.setBackgrounds(bgs);
  // 条件付き書式：最後のデータ行で終わっている範囲を、足した行の終わりまでのばす
  const endRow = start + n - 1;
  let changed = false;
  const rules = sh.getConditionalFormatRules().map(rule => {
    const rs = rule.getRanges();
    const out = rs.map(r => {
      const last = r.getLastRow();
      if (r.getRow() <= tplRow && last >= tplRow && last < endRow) { changed = true; return sh.getRange(r.getRow(), r.getColumn(), endRow - r.getRow() + 1, r.getNumColumns()); }
      return r;
    });
    return changed ? rule.copy().setRanges(out).build() : rule;
  });
  if (changed) sh.setConditionalFormatRules(rules);
}

// 集計の欄（終わりの行から下）の数式の範囲をのばす。
// 例：=SUMPRODUCT(D2:D214,P2:P214) で 214 が最後のデータ行なら、行を足したあと D2:D(新しい終わりの行の1つ上) に。
// のばすのは「最後のデータ行〜終わりの行の1つ上」で終わっている範囲だけ（ほかの範囲・1つのセルの参照はさわらない）
//   lastRow1：足す前の最後のデータ行、oldEnd1：足す前の終わりの行、newEnd1：足したあとの終わりの行（どれも1始まり）
function extendSumRanges_(sh, lastRow1, oldEnd1, newEnd1) {
  const last = sh.getLastRow(), cols = sh.getLastColumn();
  if (last < newEnd1 || lastRow1 < 2) return 0;
  const rng = sh.getRange(newEnd1, 1, last - newEnd1 + 1, cols);
  const fs = rng.getFormulas();
  const to = newEnd1 - 1;
  const re = /(\$?[A-Z]{1,3}\$?)(\d+)(\s*:\s*)(\$?[A-Z]{1,3}\$?)(\d+)/g;
  let n = 0;
  fs.forEach((row, i) => row.forEach((f, j) => {
    if (!f) return;
    // 別のシートを指す範囲（'シート名'!A1:B2）はさわらない
    const g = f.replace(/('(?:[^']|'')*'|[^\s(),;:'!=+\-*\/&<>^]+)!(\$?[A-Z]{1,3}\$?\d+(?:\s*:\s*\$?[A-Z]{1,3}\$?\d+)?)/g, m => '\u0000' + encodeURIComponent(m) + '\u0000')
      .replace(re, (m, c1, r1, colon, c2, r2) => {
        const a = Number(r1), b = Number(r2);
        if (a <= lastRow1 && b >= lastRow1 && b < oldEnd1 && b !== to) { n++; return `${c1}${r1}${colon}${c2}${to}`; }
        return m;
      })
      .replace(/\u0000([^\u0000]*)\u0000/g, (m, x) => decodeURIComponent(x));
    if (g !== f) sh.getRange(newEnd1 + i, j + 1).setFormula(g);
  }));
  return n;
}

/* ---------- 日別シートの条件付き書式（アプリが入れるもの） ---------- */
// ・配置に「未入力」（CSV取り込みで a/b がわからなかった）→ 配置のセルを赤く。人が a/b を直すと色が消える
// ・優先度の上限（依頼した人ごと。その人の列に数量が入っている行のサークル数）：S は1つ、A は4つ、B は5つまで。
//   超えた人の、その優先度の行の数量のセルをオレンジに
// 何度呼んでも同じルールは足さない（式が同じものがあれば範囲だけ今の行数に合わせる）
const PRIORITY_LIMITS = { S: 1, A: 4, B: 5 };
const MISSING_AB_COLOR = '#ea9999';
const PRIORITY_OVER_COLOR = '#f9cb9c';

function dayRuleSpecs_(F, last) {
  const want = [];
  if (F.place != null) {
    const a = colLetter_(F.place + 1);
    want.push({ formula: `=REGEXMATCH(TO_TEXT(${a}2),"未入力")`, color: MISSING_AB_COLOR, rect: [2, F.place + 1, last - 1, 1] });
  }
  const mcols = Object.keys(F.m || {}).map(m => F.m[m]).filter(c => c != null).sort((x, y) => x - y); // メンバー表にいても列がない人は null
  if (F.priority != null && F.circle != null && mcols.length) {
    const u = colLetter_(F.priority + 1), b = colLetter_(F.circle + 1);
    const c0 = mcols[0], c1 = mcols[mcols.length - 1], e = colLetter_(c0 + 1);
    Object.keys(PRIORITY_LIMITS).forEach(p => {
      want.push({
        formula: `=AND(${e}2<>"",$${u}2="${p}",COUNTUNIQUEIFS($${b}$2:$${b},$${u}$2:$${u},"${p}",${e}$2:${e},"<>")>${PRIORITY_LIMITS[p]})`,
        color: PRIORITY_OVER_COLOR, rect: [2, c0 + 1, last - 1, c1 - c0 + 1],
      });
    });
  }
  return want;
}

function ensureDayRules_(sh, F) {
  F = F || fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  const last = Math.max(2, dayValues_(sh, F).length); // 「集計」の行の上まで
  const rules = sh.getConditionalFormatRules();
  const formulaOf = r => {
    const c = r.getBooleanCondition();
    return c && String(c.getCriteriaType()) === String(SpreadsheetApp.BooleanCriteria.CUSTOM_FORMULA) ? String(c.getCriteriaValues()[0]) : '';
  };
  const specs = dayRuleSpecs_(F, last);
  // 前の版が入れた優先度のルールで、今の式と違うもの（列の位置がずれていたもの）は外す
  const OURS = /^=AND\([A-Z]+2<>"",\$[A-Z]+2="[SAB]",COUNTUNIQUEIFS\(/;
  const before = rules.length;
  for (let i = rules.length - 1; i >= 0; i--) {
    const f = formulaOf(rules[i]);
    if (OURS.test(f) && !specs.some(w => w.formula === f)) rules.splice(i, 1);
  }
  let changed = rules.length !== before;
  specs.forEach(w => {
    const range = sh.getRange(w.rect[0], w.rect[1], w.rect[2], w.rect[3]);
    const i = rules.findIndex(r => formulaOf(r) === w.formula);
    if (i >= 0) {
      if (rules[i].getRanges().map(r => r.getA1Notation()).join(',') !== range.getA1Notation()) {
        rules[i] = rules[i].copy().setRanges([range]).build(); changed = true;
      }
      return;
    }
    // 先頭に入れる（もとからある書式より優先して見えるように）
    rules.unshift(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(w.formula).setBackground(w.color).setRanges([range]).build());
    changed = true;
  });
  if (changed) sh.setConditionalFormatRules(rules);
}
/* ========== Webアプリ：入口（アプリからの呼び出しを振り分ける） ========== */

function doGet() {
  return json_({ ok: true, msg: 'alive' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  try {
    if (req.action === 'login') return json_(Object.assign({ ok: true }, login_(req.token)));
    const user = auth_(req.token);
    if (!user.member) {
      // 未登録：幹部に登録をお願いできる（IDのコピーは不要）
      if (req.action === 'registerRequest') return json_(Object.assign({ ok: true }, registerRequest_(user, req)));
      // 未登録でも「全員」向けの案内は読める
      return json_({ ok: false, error: 'not_registered', discordId: user.id, discordName: user.username,
        guides: getGuides_(ss_(), 'guest'), requested: !!pendingRegs_()[user.id] });
    }
    switch (req.action) {
      case 'state':
        return json_(stateReply_(user.member, req));
      case 'ops':
        return json_(Object.assign({ ok: true, me: user.member }, applyOps_(user.member, req.ops || [])));
      case 'upload':
        return json_(Object.assign({ ok: true, me: user.member }, uploadOshi_(user.member, req)));
      case 'cleanOshi':
        return json_(Object.assign({ ok: true, me: user.member }, cleanGenericOshi_(user.member)));
      case 'fetchOshiDay':
        return json_(Object.assign({ ok: true, me: user.member }, fetchOshiDay_(user.member, req)));
      case 'fetchOshi':
        return json_(Object.assign({ ok: true, me: user.member }, fetchOshiAction_(user.member, req)));
      case 'wish':
        return json_(Object.assign({ ok: true, me: user.member }, addWish_(user.member, req)));
      case 'wishDecide':
        return json_(Object.assign({ ok: true, me: user.member }, decideWish_(user.member, req)));
      case 'bankTx':
        return json_(Object.assign({ ok: true, me: user.member }, bankTx_(user.member, req)));
      case 'bankTxConfirm':
        return json_(Object.assign({ ok: true, me: user.member }, bankTxConfirm_(user.member, req)));
      case 'bankImg':
        return json_(Object.assign({ ok: true, me: user.member }, bankImg_(user.member, req)));
      case 'bankCheck':
        return json_(Object.assign({ ok: true, me: user.member }, bankCheck_(user.member, req)));
      case 'post':
        return json_(Object.assign({ ok: true, me: user.member }, savePost_(user.member, req)));
      case 'saveGuide':
        return json_(Object.assign({ ok: true, me: user.member }, saveGuide_(user.member, req)));
      case 'approveReg':
        return json_(Object.assign({ ok: true, me: user.member }, approveReg_(user.member, req)));
      case 'reloadMembers':
        return json_(Object.assign({ ok: true, me: user.member }, reloadMembers_(user.member)));
      case 'importCircles':
        return json_(Object.assign({ ok: true, me: user.member }, importCircles_(user.member, req)));
      case 'deleteGuide':
        return json_(Object.assign({ ok: true, me: user.member }, deleteGuide_(user.member, req)));
      default:
        return json_({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
/* ========== Webアプリ：ログイン（Discord）・登録のお願いと承認 ========== */

const SESSION_DAYS = 30;

function sessionSecret_() {
  let s = PROP.getProperty('SESSION_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); PROP.setProperty('SESSION_SECRET', s); }
  return s;
}

function sign_(payload) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, sessionSecret_())).replace(/=+$/, '');
}

// Discordのトークンで本人確認したあと、アプリ用のログイン（30日有効）を発行する
function login_(discordToken) {
  const u = discordUser_(discordToken);
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ id: u.id, name: u.username, exp }), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return { session: 's1.' + payload + '.' + sign_(payload), exp, registered: !!memberMap_().byId[u.id] };
}

function verifySession_(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || sign_(parts[1]) !== parts[2]) throw new Error('auth_failed');
  let pad = parts[1]; while (pad.length % 4) pad += '=';
  const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString('UTF-8'));
  if (!(d.exp > Date.now())) throw new Error('auth_failed');
  return { id: d.id, username: d.name };
}

function auth_(token) {
  if (!token) throw new Error('no_token');
  const u = String(token).indexOf('s1.') === 0 ? verifySession_(token) : discordUser_(token);
  u.member = memberMap_().byId[u.id] || null;
  return u;
}

function discordUser_(token) {
  if (!token) throw new Error('no_token');
  const key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const cache = CacheService.getScriptCache();
  let u = cache.get(key);
  if (u) {
    u = JSON.parse(u);
  } else {
    const res = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) throw new Error('auth_failed');
    const d = JSON.parse(res.getContentText());
    u = { id: d.id, username: d.global_name || d.username };
    cache.put(key, JSON.stringify(u), 21600);
  }
  return u;
}

// 幹部用：「メンバー」シートを直したあと、2分のキャッシュを待たずに読み直す
function reloadMembers_(member) {
  if (!memberMap_().admin[member]) throw new Error('幹部のみ操作できます');
  CacheService.getScriptCache().remove('members');
  const mm = memberMap_();
  return { count: mm.names.length, admins: Object.keys(mm.admin).length };
}

// 登録待ちはスクリプトプロパティ PENDING_REGS に {DiscordID: {name, wish, team, at}} で持つ
function pendingRegs_() { try { return JSON.parse(PROP.getProperty('PENDING_REGS') || '{}'); } catch (e) { return {}; } }

function savePendingRegs_(o) { PROP.setProperty('PENDING_REGS', JSON.stringify(o)); }

function registerRequest_(user, req) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let first;
  try {
    const p = pendingRegs_();
    first = !p[user.id];
    p[user.id] = { name: user.username, wish: str_(req.wish).slice(0, 20), team: str_(req.team).slice(0, 10), at: new Date().toISOString() };
    savePendingRegs_(p);
  } finally { lock.releaseLock(); }
  // 同じ人の連打で何度も通知しない（10分）
  const c = CacheService.getScriptCache(), k = 'regn_' + user.id;
  if (first || !c.get(k)) {
    c.put(k, '1', 600);
    const admins = Object.keys(memberMap_().admin);
    const w = str_(req.wish);
    sendChannel_({ mention: admins, text: `🆕 メンバー登録のお願い：**${user.username}**${w ? `（アプリでの名前の希望：${w}）` : ''}\nアプリの「案内」タブ →「登録待ち」から承認してください（IDのコピーは不要）` });
  }
  return { requested: true };
}

// 幹部向け：登録待ちの一覧と、まだDiscord IDが入っていないメンバー名
function regList_() {
  const p = pendingRegs_(), mm = memberMap_();
  return {
    pending: Object.keys(p).map(id => Object.assign({ id }, p[id])).sort((a, b) => String(a.at).localeCompare(String(b.at))),
    unlinked: mm.names.filter(n => !mm.byName[n]),
  };
}

// 幹部が承認：既存の名前（IDが空の行）にIDを入れる、または新しい名前で追加する。dismiss で見送り
function approveReg_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('幹部のみ操作できます');
  const id = str_(req.discordId), name = str_(req.name);
  const p = pendingRegs_();
  if (!p[id]) throw new Error('この登録待ちは、もうありません（ほかの幹部が対応済みかも）');
  if (req.dismiss) { delete p[id]; savePendingRegs_(p); return { dismissed: true }; }
  if (!name) throw new Error('名前を選んでください');
  const ms = memberSheet_();
  const rows = ms.getDataRange().getDisplayValues();
  const col = memberCols_(rows[0] || []);
  if (col.id == null) throw new Error('メンバー表に「Discord ID」の列が見つかりません');
  if (rows.some((r, i) => i && str_(r[col.id]) === id)) throw new Error('このDiscord IDは、もう登録されています');
  let r = rows.findIndex((x, i) => i && str_(x[col.name]) === name);
  if (r > 0 && str_(rows[r][col.id])) throw new Error(`「${name}」には別のDiscord IDが入っています`);
  if (r < 0) { addMember(name, str_(req.team)); r = ms.getLastRow() - 1; }
  const cell = ms.getRange(r + 1, col.id + 1);
  cell.setNumberFormat('@'); cell.setValue(id);
  // 全日共通の「チーム」列がある古い表だけ、希望のチームを入れる（日ごとのチームは幹部がシートで決める）
  if (col.team != null && str_(req.team) && !str_(rows[r] && rows[r][col.team])) ms.getRange(r + 1, col.team + 1).setValue(str_(req.team));
  delete p[id]; savePendingRegs_(p);
  CacheService.getScriptCache().remove('members');
  sendDM_(name, `✅ C109買い物アプリに「${name}」として登録されました。アプリを開き直すと使えます。`);
  return { linked: name };
}
/* ========== Webアプリ：読み込み（同期・イマココ・購入先リンク） ========== */

function getState_(day, me) {
  const ss = ss_();
  const days = daySheets_(ss);
  if (!day || days.indexOf(day) < 0) day = days[0];
  const sh = ss.getSheetByName(day);
  const F = fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  const values = ensureIds_(sh, F, dayValues_(sh, F));
  const at = (v, k) => (F[k] == null ? '' : v[F[k]]);
  const links = readLinks_(sh, F, values.length, day);
  // 黄色の塗りつぶし＝シャッター（スプシの運用ルール）。種類が空のときに使う
  const bgs = F.place != null && values.length > 1 ? sh.getRange(2, F.place + 1, values.length - 1, 1).getBackgrounds() : [];
  // 混雑の記録（見出しが「混雑」で始まる列をすべて）
  const crowdCols = values[0].map((h, i) => ({ i, label: firstLine_(h) })).filter(c => c.label.indexOf('混雑') === 0);
  const items = [];
  for (let r = 1; r < values.length; r++) {
    const v = values[r];
    if (!str_(at(v, 'circle')) && !str_(at(v, 'item'))) continue;
    const req = {};
    members_().forEach(m => {
      if (F.m[m] != null) { const n = Number(v[F.m[m]]) || 0; if (n) req[m] = n; }
    });
    const place = str_(at(v, 'place')), circle = str_(at(v, 'circle')), item = str_(at(v, 'item'));
    items.push({
      row: r + 1, key: itemKey_(place, circle, item),
      place, circle, item,
      price: num_(at(v, 'price')), total: num_(at(v, 'total')),
      buyer: str_(at(v, 'buyer')), priority: str_(at(v, 'priority')), order: orderRank_(at(v, 'order')),
      note: str_(at(v, 'note')), hall: str_(at(v, 'hall')) || hallFromPlace_(place),
      type: str_(at(v, 'type')) || (isYellow_(bgs[r - 1] && bgs[r - 1][0]) ? 'シャッター' : ''), req,
      crowd: crowdCols.map(c => ({ label: c.label.replace(/^混雑(対応)?(記録|状況)?/, '').replace(/[（）()]/g, '') || c.label, text: str_(v[c.i]) })).filter(c => c.text),
      status: str_(at(v, 'status')) || '未', actualPrice: num_(at(v, 'actualPrice')), qty: num_(at(v, 'qty')),
      transfer: str_(at(v, 'transfer')), start: iso_(at(v, 'start')), done: iso_(at(v, 'done')),
      updBy: str_(at(v, 'updBy')), updAt: iso_(at(v, 'updAt')), memo: str_(at(v, 'memo')),
      oshi: str_(at(v, 'oshi')).split(/\s+/).filter(Boolean),
      links: links[r + 1] || [],
      id: str_(at(v, 'iid')), alloc: parseAlloc_(at(v, 'alloc')),
    });
  }
  const mm = memberMap_();
  const role = mm.admin[me] ? 'admin' : 'member';
  return {
    day, days, members: mm.names, teams: teamsFor_(mm, day), items, isAdmin: role === 'admin',
    guides: getGuides_(ss, role),
    myOrder: getOrder_(ss, me, day),
    handover: getHandover_(ss, day),
    bank: getBank_(ss, day), bankBuffer: BANK_BUFFER,
    morning: role === 'admin' ? getMorning_(ss, day) : null,
    regs: role === 'admin' ? regList_() : null,
    bankTx: getBankTx_(ss, day, me, role === 'admin'),
    reports: getReports_(ss, day),
    wishes: getWishes_(ss, day),
    shutter: getShutter_(ss, day),
    wishDeadline: (wishDeadline_(day) || '') && wishDeadline_(day).toISOString(),
    log: recentLog_(ss, 40),
    latest: latestByMember_(ss, day, teamsFor_(mm, day)),
    tzWarn: role === 'admin' ? tzWarn_(ss) : '',
    serverTime: new Date().toISOString(), serverVersion: SERVER_VERSION,
  };
}

// 同期の軽量化：内容の指紋（hash）が画面の持っているもの（since）と同じなら、中身を送らない。
// スプシの読み込みは毎回するが、送る量（とスマホ側の描き直し）がほぼゼロになる
function stateReply_(me, req) {
  const st = getState_(req.day, me);
  const serverTime = st.serverTime;
  delete st.serverTime; // 毎回変わるので指紋に含めない
  const hash = stateHash_(Object.assign({ me }, st));
  if (req.since && req.since === hash) {
    return { ok: true, me, same: true, day: st.day, hash, serverTime, serverVersion: SERVER_VERSION };
  }
  return Object.assign({ ok: true, me }, st, { hash, serverTime });
}

function stateHash_(o) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(o), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(d).replace(/=+$/, '');
}

function recentLog_(ss, n) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - n + 1);
  return sh.getRange(start, 1, last - start + 1, LOG_HEADER.length).getValues().reverse().map(r => ({
    at: iso_(r[0]), day: str_(r[1]), op: str_(r[3]), label: str_(r[4]), member: str_(r[5]), text: str_(r[6]),
  }));
}

// みんなの「最後に買ったサークル」（完了・一部・完売・買わない・フォローの買い足し／終了）
// 当日ログが数千行になっても毎回の同期で読み直さないよう、日ごとの索引（スクリプトのプロパティ）を使う。
// 索引は操作を記録するたび（applyOps_）に更新。索引がないとき（GAS更新直後など）だけ、ログを後ろから読んで作り直す
const LATEST_OPS = ['done', 'partial', 'soldout', 'skip', 'followbuy', 'followend'];

// スプシを切り替えたとき（試作→本番）に前の索引を使わないよう、スプシのIDも鍵に入れる
const latestKey_ = day => 'LATEST|' + (PROP.getProperty('SPREADSHEET_ID') || '') + '|' + day;

function readLatest_(day) {
  const raw = PROP.getProperty(latestKey_(day));
  if (raw == null) return null;
  try { return JSON.parse(raw) || {}; } catch (e) { return null; }
}

function saveLatest_(day, idx) {
  try { PROP.setProperty(latestKey_(day), JSON.stringify(idx)); } catch (e) { /* 保存できなくてもログから作り直せる */ }
}

function latestEntry_(r) {
  return { at: iso_(r[0]), label: str_(r[4]), text: str_(r[6]), hall: str_(r[10]), place: str_(r[11]) };
}

// 当日ログを後ろから3,000行ずつ読み、その日の各メンバーの最後の完了を集める（全員そろうか先頭まで）
function scanLatest_(ss, day) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const found = {};
  if (!sh) return found;
  const names = members_();
  let end = sh.getLastRow();
  const CHUNK = 3000;
  while (end >= 2) {
    const start = Math.max(2, end - CHUNK + 1);
    const rows = sh.getRange(start, 1, end - start + 1, LOG_HEADER.length).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      const m = str_(r[5]);
      if (!m || found[m] || str_(r[1]) !== day || LATEST_OPS.indexOf(r[3]) < 0) continue;
      found[m] = latestEntry_(r);
    }
    if (names.every(n => found[n])) break;
    end = start - 1;
  }
  return found;
}

function latestByMember_(ss, day, teams) {
  let found = readLatest_(day);
  if (!found) {
    found = scanLatest_(ss, day);
    // 作り直した索引は、ほかの人が操作中でなければ保存（操作中なら、その操作が保存する）
    const lock = LockService.getScriptLock();
    if (lock.tryLock(0)) {
      try { if (!readLatest_(day)) saveLatest_(day, found); } finally { lock.releaseLock(); }
    }
  }
  return members_().map(m => Object.assign({ member: m, team: teams[m] || '' }, found[m] || { at: '' }))
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

// 配置・サークル名・頒布物・備考のセルに付いたハイパーリンク（リンク挿入・HYPERLINK関数・URLの直書き）を集める
function readLinks_(sh, F, nRows, day) {
  const cache = CacheService.getScriptCache();
  const key = 'links_' + day;
  const c = cache.get(key);
  if (c) return JSON.parse(c);
  const out = {};
  if (nRows < 2) return out;
  // 並び順＝優先順位。お品書きの取り込みは、頒布物（C列）のリンク → サークル名（B列）→ 配置 → 備考の順に試す
  const cols = [['item', '頒布物'], ['circle', 'サークル'], ['place', '配置'], ['note', '備考']].filter(x => F[x[0]] != null);
  cols.forEach(([k, name]) => {
    const rng = sh.getRange(2, F[k] + 1, nRows - 1, 1);
    const rich = rng.getRichTextValues();
    const forms = rng.getFormulas();
    for (let i = 0; i < nRows - 1; i++) {
      const row = i + 2;
      const add = (url, label) => {
        if (!/^https?:\/\//i.test(url)) return;
        const list = out[row] = out[row] || [];
        if (!list.some(l => l.url === url)) list.push({ url, label: (label || name).trim().slice(0, 40) || name });
      };
      const f = forms[i][0];
      const m = f && f.match(/HYPERLINK\(\s*"([^"]+)"\s*(?:[,;]\s*"([^"]*)")?/i);
      if (m) add(m[1], m[2] || name);
      const rt = rich[i][0];
      if (rt) {
        rt.getRuns().forEach(run => { const u = run.getLinkUrl(); if (u) add(u, run.getText() || name); });
        (rt.getText().match(/https?:\/\/[^\s"'<>）)]+/g) || []).forEach(u => add(u, name));
      }
    }
  });
  try { cache.put(key, JSON.stringify(out), 120); } catch (e) {}
  return out;
}
/* ========== Webアプリ：書き込み（状況・価格・数量・移行など） ========== */

function applyOps_(member, ops) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const results = [];
  const notices = [];
  try {
    const ss = ss_();
    const cache = CacheService.getScriptCache();
    const logSh = ss.getSheetByName(LOG_SHEET);
    const ctxs = {};
    let ledger = null; // 当日ログの操作ID（キャッシュが切れたときの台帳）
    const latest = {};  // 日 → みんなの最後の完了（索引。最後にまとめて保存）
    const seen = id => {
      if (cache.get('op_' + id)) return true;
      if (!ledger) {
        const last = logSh.getLastRow();
        const start = Math.max(2, last - 8000);
        ledger = new Set(last >= 2 ? logSh.getRange(start, 10, last - start + 1, 1).getValues().map(r => str_(r[0])) : []);
      }
      return ledger.has(String(id));
    };
    ops.forEach(op => {
      if (!op || !op.id) return;
      if (seen(op.id)) { results.push({ id: op.id, ok: true, dup: true }); return; }
      try {
        if (op.type === 'reorder') {
          saveOrder_(ss, member, op.day, op.keys);
        } else if (op.type === 'handover') {
          setHandover_(ss, member, op);
        } else if (op.type === 'shutter') {
          setShutter_(ss, member, op).forEach(n => notices.push(n));
        } else if (op.type === 'report') {
          setReport_(ss, member, op).forEach(n => notices.push(n));
        } else if (op.type === 'morning' || op.type === 'wallet') {
          if (!memberMap_().admin[member]) throw new Error('受付・財布は幹部のみ操作できます');
          if (op.type === 'morning') setMorning_(ss, member, op); else addWallet_(ss, member, op);
        } else {
          const r = applyOne_(ss, ctxs, logSh, member, op);
          const logRow = [new Date(), op.day, op.row, op.type, r.label, member, r.logText,
            r.wait == null ? '' : r.wait, r.queue == null ? '' : r.queue, op.id, r.hall, r.place];
          logSh.appendRow(logRow);
          if (LATEST_OPS.indexOf(op.type) >= 0) {
            const d = String(op.day);
            if (!latest[d]) latest[d] = readLatest_(d) || scanLatest_(ss, d); // scan は今書いた行も含む
            latest[d][member] = latestEntry_(logRow);
          }
          (r.notices || []).forEach(n => notices.push(n));
        }
        cache.put('op_' + op.id, '1', 21600);
        results.push({ id: op.id, ok: true });
      } catch (err) {
        const msg = String((err && err.message) || err);
        results.push({ id: op.id, ok: false, error: msg, conflict: msg.indexOf('競合') === 0 });
      }
    });
    Object.keys(latest).forEach(d => saveLatest_(d, latest[d]));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  mergeNotices_(notices).forEach(sendNotice_);
  return { results };
}

function dayCtx_(ss, ctxs, day) {
  let ctx = ctxs[day];
  if (!ctx) {
    const sh = ss.getSheetByName(day);
    if (!sh) throw new Error('シートがありません: ' + day);
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    ctx = ctxs[day] = { sh, F: fields_(header) };
    RESULT_KEYS.filter(k => k !== 'alloc').forEach(k => {
      if (ctx.F[k] == null) throw new Error('結果用の列がありません: ' + [].concat(FIELD_HEADERS[k])[0] + '（upgradeSheet を実行してください）');
    });
  }
  return ctx;
}

// 操作の対象行を探す。IDがあればIDで（並び替えで行が動いても安全）、なければ行番号で。
// 見つけた行番号は op.row に入れ直す。サークル名・頒布物も照合して、違えば書き込まない
function readRow_(ctx, op) {
  const { sh, F } = ctx;
  let row = Number(op.row);
  if (op.iid && F.iid != null) {
    if (!ctx.idMap) {
      const ids = sh.getRange(2, F.iid + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
      ctx.idMap = {};
      ids.forEach((r, i) => { const k = str_(r[0]); if (k) ctx.idMap[k] = i + 2; });
    }
    if (!ctx.idMap[op.iid]) throw new Error('この頒布物が見つかりません（行が削除された可能性）: ' + (op.circle || op.iid));
    row = ctx.idMap[op.iid];
  }
  if (!(row >= 2)) throw new Error('行番号が不正です');
  if (ctx.sumRow == null) { // 「集計」の行（1始まり）。この行から下には書き込まない
    const n = sh.getLastRow();
    const end = n ? sumRowIdx_(sh.getRange(1, 1, n, Math.min(3, sh.getLastColumn())).getValues()) : -1;
    ctx.sumRow = end < 0 ? Infinity : end + 1;
  }
  if (row >= ctx.sumRow) throw new Error('集計の欄の行には書き込めません: ' + (op.circle || row));
  const v = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
  if (op.circle != null && str_(v[F.circle]) !== String(op.circle)) {
    throw new Error('行がずれています（サークル名が違います）: ' + op.circle);
  }
  if (op.item != null && F.item != null && str_(v[F.item]) !== String(op.item)) {
    throw new Error('行がずれています（頒布物が違います）: ' + op.circle + '「' + op.item + '」');
  }
  op.row = row;
  return v;
}

// 内訳（希望者別の購入数）: {"やま":1,"きつね":0}
function parseAlloc_(v) {
  if (!v) return null;
  try { const o = JSON.parse(String(v)); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}

function writeResult_(ctx, row, v, set) {
  const { sh, F } = ctx;
  Object.keys(set).forEach(k => {
    if (F[k] == null) {
      if (k === 'alloc' && set[k]) throw new Error('「内訳」列がありません（upgradeSheet を実行してください）');
      delete set[k];
    }
  });
  const keys = RESULT_KEYS.filter(k => F[k] != null);
  const idxs = keys.map(k => F[k]);
  const minI = Math.min.apply(null, idxs), maxI = Math.max.apply(null, idxs);
  if (maxI - minI + 1 === keys.length) {
    const rowVals = v.slice(minI, maxI + 1);
    Object.keys(set).forEach(k => { rowVals[F[k] - minI] = set[k]; });
    sh.getRange(row, minI + 1, 1, rowVals.length).setValues([rowVals]);
  } else {
    Object.keys(set).forEach(k => sh.getRange(row, F[k] + 1).setValue(set[k]));
  }
}

function applyOne_(ss, ctxs, logSh, member, op) {
  const ctx = dayCtx_(ss, ctxs, op.day);
  const F = ctx.F;
  const v = readRow_(ctx, op);
  const row = Number(op.row);

  const at = op.at ? new Date(op.at) : new Date();
  const place = str_(v[F.place]), hall = str_(v[F.hall]);
  const label = `${place} ${str_(v[F.circle])}「${str_(v[F.item])}」`;
  const total = num_(v[F.total]);
  const effBuyer = str_(v[F.transfer]) || str_(v[F.buyer]);
  const requesters = members_().filter(m => F.m[m] != null && Number(v[F.m[m]]) > 0 && m !== member);
  const set = {};
  const notices = [];
  let logText = '', wait = null, queue = null;

  const finish = () => {
    set.done = at;
    wait = prevDoneMinutes_(logSh, member, op.day, at);
    const st = v[F.start];
    if (st instanceof Date) queue = Math.round((at - st) / 60000);
  };
  const toRequesters = text => requesters.forEach(m => notices.push({ kind: 'dm', to: m, text }));

  // 競合の検出：自分が操作したあとに、別の人がこの行の状況を変えていたら止める（force で上書き）
  const STATUS_OPS = ['start', 'done', 'partial', 'soldout', 'change', 'later', 'skip', 'transfer', 'reset', 'alloc'].concat(FOLLOW_OPS);
  const lastAt = F.updAt != null ? v[F.updAt] : null, lastBy = F.updBy != null ? str_(v[F.updBy]) : '';
  if (!op.force && STATUS_OPS.indexOf(op.type) >= 0 && lastAt instanceof Date && op.at &&
      lastBy && lastBy !== member && lastAt.getTime() > new Date(op.at).getTime() + 1000) {
    throw new Error(`競合: ${label} は ${lastBy} さんが ${Utilities.formatDate(lastAt, 'Asia/Tokyo', 'HH:mm')} に「${str_(v[F.status]) || '未'}」にしています`);
  }
  // 希望者（内訳の対象）：依頼数が1以上の人。自分も含む
  const wanters = {};
  members_().forEach(m => { if (F.m[m] != null && Number(v[F.m[m]]) > 0) wanters[m] = Number(v[F.m[m]]); });
  const checkAlloc = (alloc, qty) => {
    if (!alloc || typeof alloc !== 'object') return '';
    const out = {};
    let sum = 0;
    Object.keys(alloc).forEach(k => {
      const n = Math.floor(Number(alloc[k]) || 0);
      if (n <= 0) return;
      if (wanters[k] == null) throw new Error(`内訳の名前が依頼者にいません: ${k}`);
      if (n > wanters[k]) throw new Error(`${k} さんの内訳が依頼数（${wanters[k]}）を超えています`);
      out[k] = n; sum += n;
    });
    if (sum > qty) throw new Error(`内訳の合計（${sum}）が購入数（${qty}）を超えています`);
    return Object.keys(out).length ? JSON.stringify(out) : '';
  };
  const allocText = j => { const o = parseAlloc_(j) || {}; return Object.keys(o).map(k => `${k}${o[k]}`).join('・'); };

  switch (op.type) {
    case 'start':
      set.start = at;
      set.status = '未';
      logText = '並び始め';
      break;
    case 'done': {
      set.status = '購入済';
      set.qty = op.qty != null && op.qty !== '' ? Number(op.qty) : total;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      set.alloc = '';
      finish();
      const noPrice = set.actualPrice == null && !(num_(v[F.price]) > 0) && !(num_(v[F.actualPrice]) > 0);
      logText = `購入完了 ${set.qty}点` + (set.actualPrice != null ? ` ¥${set.actualPrice}` : '') + (noPrice ? '（価格未入力）' : '');
      if (PROP.getProperty('NOTIFY_DONE') === '1') notices.push({ kind: 'channel', text: `✅ 購入 ${label} ${set.qty}点（${member}）` });
      if (PROP.getProperty('NOTIFY_REQUESTER_DONE') === '1') toRequesters(`✅ 依頼した ${label} を ${member} さんが購入しました`);
      break;
    }
    case 'partial':
      set.status = '一部';
      set.qty = Number(op.qty) || 0;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      set.alloc = checkAlloc(op.alloc, set.qty);
      finish();
      if (op.follow && set.qty < total) set.memo = followMemo_(FOLLOW_OPEN, v[F.memo]);
      else if (followState_(v[F.memo])) set.memo = followMemo_('', v[F.memo]);
      logText = `一部購入 ${set.qty}/${total}点` + (set.alloc ? `（内訳 ${allocText(set.alloc)}）` : '（内訳は未定）') + (set.memo ? '・残りをフォロー募集' : '');
      notices.push({ kind: 'channel', text: `⚠️ 一部購入 ${label} ${set.qty}/${total}点（${member}）` + (set.alloc ? `\n内訳：${allocText(set.alloc)}` : '→ 分け方を決めてください')
        + (set.memo ? `\n🙋 残り${total - set.qty}点をフォロー募集中（限数など。アプリの「フォロー募集」から「私が行く」）` : '') });
      toRequesters(`⚠️ 依頼した ${label} は ${set.qty}/${total}点しか買えませんでした（${member}）` + (set.alloc ? `\n内訳：${allocText(set.alloc)}` : '。分け方はあとで相談します'));
      break;
    case 'alloc': {
      if (str_(v[F.status]) !== '一部') throw new Error('内訳を決められるのは「一部購入」のときだけです');
      set.alloc = checkAlloc(op.alloc, num_(v[F.qty]));
      logText = '内訳 ' + (set.alloc ? allocText(set.alloc) : '（取り消し）');
      if (set.alloc) {
        notices.push({ kind: 'channel', text: `🧮 内訳決定 ${label}：${allocText(set.alloc)}（${member}）` });
        toRequesters(`🧮 ${label} の分け方が決まりました：${allocText(set.alloc)}`);
      }
      break;
    }
    case 'soldout':
      set.status = '完売';
      set.qty = 0;
      set.alloc = '';
      finish();
      logText = '完売';
      notices.push({ kind: 'channel', text: `❌ 完売 ${label}（報告：${member}）` });
      toRequesters(`❌ 依頼した ${label} は完売でした（報告：${member}）`);
      break;
    case 'change':
      set.status = '変更あり';
      set.memo = String(op.memo || '');
      logText = '変更あり（相談）: ' + set.memo;
      notices.push({ kind: 'channel', text: `💬 変更あり・相談 ${label}（${member}）\n${set.memo}` });
      toRequesters(`💬 依頼した ${label} について相談があります（${member}）\n${set.memo}\n→ Discordで返事をお願いします`);
      break;
    case 'later':
      set.status = '後回し';
      logText = '後回し';
      break;
    case 'skip':
      set.status = '買わない';
      set.qty = 0;
      set.alloc = '';
      finish();
      logText = '買わない' + (op.memo ? `（${op.memo}）` : '');
      toRequesters(`🚫 依頼した ${label} は「買わない」になりました（${member}${op.memo ? '：' + op.memo : ''}）`);
      break;
    case 'price':
      set.actualPrice = Number(op.price);
      if (!(set.actualPrice >= 0)) throw new Error('価格が不正です');
      logText = `価格 ¥${set.actualPrice}`;
      break;
    case 'transfer':
      if (members_().indexOf(op.to) < 0) throw new Error('移行先が不正です');
      set.transfer = op.to === str_(v[F.buyer]) ? '' : op.to;
      logText = `分担を移行 ${effBuyer || '未定'} → ${op.to}`;
      notices.push({ kind: 'transfer', from: effBuyer || '未定', to: op.to, by: member, label });
      break;
    case 'reset':
      set.status = '未';
      set.qty = '';
      set.start = '';
      set.done = '';
      set.alloc = '';
      logText = '未に戻す';
      break;
    case 'memo':
      set.memo = String(op.memo || '');
      logText = 'メモ: ' + set.memo;
      break;
    case 'followopen': case 'follow': case 'unfollow': case 'followbuy': case 'followend': {
      const r = applyFollow_(op, v, F, member, total, label, at);
      Object.assign(set, r.set);
      if (op.type === 'followbuy') { set.done = at; wait = prevDoneMinutes_(logSh, member, op.day, at); }
      logText = r.logText;
      r.notices.forEach(n => notices.push(n));
      if (r.toRequesters) toRequesters(r.toRequesters);
      break;
    }
    default:
      throw new Error('不明な操作: ' + op.type);
  }
  // 「一部」でなくなったら、フォローの印は外す（スプシで見て紛らわしくないように）
  if (set.status && set.status !== '一部' && set.memo == null && followState_(v[F.memo])) set.memo = followMemo_('', v[F.memo]);
  set.updBy = member;
  set.updAt = new Date();
  writeResult_(ctx, row, v, set);
  return { label, logText, notices, wait, queue, hall, place };
}

function prevDoneMinutes_(logSh, member, day, at) {
  const last = logSh.getLastRow();
  if (last < 2) return null;
  const start = Math.max(2, last - 500);
  const rows = logSh.getRange(start, 1, last - start + 1, 6).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r[5] === member && r[1] === day && LATEST_OPS.indexOf(r[3]) >= 0 && r[0] instanceof Date) {
      return Math.round((at - r[0]) / 60000);
    }
  }
  // 直近500行になければ索引（ログが多い日でも、前の完了から何分かを出せるように）
  const e = (readLatest_(day) || {})[member];
  if (e && e.at) { const t = new Date(e.at); if (t < at) return Math.round((at - t) / 60000); }
  return null;
}

/* ----- フォロー（限数などで「一部だけ」になった残りを、別の人が買い足しに行く） -----
 * スプシだけでも分かるように、印は「メモ」列の先頭に書く（状況は「一部」のまま。購入数・内訳の意味も変えない＝精算はそのまま）
 *   【フォロー募集】…残りを買いに行ける人を探している
 *   【フォロー中:名前】…その人が買いに向かっている
 * 買い足せたら購入数を増やし、依頼数に届いたら「購入済」にする（印は消える）
 */
const FOLLOW_OPS = ['followopen', 'follow', 'unfollow', 'followbuy', 'followend'];
const FOLLOW_OPEN = '【フォロー募集】';
const FOLLOW_RE = /^【フォロー(募集|中[:：]([^】]*))】\s*/;

function followState_(memo) {
  const m = String(memo || '').match(FOLLOW_RE);
  if (!m) return null;
  return { open: m[1] === '募集', by: m[2] ? m[2].trim() : '' };
}
// 印を付け替える（mark が空なら印を外す）。ほかのメモはそのまま残す
function followMemo_(mark, memo) {
  const rest = String(memo || '').replace(FOLLOW_RE, '').trim();
  return (mark || '') + rest;
}

function applyFollow_(op, v, F, member, total, label, at) {
  const status = str_(v[F.status]);
  const qty = num_(v[F.qty]) || 0;
  const memo = str_(v[F.memo]);
  const fs = followState_(memo);
  const remain = Math.max(0, (total || 0) - qty);
  const set = {}, notices = [];
  let logText = '', toRequesters = '';
  if (status !== '一部') throw new Error('フォローできるのは「一部」の行だけです（今は「' + (status || '未') + '」）: ' + label);
  switch (op.type) {
    case 'followopen':
      if (!remain) throw new Error('残りがありません: ' + label);
      set.memo = followMemo_(FOLLOW_OPEN, memo);
      logText = `フォロー募集（残り${remain}点）`;
      notices.push({ kind: 'channel', text: `🙋 フォロー募集 ${label} 残り${remain}点（${member}）\n限数などで買えなかった分です。行ける人はアプリの「フォロー募集」から「私が行く」` });
      break;
    case 'follow':
      if (!fs) throw new Error('フォロー募集が終わっています: ' + label);
      if (fs.by && fs.by !== member) throw new Error(`すでに ${fs.by} さんが向かっています: ${label}`);
      set.memo = followMemo_(`【フォロー中:${member}】`, memo);
      logText = `フォローに行く（残り${remain}点）`;
      notices.push({ kind: 'channel', text: `🏃 ${member} さんが ${label} の残り${remain}点を買いに行きます（フォロー）` });
      break;
    case 'unfollow':
      if (!fs || !fs.by) throw new Error('フォロー中ではありません: ' + label);
      set.memo = followMemo_(FOLLOW_OPEN, memo);
      logText = `フォローをやめる（${fs.by}）`;
      notices.push({ kind: 'channel', text: `↩️ ${label} のフォローに行けなくなりました（${member}）。残り${remain}点をまた募集します` });
      break;
    case 'followbuy': {
      const add = Math.floor(Number(op.add) || 0);
      if (add <= 0) throw new Error('買い足せた数を入れてください');
      if (add > remain) throw new Error(`残り（${remain}点）より多い数です`);
      const nq = qty + add;
      set.qty = nq;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      if (nq >= total) { set.status = '購入済'; set.alloc = ''; set.memo = followMemo_('', memo); }
      else set.memo = followMemo_(FOLLOW_OPEN, memo); // まだ残りがあれば、また募集
      logText = `フォローで買い足し +${add}点（計 ${nq}/${total}点）`;
      const tail = nq >= total ? '→ 全部そろいました' : `→ まだ残り${total - nq}点（引き続き募集）`;
      notices.push({ kind: 'channel', text: `🙋 フォロー ${label} を ${member} さんが ${add}点買い足し（計 ${nq}/${total}点）${tail}` });
      toRequesters = `🙋 依頼した ${label} を ${member} さんが ${add}点買い足しました（計 ${nq}/${total}点）${tail}`;
      break;
    }
    case 'followend':
      set.memo = followMemo_('', memo) + (op.memo ? `（フォロー終了：${op.memo}）` : '（フォロー終了）');
      logText = 'フォロー終了' + (op.memo ? `（${op.memo}）` : '');
      notices.push({ kind: 'channel', text: `🛑 ${label} のフォローを終了しました（${member}${op.memo ? '：' + op.memo : ''}）。残り${remain}点は買えません` });
      toRequesters = `🛑 依頼した ${label} は、これ以上買い足せませんでした（計 ${qty}/${total}点。${member}${op.memo ? '：' + op.memo : ''}）`;
      break;
  }
  return { set, notices, logText, toRequesters };
}
/* ========== Webアプリ：受け渡し・シャッター抽出・欲しい！リクエスト ========== */

// 受け渡しシート: 日 / 行 / サークル / 依頼者 / 購入者 / 渡した時刻 / 記録者
function getHandover_(ss, day) {
  const sh = ss.getSheetByName(HANDOVER_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => {
    if (r[0] === day && r[5]) {
      const rec = { at: iso_(r[5]), by: str_(r[6]) };
      out[r[1] + '|' + r[3]] = rec;
      if (r[7]) out[str_(r[7]) + '|' + r[3]] = rec;
    }
  });
  return out;
}

function setHandover_(ss, member, op) {
  let sh = ss.getSheetByName(HANDOVER_SHEET);
  if (!sh) {
    sh = newSheet_(ss, HANDOVER_SHEET);
    sh.getRange(1, 1, 1, 8).setValues([['日', '行', 'サークル', '依頼者', '購入者', '渡した時刻', '記録者', 'ID']]).setFontWeight('bold');
  }
  if (!str_(sh.getRange(1, 8).getValue())) sh.getRange(1, 8).setValue('ID').setFontWeight('bold');
  const vals = sh.getRange(1, 1, sh.getLastRow(), 8).getValues();
  let idx = -1;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] !== op.day || vals[i][3] !== op.to) continue;
    const sameId = op.iid && str_(vals[i][7]) === String(op.iid);
    const sameRow = !str_(vals[i][7]) && Number(vals[i][1]) === Number(op.row);
    if (sameId || sameRow) { idx = i; break; }
  }
  const rowVals = [op.day, Number(op.row), String(op.circle || ''), op.to, String(op.giver || ''), op.done ? new Date(op.at || Date.now()) : '', member, String(op.iid || '')];
  if (idx > 0) sh.getRange(idx + 1, 1, 1, 8).setValues([rowVals]);
  else if (op.done) sh.appendRow(rowVals);
}

// 抽出シート: 日 / ホール列 / 並ぶ人 / 前後 / 初手 / 整列時刻 / 放出時刻 / 記録者（1行＝1人。同じ列に複数人なら行を増やす）

function shutterSheet_(ss) {
  let sh = ss.getSheetByName(SHUTTER_SHEET);
  if (!sh) {
    sh = newSheet_(ss, SHUTTER_SHEET);
    sh.getRange(1, 1, 1, SHUTTER_HEADER.length).setValues([SHUTTER_HEADER]).setFontWeight('bold').setBackground('#fff2cc');
    const rows = [];
    daySheets_(ss).forEach(d => SHUTTER_LINES.forEach(l => rows.push([d, l, '', '', '', '', '', ''])));
    if (rows.length) sh.getRange(2, 1, rows.length, SHUTTER_HEADER.length).setValues(rows);
    sh.getRange(2, 6, Math.max(rows.length, 1), 2).setNumberFormat('HH:mm');
    sh.setFrozenRows(1);
    sh.setColumnWidth(5, 220);
  }
  return sh;
}

function getShutter_(ss, day) {
  const sh = ss.getSheetByName(SHUTTER_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(r => r[0] === day && str_(r[1])).map(r => ({
    line: str_(r[1]), person: str_(r[2]), pos: str_(r[3]), first: str_(r[4]), linedAt: iso_(r[5]), releasedAt: iso_(r[6]), by: str_(r[7]),
  }));
}

// kind: lined（定位置に並んだ） / released（放出された） / reset（取り消し）
function setShutter_(ss, member, op) {
  const sh = shutterSheet_(ss);
  const vals = sh.getDataRange().getValues();
  const at = op.at ? new Date(op.at) : new Date();
  const isAdmin = !!memberMap_().admin[member];
  const rows = [];
  for (let i = 1; i < vals.length; i++) if (vals[i][0] === op.day && str_(vals[i][1]) === op.line) rows.push(i);
  if (!rows.length) throw new Error('抽出シートにその列がありません: ' + op.line);
  const people = rows.map(i => str_(vals[i][2])).filter(Boolean);
  if (!isAdmin && people.indexOf(member) < 0) throw new Error(`${op.line} の担当ではありません`);
  const hm = Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm');
  const notices = [];
  if (op.kind === 'lined') {
    rows.filter(i => str_(vals[i][2]) === member || (isAdmin && !people.length)).forEach(i => sh.getRange(i + 1, 6, 1, 3).setValues([[at, vals[i][6], member]]));
    const pos = rows.map(i => vals[i]).filter(r => str_(r[2]) === member).map(r => str_(r[3])).join('');
    notices.push({ kind: 'channel', text: `🚪 ${member}：${op.line}${pos ? '（' + pos + '）' : ''} に定位置OK（${hm}）` });
  } else if (op.kind === 'released') {
    if (rows.some(i => vals[i][6] instanceof Date)) return []; // 先に誰かが報告済み
    rows.forEach(i => sh.getRange(i + 1, 7, 1, 2).setValues([[at, member]]));
    const firsts = [...new Set(rows.map(i => str_(vals[i][4])).filter(Boolean))].join('／');
    notices.push({ kind: 'channel', mention: people.filter(p => p !== member),
      text: `🚀 ${op.line} 放出！ ${hm}（報告：${member}）${firsts ? '\n初手：' + firsts : ''}` });
  } else if (op.kind === 'reset') {
    if (!isAdmin) throw new Error('取り消しは幹部のみできます');
    rows.forEach(i => sh.getRange(i + 1, 6, 1, 3).setValues([['', '', member]]));
  } else {
    throw new Error('不明な操作です');
  }
  return notices;
}

// リクエストシート: ID / 日 / 行 / サークル / 頒布物 / 依頼者 / 数 / メモ / 状態 / 処理者 / 申請時刻 / 処理時刻 / 理由
const WISH_HEADER = ['ID', '日', '行', 'サークル', '頒布物', '依頼者', '数', 'メモ', '状態', '処理者', '申請時刻', '処理時刻', '理由'];

function wishSheet_(ss) {
  let sh = ss.getSheetByName(WISH_SHEET);
  if (!sh) { sh = newSheet_(ss, WISH_SHEET); sh.getRange(1, 1, 1, WISH_HEADER.length).setValues([WISH_HEADER]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}

// 日別シート名（例「1日目_29日(火)」）から、その日の前日の締め切り時刻を返す
function wishDeadline_(day) {
  const m = String(day).match(/_(\d{1,2})日/);
  if (!m) return null;
  const t = (PROP.getProperty('WISH_DEADLINE_TIME') || WISH_DEADLINE_TIME).match(/^(\d{1,2}):(\d{2})$/) || ['', '21', '00'];
  const pad = n => String(n).padStart(2, '0');
  const d = new Date(`${EVENT_YEAR}-${pad(EVENT_MONTH)}-${pad(m[1])}T${pad(t[1])}:${t[2]}:00+09:00`);
  d.setTime(d.getTime() - 86400000); // 前日
  return d;
}

function getWishes_(ss, day) {
  const sh = ss.getSheetByName(WISH_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(r => r[1] === day).map(r => ({
    id: str_(r[0]), row: Number(r[2]), circle: str_(r[3]), item: str_(r[4]), member: str_(r[5]), qty: Number(r[6]) || 1,
    memo: str_(r[7]), status: str_(r[8]) || '申請中', by: str_(r[9]), at: iso_(r[10]), doneAt: iso_(r[11]), reason: str_(r[12]),
  }));
}

// 欲しい！：締め切りまでなら、日別シートの自分の希望数をその場で書き換える（承認なし）。0で取り消し
function addWish_(member, req) {
  const dl = wishDeadline_(req.day);
  if (dl && Date.now() > dl.getTime()) {
    throw new Error(`受付は ${Utilities.formatDate(dl, 'Asia/Tokyo', 'M/d HH:mm')} で締め切りました`);
  }
  const qty = Math.max(0, Math.min(20, Math.round(Number(req.qty))));
  if (isNaN(qty)) throw new Error('数が正しくありません');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let label, owner, old;
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    const v = readRow_(ctx, req);
    const col = ctx.F.m[member];
    if (col == null) throw new Error(`${member} さんの希望数の列がありません（幹部に addMember を頼んでください）`);
    old = Number(v[col]) || 0;
    if (old === qty) return { qty, old, unchanged: true };
    ctx.sh.getRange(Number(req.row), col + 1).setValue(qty || '');
    label = `${str_(v[ctx.F.place])} ${str_(v[ctx.F.circle])}「${str_(v[ctx.F.item])}」`;
    owner = str_(v[ctx.F.transfer]) || str_(v[ctx.F.buyer]);
    const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = new Date();
    wishSheet_(ss).appendRow([id, req.day, Number(req.row), str_(v[ctx.F.circle]), str_(v[ctx.F.item]), member, qty, String(req.memo || ''), '反映', member, now, now, `${old}→${qty}`]);
  } finally {
    lock.releaseLock();
  }
  const text = qty === 0
    ? `🙅 ${member} さんが ${label} の依頼を取り消しました（${old} → 0）`
    : `🙋 ${member} さん：${label} の希望数 ${old} → ${qty}${req.memo ? '\nメモ：' + req.memo : ''}`;
  sendChannel_({ text, mention: owner && owner !== member ? [owner] : [] });
  return { qty, old };
}

// 幹部が承認すると、日別シートの依頼者の希望数に足す
function decideWish_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('承認・却下は幹部のみできます');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let w;
  try {
    const ss = ss_();
    const sh = wishSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex((r, k) => k > 0 && str_(r[0]) === String(req.id));
    if (i < 0) throw new Error('リクエストが見つかりません');
    w = vals[i];
    if (str_(w[8]) && str_(w[8]) !== '申請中') throw new Error(`すでに「${str_(w[8])}」になっています`);
    if (req.approve) {
      const ctx = dayCtx_(ss, {}, w[1]);
      const v = readRow_(ctx, { row: w[2], circle: w[3] });
      const col = ctx.F.m[str_(w[5])];
      if (col == null) throw new Error(`${w[5]} さんの希望数の列がありません（addMember で追加してください）`);
      const cur = Number(v[col]) || 0;
      ctx.sh.getRange(Number(w[2]), col + 1).setValue(cur + Number(w[6]));
    }
    sh.getRange(i + 1, 9, 1, 5).setValues([[req.approve ? '承認' : '却下', member, w[10], new Date(), String(req.reason || '')]]);
    try { CacheService.getScriptCache().remove('links_' + w[1]); } catch (e) {}
  } finally {
    lock.releaseLock();
  }
  const text = req.approve
    ? `✅ 欲しい！リクエストが承認されました：${w[3]}「${w[4]}」×${w[6]}（${member}）`
    : `🙅 欲しい！リクエストは見送りになりました：${w[3]}「${w[4]}」×${w[6]}（${member}）${req.reason ? '\n理由：' + req.reason : ''}`;
  if (!sendDM_(str_(w[5]), text)) sendChannel_({ text, mention: [str_(w[5])] });
  return { decided: true };
}
/* ========== Webアプリ：銀行（朝の所持金）・個人の並び順 ========== */

// 銀行シート: 日 / 名前 / 必要額 / 上乗せ / 合計 / 確認時刻
function getBank_(ss, day) {
  const sh = ss.getSheetByName(BANK_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => {
    if (r[0] === day) out[str_(r[1])] = { need: Number(r[2]) || 0, total: Number(r[4]) || 0, at: iso_(r[5]) };
  });
  return out;
}

function bankCheck_(member, req) {
  const ss = ss_();
  let sh = ss.getSheetByName(BANK_SHEET);
  if (!sh) {
    sh = newSheet_(ss, BANK_SHEET);
    sh.getRange(1, 1, 1, 6).setValues([['日', '名前', '必要額', '上乗せ', '合計', '確認時刻']]).setFontWeight('bold');
  }
  const day = String(req.day || '');
  if (daySheets_(ss).indexOf(day) < 0) throw new Error('日付が不正です');
  const need = Math.max(0, Math.round(Number(req.need) || 0));
  const total = need + BANK_BUFFER;
  const now = new Date();
  const vals = sh.getDataRange().getValues();
  let idx = -1;
  for (let i = 1; i < vals.length; i++) if (vals[i][0] === day && vals[i][1] === member) { idx = i; break; }
  const row = [day, member, need, BANK_BUFFER, total, now];
  if (idx > 0) sh.getRange(idx + 1, 1, 1, 6).setValues([row]); else sh.appendRow(row);
  // 幹部に通知（BotがあればDM、なければチャンネルで幹部をメンション）
  const mm = memberMap_();
  const admins = Object.keys(mm.admin).filter(a => a !== member);
  const text = `💰 ${member} さんが朝の所持金を確認しました（${day}）\n必要額 ¥${need.toLocaleString()} ＋ ¥${BANK_BUFFER.toLocaleString()} ＝ ¥${total.toLocaleString()}`;
  const viaDM = admins.filter(a => sendDM_(a, text));
  const rest = admins.filter(a => viaDM.indexOf(a) < 0);
  if (rest.length || !admins.length) sendChannel_({ text, mention: rest });
  return { at: now.toISOString(), total };
}

function getOrder_(ss, me, day) {
  const sh = ss.getSheetByName(ORDER_SHEET);
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === me && vals[i][1] === day) {
      try { return JSON.parse(vals[i][2] || '[]'); } catch (e) { return []; }
    }
  }
  return [];
}

function saveOrder_(ss, me, day, keys) {
  let sh = ss.getSheetByName(ORDER_SHEET);
  if (!sh) { sh = newSheet_(ss, ORDER_SHEET); sh.getRange(1, 1, 1, 4).setValues([['名前', '日', '並び順(JSON)', '更新時刻']]); }
  const vals = sh.getDataRange().getValues();
  const rowVals = [me, day, JSON.stringify(keys || []), new Date()];
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === me && vals[i][1] === day) { sh.getRange(i + 1, 1, 1, 4).setValues([rowVals]); return; }
  }
  sh.appendRow(rowVals);
}
/* ========== Webアプリ：お品書き画像（アップロード・リンクから取得） ========== */

function oshiFolder_() {
  const folderId = PROP.getProperty('OSHI_FOLDER_ID');
  let folder;
  try { folder = folderId ? DriveApp.getFolderById(folderId) : null; } catch (e) { folder = null; }
  if (!folder) { folder = DriveApp.createFolder('C109_お品書き'); PROP.setProperty('OSHI_FOLDER_ID', folder.getId()); }
  return folder;
}

// 画像をドライブに保存し、アプリで表示できるURLを返す
function saveOshiBlob_(blob, day, v, F) {
  const name = `${day}_${str_(v[F.place])}_${str_(v[F.circle])}_${Date.now()}`.replace(/[\\/:*?"<>|]/g, '_');
  blob.setName(name);
  const file = oshiFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
}

function appendOshi_(ss, ctx, row, v, urls, member, how) {
  const cur = str_(v[ctx.F.oshi]);
  const all = (cur ? cur.split(/\s+/) : []).concat(urls);
  writeResult_(ctx, row, v, { oshi: all.join('\n'), updBy: member, updAt: new Date() });
  ss.getSheetByName(LOG_SHEET).appendRow([new Date(), ctx.sh.getName(), row, 'oshi',
    `${str_(v[ctx.F.place])} ${str_(v[ctx.F.circle])}`, member, how, '', '', 'up_' + Date.now(),
    str_(v[ctx.F.hall]), str_(v[ctx.F.place])]);
}

function uploadOshi_(member, req) {
  const m = String(req.dataUrl || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) throw new Error('画像データが不正です');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    const v = readRow_(ctx, req);
    const url = saveOshiBlob_(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'x.jpg'), req.day, v, ctx.F);
    appendOshi_(ss, ctx, Number(req.row), v, [url], member, 'お品書きを追加');
    return { url };
  } finally {
    lock.releaseLock();
  }
}

// X(Twitter)の投稿は非公式の中継サービス（fxtwitter / vxtwitter）経由で画像を探す。
// それ以外のサイトはページの代表画像（og:image）を使う。取れなかったら何もしない（手動で追加）。

const OSHI_FETCH_SHEET = 'お品書き取得';

const UA = 'Mozilla/5.0 (compatible; C109-oshinagaki/1.0)';

function tweetId_(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/i);
  return m ? m[1] : null;
}

// リンクから画像URLの候補を探す
function findImageUrls_(url) {
  const id = tweetId_(url);
  if (id) {
    const tries = [
      () => {
        const r = UrlFetchApp.fetch('https://api.fxtwitter.com/status/' + id, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
        if (r.getResponseCode() !== 200) return [];
        const t = JSON.parse(r.getContentText()).tweet || {};
        return ((t.media && t.media.photos) || []).map(p => p.url);
      },
      () => {
        const r = UrlFetchApp.fetch('https://api.vxtwitter.com/Twitter/status/' + id, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
        if (r.getResponseCode() !== 200) return [];
        const t = JSON.parse(r.getContentText());
        return (t.media_extended || []).filter(m => m.type === 'image').map(m => m.url)
          .concat((t.mediaURLs || []).filter(u => /\.(jpe?g|png|webp)/i.test(u)));
      },
    ];
    for (const f of tries) {
      try { const u = f(); if (u.length) return { urls: [...new Set(u)].slice(0, 4), via: 'X' }; } catch (e) {}
    }
    return { urls: [], via: 'X', reason: 'Xの投稿から画像を取れませんでした' };
  }
  if (/^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\//i.test(url)) return { urls: [], reason: 'Xの投稿URLではありません（プロフィール等）' };
  if (/^https?:\/\/([^/]+\.)?circle\.ms\//i.test(url)) return { urls: [], reason: 'コミケWebカタログのページからは取り込みません' };
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': UA } });
    if (r.getResponseCode() !== 200) return { urls: [], reason: 'ページを開けませんでした(' + r.getResponseCode() + ')' };
    const html = r.getContentText().slice(0, 300000);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (!m) return { urls: [], reason: '代表画像が見つかりませんでした' };
    const img = m[1].replace(/&amp;/g, '&');
    if (isGenericImage_(img)) return { urls: [], reason: '代表画像がサイト共通のロゴでした' };
    return { urls: [img], via: 'ページ' };
  } catch (e) {
    return { urls: [], reason: 'ページを開けませんでした' };
  }
}

// サイト共通のロゴ・既定画像（お品書きではないもの）
function isGenericImage_(url) {
  return /s\.pximg\.net\/(www|common)\//i.test(url)          // pixiv のロゴ（ユーザーページなど）
    || /circle\.ms\//i.test(url)                               // コミケWebカタログ
    || /(^|[\/_-])(logo|favicon|apple-touch-icon|default[_-]?ogp?|ogp[_-]?default|noimage|no_image)[^\/]*\.(png|jpe?g|gif|webp|svg)/i.test(url);
}

function downloadImage_(url) {
  if (/pbs\.twimg\.com/.test(url) && !/name=/.test(url)) url += (url.indexOf('?') < 0 ? '?' : '&') + 'name=large';
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
  if (r.getResponseCode() !== 200) return null;
  const blob = r.getBlob();
  if (!/^image\//.test(blob.getContentType() || '')) return null;
  if (blob.getBytes().length > 15 * 1024 * 1024) return null;
  return blob;
}

// 1行分を取り込む。戻り値 { added: 枚数, reason }
function fetchOshiForRow_(ss, ctx, row, member, pasted) {
  const v = ctx.sh.getRange(row, 1, 1, ctx.sh.getLastColumn()).getValues()[0];
  // アプリで貼り付けたURLがあればそれを優先、なければスプシのリンク
  const links = pasted ? [pasted] : (readLinks_(ctx.sh, ctx.F, ctx.sh.getLastRow(), ctx.sh.getName())[row] || []).map(l => l.url);
  if (!links.length) return { added: 0, reason: 'リンクがありません' };
  const have = str_(v[ctx.F.oshi]);
  const saved = [];
  let reason = '';
  for (const link of links) {
    const found = findImageUrls_(link);
    if (!found.urls.length) { reason = found.reason || reason; continue; }
    for (const u of found.urls) {
      if (have.indexOf(u) >= 0) continue;
      const blob = downloadImage_(u);
      if (blob) saved.push(saveOshiBlob_(blob, ctx.sh.getName(), v, ctx.F));
    }
    if (saved.length) break; // 最初に取れたリンクで十分
  }
  if (saved.length) appendOshi_(ss, ctx, row, v, saved, member, `リンクからお品書きを取得（${saved.length}枚）`);
  logFetch_(ss, ctx.sh.getName(), row, str_(v[ctx.F.circle]), links[0], saved.length ? `取得 ${saved.length}枚` : (reason || '画像なし'));
  return { added: saved.length, reason };
}

function logFetch_(ss, day, row, circle, link, result) {
  let sh = ss.getSheetByName(OSHI_FETCH_SHEET);
  if (!sh) { sh = newSheet_(ss, OSHI_FETCH_SHEET); sh.getRange(1, 1, 1, 6).setValues([['日時', '日', '行', 'サークル', 'リンク', '結果']]).setFontWeight('bold'); }
  sh.appendRow([new Date(), day, row, circle, link, result]);
}

// アプリの「リンクから取り込む」ボタン
function fetchOshiAction_(member, req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    readRow_(ctx, req); // 行ずれチェック
    const pasted = String(req.url || '').trim();
    if (pasted && !/^https?:\/\//i.test(pasted)) throw new Error('URLの形が正しくありません');
    return fetchOshiForRow_(ss, ctx, Number(req.row), member, pasted || null);
  } finally {
    lock.releaseLock();
  }
}

// 幹部がアプリから：指定日の「リンクはあるのにお品書きが空」の行をまとめて取り込む（約4分で打ち切り）
function fetchOshiDay_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('一括取り込みは幹部のみできます');
  const start = Date.now();
  const ss = ss_();
  const ctx = dayCtx_(ss, {}, req.day);
  const values = dayValues_(ctx.sh);
  const links = readLinks_(ctx.sh, ctx.F, values.length, req.day);
  let tried = 0, added = 0, rest = 0;
  for (let r = 1; r < values.length; r++) {
    const row = r + 1;
    if (!links[row] || str_(values[r][ctx.F.oshi])) continue;
    if (Date.now() - start > 4 * 60 * 1000) { rest++; continue; }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { const res = fetchOshiForRow_(ss, ctx, row, member); tried++; if (res.added) added++; }
    catch (e) { tried++; }
    finally { lock.releaseLock(); }
  }
  return { tried, added, rest };
}

// 共通ロゴの掃除：同じ画像（中身が同じ）が3つ以上のサークルに入っていたらロゴとみなして外し、ドライブからも削除
function cleanGenericOshi_(member) {
  if (member && !memberMap_().admin[member]) throw new Error('掃除は幹部のみできます');
  const start = Date.now();
  const ss = ss_();
  const entries = []; // { day, row, url, id }
  daySheets_(ss).forEach(day => {
    const ctx = dayCtx_(ss, {}, day);
    const vals = dayValues_(ctx.sh);
    for (let r = 1; r < vals.length; r++) {
      str_(vals[r][ctx.F.oshi]).split(/\s+/).filter(Boolean).forEach(url => {
        const m = url.match(/[?&]id=([\w-]+)/);
        if (m) entries.push({ day, row: r + 1, url, id: m[1], circle: str_(vals[r][ctx.F.circle]) });
      });
    }
  });
  const byHash = {};
  let checked = 0;
  for (const e of entries) {
    if (Date.now() - start > 4.5 * 60 * 1000) break;
    try {
      const bytes = DriveApp.getFileById(e.id).getBlob().getBytes();
      e.hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes));
      (byHash[e.hash] = byHash[e.hash] || []).push(e);
      checked++;
    } catch (err) { /* 消えたファイルは無視 */ }
  }
  const bad = new Set();
  Object.values(byHash).forEach(list => {
    if (new Set(list.map(x => x.day + '|' + x.circle)).size >= 3) list.forEach(x => bad.add(x.url));
  });
  if (!bad.size) return { checked, removed: 0, total: entries.length };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    daySheets_(ss).forEach(day => {
      const ctx = dayCtx_(ss, {}, day);
      const rng = ctx.sh.getRange(2, ctx.F.oshi + 1, Math.max(1, ctx.sh.getLastRow() - 1), 1);
      const vals = rng.getValues();
      let changed = false;
      const out = vals.map(r => {
        const urls = str_(r[0]).split(/\s+/).filter(Boolean);
        const keep = urls.filter(u => !bad.has(u));
        if (keep.length !== urls.length) changed = true;
        return [keep.join('\n')];
      });
      if (changed) rng.setValues(out);
    });
  } finally {
    lock.releaseLock();
  }
  entries.filter(e => bad.has(e.url)).forEach(e => { try { DriveApp.getFileById(e.id).setTrashed(true); } catch (err) {} });
  return { checked, removed: bad.size, total: entries.length };
}
/* ========== Webアプリ：Discord通知・案内・投稿 ========== */

function mergeNotices_(notices) {
  const out = [], tr = {}, dm = {};
  notices.forEach(n => {
    if (n.kind === 'transfer') {
      const key = n.from + '→' + n.to;
      if (!tr[key]) { tr[key] = { kind: 'transfer', to: n.to, from: n.from, by: n.by, labels: [] }; out.push(tr[key]); }
      tr[key].labels.push(n.label);
    } else if (n.kind === 'dm') {
      if (!dm[n.to]) { dm[n.to] = { kind: 'dm', to: n.to, lines: [] }; out.push(dm[n.to]); }
      dm[n.to].lines.push(n.text);
    } else {
      out.push(n);
    }
  });
  return out.map(n => {
    if (n.kind === 'transfer') {
      return { kind: 'channel', mention: [n.to],
        text: `🔁 分担を移行 ${n.from} → ${n.to}（操作：${n.by}）\n` + n.labels.map(l => '・' + l).join('\n') };
    }
    if (n.kind === 'dm') return { kind: 'dm', to: n.to, text: n.lines.join('\n') };
    return n;
  });
}

function sendNotice_(n) {
  if (n.kind === 'dm') {
    if (sendDM_(n.to, n.text)) return;
    // Botが使えないときはチャンネルでメンション
    return sendChannel_({ text: n.text, mention: [n.to] });
  }
  sendChannel_(n);
}

function sendChannel_(n) {
  const url = PROP.getProperty('DISCORD_WEBHOOK_URL');
  if (!url) return;
  const ids = (n.mention || []).map(m => memberMap_().byName[m]).filter(Boolean);
  const payload = {
    content: (ids.length ? ids.map(id => `<@${id}>`).join(' ') + ' ' : '') + n.text,
    allowed_mentions: { parse: [], users: ids },
  };
  try {
    UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
  } catch (e) { /* 通知の失敗で記録は止めない */ }
}

function sendDM_(memberName, text) {
  const token = PROP.getProperty('DISCORD_BOT_TOKEN');
  const id = memberMap_().byName[memberName];
  if (!token || !id) return false;
  const headers = { Authorization: 'Bot ' + token };
  try {
    const cache = CacheService.getScriptCache();
    let ch = cache.get('dm_' + id);
    if (!ch) {
      const r = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me/channels', {
        method: 'post', contentType: 'application/json', headers, payload: JSON.stringify({ recipient_id: id }), muteHttpExceptions: true,
      });
      if (r.getResponseCode() !== 200) return false;
      ch = JSON.parse(r.getContentText()).id;
      cache.put('dm_' + id, ch, 21600);
    }
    const r2 = UrlFetchApp.fetch(`https://discord.com/api/v10/channels/${ch}/messages`, {
      method: 'post', contentType: 'application/json', headers, payload: JSON.stringify({ content: text }), muteHttpExceptions: true,
    });
    return r2.getResponseCode() === 200;
  } catch (e) {
    return false;
  }
}

// 案内シート: A=順番 B=アイコン C=タイトル D=対象（全員/メンバー/幹部） E=本文（Markdown）
function getGuides_(ss, role) {
  const sh = ss.getSheetByName(GUIDE_SHEET);
  if (!sh) return [];
  const allow = { guest: ['全員'], member: ['全員', 'メンバー'], admin: ['全員', 'メンバー', '幹部'] }[role] || ['全員'];
  return sh.getDataRange().getValues().slice(1)
    .filter(r => str_(r[2]) && (str_(r[4]) || role === 'admin') && allow.indexOf(str_(r[3]) || '全員') >= 0)
    .sort((a, b) => (Number(a[0]) || 999) - (Number(b[0]) || 999))
    .map(r => ({ order: Number(r[0]) || '', icon: str_(r[1]), title: str_(r[2]), audience: str_(r[3]) || '全員',
      body: String(r[4] || ''), updatedBy: str_(r[5]), updatedAt: iso_(r[6]) }));
}

function guideSheet_(ss) {
  let sh = ss.getSheetByName(GUIDE_SHEET);
  if (!sh) { upgradeSheet(); sh = ss.getSheetByName(GUIDE_SHEET); }
  sh.getRange(1, 6, 1, 2).setValues([['更新者', '更新時刻']]);
  return sh;
}

// 幹部がアプリから案内を保存（origTitle が既存ならそのページを更新、なければ追加）
function saveGuide_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('案内の編集は幹部のみできます');
  const title = String(req.title || '').trim();
  if (!title) throw new Error('タイトルを入れてください');
  const audience = ['全員', 'メンバー', '幹部'].indexOf(req.audience) >= 0 ? req.audience : '全員';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const sh = guideSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const titles = vals.map(r => str_(r[2]));
    const orig = String(req.origTitle || '').trim();
    let row = orig ? titles.indexOf(orig) + 1 : 0;
    if (title !== orig && titles.indexOf(title) > 0) throw new Error('同じタイトルのページがすでにあります');
    // 他の幹部が先に保存していたら上書きしない
    if (row > 0 && req.baseUpdatedAt && iso_(vals[row - 1][6]) && iso_(vals[row - 1][6]) !== req.baseUpdatedAt) {
      throw new Error(`${str_(vals[row - 1][5])} さんが先に更新しています。一度閉じて開き直してください`);
    }
    let order = Number(req.order) || '';
    if (!order) order = row > 0 ? (Number(vals[row - 1][0]) || '') : Math.max(0, ...vals.slice(1).map(r => Number(r[0]) || 0)) + 1;
    const now = new Date();
    const out = [order, String(req.icon || '📄'), title, audience, String(req.body || ''), member, now];
    if (row > 0) sh.getRange(row, 1, 1, 7).setValues([out]);
    else sh.appendRow(out);
    return { savedAt: now.toISOString() };
  } finally {
    lock.releaseLock();
  }
}

function deleteGuide_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('案内の編集は幹部のみできます');
  const ss = ss_();
  const sh = guideSheet_(ss);
  const titles = sh.getDataRange().getValues().map(r => str_(r[2]));
  const row = titles.indexOf(String(req.title || '').trim()) + 1;
  if (row > 1) sh.deleteRow(row);
  return { deleted: row > 1 };
}

// 反省点・トラブル報告（「投稿」シートに追記。トラブルはDiscordにも流す）
function savePost_(member, req) {
  const kind = ['反省点', 'トラブル'].indexOf(req.kind) >= 0 ? req.kind : '反省点';
  const text = String(req.text || '').trim();
  if (!text) throw new Error('内容が空です');
  const ss = ss_();
  let sh = ss.getSheetByName(POST_SHEET);
  if (!sh) { sh = newSheet_(ss, POST_SHEET); sh.getRange(1, 1, 1, 4).setValues([['日時', '名前', '種類', '内容']]); }
  sh.appendRow([new Date(), member, kind, text]);
  if (kind === 'トラブル') sendChannel_({ text: `🚨 トラブル報告（${member}）\n${text}` });
  return { saved: true };
}
/* ========== Webアプリ：戻り報告・銀行との授受 ========== */

function reportSheet_(ss) {
  let sh = ss.getSheetByName(REPORT_SHEET);
  if (!sh) {
    sh = newSheet_(ss, REPORT_SHEET);
    sh.getRange(1, 1, 1, REPORT_HEADER.length).setValues([REPORT_HEADER]).setFontWeight('bold').setBackground('#ead1dc');
    sh.setFrozenRows(1);
  }
  return sh;
}

// { 名前: { done: {at, eta}, arrived: {at}, say: {at, text} } }（あとの記録が優先。「取消」で消える）
function getReports_(ss, day) {
  const sh = ss.getSheetByName(REPORT_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().forEach((r, i) => {
    if (!i || r[0] !== day) return;
    const n = str_(r[1]), k = str_(r[2]);
    const o = out[n] = out[n] || {};
    if (k === '買い物完了') { o.done = { at: iso_(r[4]), eta: iso_(r[3]) }; delete o.arrived; }
    else if (k === '到着') o.arrived = { at: iso_(r[4]) };
    else if (k === '取消') { delete o.done; delete o.arrived; }
    else if (MORNING_KINDS[k]) o[MORNING_KINDS[k]] = { at: iso_(r[4]) };
    else if (k === '朝の取消') { delete o.wake; delete o.leave; delete o.meet; }
    else if (k === 'ひとこと') { const t = str_(r[6]); if (t) o.say = { at: iso_(r[4]), text: t }; else delete o.say; }
  });
  return out;
}

// 当日朝の点呼（起床 → 出発 → 集合場所に到着）。アプリの一覧で見る。「出発」だけDiscordのチャンネルにも流す（やま 12/10）
const MORNING_KINDS = { '起床': 'wake', '出発': 'leave', '集合場所に到着': 'meet' };

// ひとこと（「休憩中」「応援ほしい」など、イマココに出す短い状態）。空で送ると消える。🆘 で始まるものだけチャンネルにも流す
const SAY_MAX = 40;
function setSay_(ss, member, op) {
  const text = String(op.text || '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
  const at = new Date(op.at || Date.now());
  const sh = reportSheet_(ss);
  if (!str_(sh.getRange(1, 7).getValue())) sh.getRange(1, 7).setValue(REPORT_HEADER[6]).setFontWeight('bold').setBackground('#ead1dc'); // 前からあるシートに見出しを足す
  sh.appendRow([op.day, member, 'ひとこと', '', at, '', text]);
  if (/^🆘/.test(text)) return [{ kind: 'channel', text: `${text}（${member}・${Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm')}）` }];
  return [];
}

function setReport_(ss, member, op) {
  if (op.kind === 'say') return setSay_(ss, member, op);
  const kind = { done: '買い物完了', arrived: '到着', reset: '取消', wake: '起床', leave: '出発', meet: '集合場所に到着', mreset: '朝の取消' }[op.kind];
  if (!kind) throw new Error('報告の種類が不正です');
  if (MORNING_KINDS[kind] || kind === '朝の取消') {
    const at = new Date(op.at || Date.now());
    reportSheet_(ss).appendRow([op.day, member, kind, '', at, '']);
    if (kind === '出発') return [{ kind: 'channel', text: `🚃 ${member} さんが家を出発しました（${Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm')}）` }];
    return [];
  }
  const names = memberMap_().names;
  const to = (op.to || []).filter(n => n !== member && names.indexOf(n) >= 0);
  const eta = op.kind === 'done' && op.eta ? new Date(op.eta) : '';
  const at = new Date(op.at || Date.now());
  reportSheet_(ss).appendRow([op.day, member, kind, eta, at, to.join('、')]);
  if (op.kind === 'reset') return [];
  const hm = d => Utilities.formatDate(d, 'Asia/Tokyo', 'HH:mm');
  const text = op.kind === 'done'
    ? `🛍️ ${member} さんが買い物を終えました。${eta ? hm(eta) + 'ごろ' : 'まもなく'}受け渡し所に戻ります`
    : `📍 ${member} さんが受け渡し所に到着しました（${hm(at)}）`;
  const notices = [{ kind: 'channel', text }];
  to.forEach(n => notices.push({ kind: 'dm', to: n, text: text + '\n→ 依頼した品物を受け取ってください' }));
  return notices;
}

// 1件＝1回のお金のやりとり。記録した側と反対の側が「確認」すると成立（＝エビデンス）。
//   メンバーが記録 → 幹部（銀行）が確認 ／ 幹部がメンバーの分を記録 → そのメンバーが確認
// 証拠画像（振込・PayPayの画面など）はドライブの非公開フォルダに保存し、本人と幹部だけがアプリから見られる

function bankTxSheet_(ss) {
  let sh = ss.getSheetByName(BANKTX_SHEET);
  if (!sh) {
    sh = newSheet_(ss, BANKTX_SHEET);
    sh.getRange(1, 1, 1, BANKTX_HEADER.length).setValues([BANKTX_HEADER]).setFontWeight('bold').setBackground('#cfe2f3');
    sh.setFrozenRows(1);
  }
  return sh;
}

function bankEvidenceFolder_() {
  const id = PROP.getProperty('BANK_FOLDER_ID');
  let f = null;
  try { f = id ? DriveApp.getFolderById(id) : null; } catch (e) { f = null; }
  if (!f) { f = DriveApp.createFolder('C109_銀行エビデンス（非公開）'); PROP.setProperty('BANK_FOLDER_ID', f.getId()); }
  return f;
}

// 区分（シートの値）→ 画面での種類。「先払い」は精算シートの「先払い金」行が SUMIFS で拾う
const TX_KIND = { pay: '銀行に支払い', receive: '銀行から受け取り', prepay: '先払い' };

const TX_DIR_ = { '銀行に支払い': 'pay', '銀行から受け取り': 'receive', '先払い': 'prepay' };

const TX_TEXT = { pay: '→ 銀行に支払い', receive: '← 銀行から受け取り', prepay: '→ 銀行に先払い' };

function txObj_(r, i) {
  return { row: i + 1, id: str_(r[0]), at: iso_(r[1]), day: str_(r[2]), name: str_(r[3]), dir: TX_DIR_[str_(r[4])] || 'pay',
    amount: Number(r[5]) || 0, method: str_(r[6]), by: str_(r[7]), hasImg: !!str_(r[8]), memo: str_(r[9]),
    confBy: str_(r[10]), confAt: iso_(r[11]), state: str_(r[12]) || '確認待ち' };
}

function getBankTx_(ss, day, me, isAdmin) {
  const sh = ss.getSheetByName(BANKTX_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().map(txObj_).filter((t, i) => i && t.day === day && (isAdmin || t.name === me));
}

function bankTx_(member, req) {
  const mm = memberMap_();
  const name = str_(req.name) || member;
  if (name !== member && !mm.admin[member]) throw new Error('他の人の分を記録できるのは幹部だけです');
  if (mm.names.indexOf(name) < 0) throw new Error('メンバーにいない名前です: ' + name);
  const amount = Math.round(Number(req.amount));
  if (!(amount > 0)) throw new Error('金額を入れてください');
  const dir = TX_KIND[req.dir] || TX_KIND.pay;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let rec;
  try {
    const ss = ss_();
    if (daySheets_(ss).indexOf(req.day) < 0) throw new Error('日付が不正です');
    const sh = bankTxSheet_(ss);
    // 二重送信：同じ送信IDはそのまま返す
    if (req.cid) {
      const vals = sh.getDataRange().getValues();
      for (let i = 1; i < vals.length; i++) if (str_(vals[i][0]) === String(req.cid)) return { tx: txObj_(vals[i], i), dup: true };
    }
    let fileId = '';
    const m = String(req.dataUrl || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
    if (m) {
      const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], `${req.day}_${name}_${dir}_${Date.now()}.jpg`.replace(/[\\/:*?"<>|]/g, '_'));
      fileId = bankEvidenceFolder_().createFile(blob).getId(); // 共有しない（非公開）
    }
    const id = String(req.cid || ('t' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)));
    const row = [id, new Date(), req.day, name, dir, amount, str_(req.method) || '現金', member, fileId, str_(req.memo), '', '', '確認待ち'];
    sh.appendRow(row);
    rec = txObj_(row, sh.getLastRow() - 1);
  } finally {
    lock.releaseLock();
  }
  // 相手側に確認をお願いする
  const text = `🏦 ${name} さん ${TX_TEXT[rec.dir]} ¥${amount.toLocaleString()}（${rec.method}・${String(req.day).split('_')[0]}）\n記録：${member}${rec.hasImg ? '（証拠画像あり）' : ''}\n→ アプリの銀行タブで「確認」をお願いします`;
  if (name === member) {
    const admins = Object.keys(mm.admin).filter(a => a !== member);
    const viaDM = admins.filter(a => sendDM_(a, text));
    if (!viaDM.length) sendNotice_({ kind: 'channel', text });
  } else {
    sendNotice_({ kind: 'dm', to: name, text });
  }
  return { tx: rec };
}

function bankTxConfirm_(member, req) {
  const mm = memberMap_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = bankTxSheet_(ss_());
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex((r, k) => k && str_(r[0]) === String(req.id));
    if (i < 1) throw new Error('記録が見つかりません');
    const t = txObj_(vals[i], i);
    if (req.cancel) {
      if (t.by !== member && !mm.admin[member]) throw new Error('取り消せるのは記録した人か幹部だけです');
      if (t.state === '確認済み' && !mm.admin[member]) throw new Error('確認済みの記録は幹部しか取り消せません');
      sh.getRange(i + 1, 11, 1, 3).setValues([[member, new Date(), '取消']]);
      return { ok: true };
    }
    if (t.state !== '確認待ち') throw new Error('この記録は「' + t.state + '」です');
    // 記録した側と反対の側が確認する
    const recordedBySelf = t.by === t.name;
    const can = recordedBySelf ? (mm.admin[member] && member !== t.name) : (member === t.name);
    if (!can) throw new Error(recordedBySelf ? '確認は銀行（幹部）がします' : `確認は ${t.name} さん本人がします`);
    sh.getRange(i + 1, 11, 1, 3).setValues([[member, new Date(), '確認済み']]);
    if (recordedBySelf) sendNotice_({ kind: 'dm', to: t.name, text: `✅ 銀行との授受 ¥${t.amount.toLocaleString()} を ${member} さんが確認しました` });
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function bankImg_(member, req) {
  const sh = ss_().getSheetByName(BANKTX_SHEET);
  if (!sh) throw new Error('記録がありません');
  const r = sh.getDataRange().getValues().find((x, k) => k && str_(x[0]) === String(req.id));
  if (!r || !str_(r[8])) throw new Error('証拠画像がありません');
  if (str_(r[3]) !== member && !memberMap_().admin[member]) throw new Error('見られるのは本人と幹部だけです');
  const blob = DriveApp.getFileById(str_(r[8])).getBlob();
  return { dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
/* ========== Webアプリ：朝の受付（カンパ・通行証）とカンパ財布 ========== */

const dayLabel_ = day => String(day || '').split('_')[0].normalize('NFKC'); // '1日目_29日(火)' → '1日目'

function morningSheet_(ss) {
  let sh = ss.getSheetByName(MORNING_SHEET);
  if (!sh) {
    sh = newSheet_(ss, MORNING_SHEET);
    sh.getRange(1, 1, 1, MORNING_HEADER.length).setValues([MORNING_HEADER]).setFontWeight('bold').setBackground('#fce5cd');
    sh.setFrozenRows(1);
    sh.getRange('F:F').setNumberFormat('HH:mm');
  }
  return sh;
}

function walletSheet_(ss) {
  let sh = ss.getSheetByName(WALLET_SHEET);
  if (!sh) {
    sh = newSheet_(ss, WALLET_SHEET);
    sh.getRange(1, 1, 1, WALLET_HEADER.length).setValues([WALLET_HEADER]).setFontWeight('bold').setBackground('#d9ead3');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('M/d HH:mm');
    sh.getRange('E:E').setNumberFormat('#,##0');
  }
  return sh;
}

// その日の受付名簿を初めて開いたときに作る。
// 「通行証関連」シートがあれば：2行目＝名前、A列「1日目」などの行の記号で参加者を決める
//   ☆＝スタッフ参加（自分で入場・カンパ0）／◆＝一般参加（カンパは目安額）／?＝未定／☓・-・空＝不参加
// なければ「メンバー」シートの全員。通行証の初期値は、メンバー表の「○日目通行証」（例：やま①）。
//カンパの目安は「本組カンパ」の「1日目参加」などの行（I列名・J列金額）
function seedMorning_(ss, sh, day) {
  const label = dayLabel_(day);
  const guide = {};
  const ks = ss.getSheetByName('本組カンパ');
  if (ks) ks.getDataRange().getValues().forEach(r => {
    const name = String(r[8] || '').normalize('NFKC');
    if (name.indexOf('日目参加') > 0) guide[name.replace('参加', '')] = Number(String(r[9]).replace(/[^0-9]/g, '')) || 0;
  });
  const std = guide[label] || 0;
  const rows = [];
  const passOf = passOfDay_(label);
  const ps = ss.getSheetByName('通行証関連');
  if (ps) {
    const v = ps.getDataRange().getValues();
    const names = v[1] || [];
    const line = v.find(r => String(r[0] || '').normalize('NFKC').trim() === label);
    if (line) names.forEach((n, c) => {
      n = str_(n); const mark = str_(line[c]);
      if (!c || !n || !mark || /^[☓×xX✕\-－ー]$/.test(mark)) return;
      if (mark === '☆') rows.push([day, n, 0, passOf[n] || 'スタッフ（各自）', '', '', '', 'スタッフ', rows.length + 1]);
      else rows.push([day, n, std, passOf[n] || '', '', '', '', mark === '?' || mark === '？' ? '参加未定' : '', rows.length + 1]);
    });
  }
  if (!rows.length) members_().forEach(m => rows.push([day, m, std, passOf[m] || '', '', '', '', '', rows.length + 1]));
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, MORNING_HEADER.length).setValues(rows);
}

// メンバー表の「○日目通行証」：{ 名前: 'やま①' }。列がなければ空
function passOfDay_(label) {
  try { const p = memberMap_().passDay || {}; return p[label] || {}; } catch (e) { return {}; }
}

function getMorning_(ss, day) {
  const sh = morningSheet_(ss);
  let vals = sh.getDataRange().getValues();
  if (!vals.slice(1).some(r => r[0] === day)) {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      vals = sh.getDataRange().getValues();
      if (!vals.slice(1).some(r => r[0] === day)) { seedMorning_(ss, sh, day); vals = sh.getDataRange().getValues(); }
    } finally { lock.releaseLock(); }
  }
  const rows = [];
  vals.forEach((r, i) => {
    if (!i || r[0] !== day) return;
    rows.push({ row: i + 1, name: str_(r[1]), kanpa: Number(r[2]) || 0, pass: str_(r[3]), done: !!str_(r[4]),
      at: iso_(r[5]), by: str_(r[6]), memo: str_(r[7]), order: Number(r[8]) || i });
  });
  rows.sort((a, b) => a.order - b.order);
  // 受付で未設定の人は、メンバー表の「○日目通行証」を表示（受付で入れた値のほうが優先）
  const passOf = passOfDay_(dayLabel_(day));
  rows.forEach(r => { if (!r.pass && passOf[r.name]) { r.pass = passOf[r.name]; r.passFrom = 'member'; } });
  const passTypes = [...new Set([...Object.values(passOf), ...PASS_TYPES])]
    .sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
  const w = walletSheet_(ss).getDataRange().getValues().slice(1).filter(r => r[4] !== '');
  const total = w.reduce((a, r) => a + (Number(r[4]) || 0), 0);
  const today = w.filter(r => r[1] === day).reduce((a, r) => a + (Number(r[4]) || 0), 0);
  const recent = w.slice(-30).reverse().map(r => ({ at: iso_(r[0]), day: str_(r[1]), kind: str_(r[2]), memo: str_(r[3]), amount: Number(r[4]) || 0, by: str_(r[5]) }));
  return { rows, passTypes, passSharedOk: PASS_SHARED_OK, wallet: { total, today, recent } };
}

function walletAppend_(ss, day, kind, memo, amount, member, id) {
  walletSheet_(ss).appendRow([new Date(), day, kind, memo, amount, member, id || '']);
}

// 受付の1行を更新：kanpa / pass / memo の変更、done（完了・取り消し）、add（人を追加）
function setMorning_(ss, member, op) {
  const sh = morningSheet_(ss);
  if (op.add) {
    const name = str_(op.add);
    if (!name) throw new Error('名前を入れてください');
    sh.appendRow([op.day, name, Math.max(0, Math.round(Number(op.kanpa) || 0)), str_(op.pass), '', '', '', str_(op.memo), sh.getLastRow() + 1]);
    return;
  }
  const row = Number(op.row);
  const v = row >= 2 ? sh.getRange(row, 1, 1, MORNING_HEADER.length).getValues()[0] : null;
  if (!v || v[0] !== op.day || str_(v[1]) !== String(op.name)) throw new Error('受付の行がずれています: ' + op.name);
  if (op.kanpa != null && op.kanpa !== '') {
    if (str_(v[4])) throw new Error(`${op.name} さんは対応済みです。金額を変えるときは先に完了を取り消してください`);
    v[2] = Math.max(0, Math.round(Number(op.kanpa) || 0));
  }
  if (op.pass != null) v[3] = str_(op.pass);
  if (op.memo != null) v[7] = str_(op.memo);
  if (op.done === true && !str_(v[4])) {
    if (!str_(v[3])) v[3] = passOfDay_(dayLabel_(op.day))[str_(v[1])] || ''; // メンバー表の通行証を受付の記録にも残す
    v[4] = '○'; v[5] = new Date(op.at || Date.now()); v[6] = member;
    if (Number(v[2]) > 0) walletAppend_(ss, op.day, 'カンパ', v[1] + (v[3] ? `（${v[3]}）` : ''), Number(v[2]), member, op.id);
  } else if (op.done === false && str_(v[4])) {
    if (Number(v[2]) > 0) walletAppend_(ss, op.day, 'カンパ取消', v[1], -Number(v[2]), member, op.id);
    v[4] = ''; v[5] = ''; v[6] = '';
  }
  sh.getRange(row, 1, 1, MORNING_HEADER.length).setValues([v]);
}

// 財布の手入力：in（入れた）／out（使った）／set（数えた金額に合わせる＝差額を記録）
function addWallet_(ss, member, op) {
  const amt = Math.round(Number(op.amount));
  if (!(amt >= 0)) throw new Error('金額が不正です');
  const memo = str_(op.memo);
  if (op.kind === 'in') walletAppend_(ss, op.day, '入金', memo, amt, member, op.id);
  else if (op.kind === 'out') { if (!memo) throw new Error('何に使ったかを入れてください'); walletAppend_(ss, op.day, '支出', memo, -amt, member, op.id); }
  else if (op.kind === 'set') {
    const cur = walletSheet_(ss).getDataRange().getValues().slice(1).reduce((a, r) => a + (Number(r[4]) || 0), 0);
    if (amt !== cur) walletAppend_(ss, op.day, '残高合わせ', memo || `数えたら ¥${amt.toLocaleString()}`, amt - cur, member, op.id);
  } else throw new Error('不明な区分です');
}
/* ========== Webアプリ：買いたいサークルリスト（CSV）の取り込み ========== */

// 画面で CSV を読み、日ごとに { day, requester, circles:[{place, circle, hall}] } を送ってくる。
// ・すでに日別シートにあるサークル（配置か、サークル名が同じ）は行を足さない
// ・配置は CSV の 地区＋ブロック＋スペース番号＋a/b（a/b がなければ「未入力」。あとで人が直す。条件付き書式で赤）
// ・新しいサークルは、「集計」の行の上の空き行（足りなければ行を挿入）に 配置・サークル名・ホール を書く
//   （頒布物・価格・数量は空のまま）。「合計」「必要金額」などの数式は、上の行と同じ形で入れる（addDayRows_）
// ・依頼した人の列のセル（そのサークルの行すべて）を塗る。数量は入れない
// ・自分の分はだれでも取り込める。ほかの人の分は幹部だけ
// dryRun のときは、数えるだけでシートは変えない
// 返す results：送られた順に { i, result: 'added'（新規登録）| 'existing'（登録済み）| 'dup'（CSVの中で重複）| 'error', reason }

const IMPORT_COLOR = '#cfe2f3'; // 取り込みで塗るセルの色（薄い青）

// 配置の比べ方：全角→半角、空白・ハイフン・「未入力」をとる、先頭の 東/西/南（＋数字）をとる、最後の a/b だけ小文字に
// （ブロックの大文字・小文字は区別する：東の「A」と南の「a」は別のブロック）
function placeKey_(p) {
  return String(p || '').normalize('NFKC').replace(/[\s\-－ー―‐]/g, '').replace(/未入力/g, '').replace(/^[東西南]\d*/, '').replace(/[AB]$/, m => m.toLowerCase());
}
// a/b をとったもの（「東A01未入力」と「A-01a」を同じ場所として見つけるため）
function placeBase_(k) { return String(k || '').replace(/[ab]+$/, ''); }

function circleKey_(c) { return String(c || '').normalize('NFKC').replace(/\s/g, '').toLowerCase(); }

function importCircles_(member, req) {
  const mm = memberMap_();
  // 自分の分はだれでも。ほかの人の分は幹部だけ
  if (str_(req.requester) !== member && !mm.admin[member]) throw new Error('ほかの人の分は幹部だけが取り込めます');
  const ss = ss_();
  const day = str_(req.day);
  if (daySheets_(ss).indexOf(day) < 0) throw new Error('日別シートが見つかりません: ' + day);
  const who = str_(req.requester);
  if (mm.names.indexOf(who) < 0) throw new Error('メンバー表にいない人です: ' + who);
  const sh = ss.getSheetByName(day);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const lastCol = sh.getLastColumn();
    const values = dayValues_(sh); // 「集計」の行の上まで
    const F = fields_(values[0]);
    if (F.place == null || F.circle == null) throw new Error(day + ' に「配置」「サークル名」の列が見つかりません');
    const wc = F.m[who];
    if (wc == null) throw new Error(`${day} に「${who}」の列がありません（メンバー追加で列を作ってください）`);

    // 今あるサークル → 行番号（1始まり）の一覧
    const byPlace = {}, byBase = {}, byName = {};
    for (let r = 1; r < values.length; r++) {
      const p = placeKey_(values[r][F.place]), c = circleKey_(values[r][F.circle]);
      if (p) (byPlace[p] = byPlace[p] || []).push(r + 1);
      if (p) (byBase[placeBase_(p)] = byBase[placeBase_(p)] || []).push(r + 1);
      if (c) (byName[c] = byName[c] || []).push(r + 1);
    }

    const seen = {};
    const added = [], existing = [], dupInCsv = [];
    const paint = [], results = [];
    (req.circles || []).forEach((x, i) => {
      const place = str_(x.place), circle = str_(x.circle);
      const pk = placeKey_(place), ck = circleKey_(circle);
      if (!pk && !ck) { results.push({ i, result: 'error', reason: '配置もサークル名もない' }); return; }
      if (!ck) { results.push({ i, result: 'error', reason: 'サークル名がない' }); return; }
      const k = pk || ('#' + ck);
      if (seen[k] || seen['#' + ck]) { dupInCsv.push(circle || place); results.push({ i, result: 'dup' }); return; }
      seen[k] = 1; seen['#' + ck] = 1;
      // a/b がわからない側（「未入力」）があるときは、a/b をとって比べる
      const noAb = pk && pk === placeBase_(pk);
      const rows = (pk && (byPlace[pk] || (noAb ? byBase[pk] : byPlace[placeBase_(pk)]))) || byName[ck] || null;
      if (rows) { existing.push(circle || place); rows.forEach(r => paint.push(r)); results.push({ i, result: 'existing', row: rows[0] }); return; }
      results.push({ i, result: 'added' });
      added.push({ place, circle, hall: str_(x.hall) });
    });

    if (!req.dryRun) {
      if (added.length) {
        const start = addDayRows_(sh, added.length);
        const col = (i, arr) => sh.getRange(start, i + 1, arr.length, 1).setValues(arr.map(v => [v]));
        col(F.place, added.map(a => a.place));
        col(F.circle, added.map(a => a.circle));
        if (F.hall != null) col(F.hall, added.map(a => a.hall));
        added.forEach((a, i) => paint.push(start + i));
        let n = 0; results.forEach(r => { if (r.result === 'added') r.row = start + n++; });
      }
      ensureDayRules_(sh, F); // 「未入力」の配置を赤く・優先度の上限を超えたセルに色（条件付き書式）
      // 依頼した人のセルを塗る（数量は入れない）
      const uniq = [...new Set(paint)];
      if (uniq.length) sh.getRangeList(uniq.map(r => colLetter_(wc + 1) + r)).setBackground(IMPORT_COLOR);
    }
    return { day, requester: who, results, added: added.map(a => a.circle || a.place), existing, dupInCsv, painted: !req.dryRun };
  } finally {
    lock.releaseLock();
  }
}
/* ========== スプシで動く：「行を10追加」のチェックボックス（編集トリガー onDaySheetEdit） ========== */

// upgradeSheet が、各日別シートの「＜集計＞」の行のすぐ上に1行入れて、A列に「行を10追加」、B列にチェックボックスを置き、
// 編集のトリガー（onDaySheetEdit）を入れる。チェックを入れると、その行の上に ADD_ROWS 行足してチェックを外す
const ADD_ROWS = 10;

function setupAddRowBoxes_(ss) {
  const trig = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onDaySheetEdit');
  if (!trig.some(t => t.getTriggerSourceId() === ss.getId())) ScriptApp.newTrigger('onDaySheetEdit').forSpreadsheet(ss).onEdit().create();
  trig.filter(t => t.getTriggerSourceId() !== ss.getId()).forEach(t => ScriptApp.deleteTrigger(t)); // 前のスプシの分は消す
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const all = sh.getDataRange().getValues();
    let s = -1;
    for (let r = 1; r < all.length; r++) if (isSumRow_(all[r])) { s = r; break; }
    if (s < 0) return; // 「＜集計＞」の行がないシートには置かない
    // 前の版で「集計」の右どなりに置いたチェックボックスを外す
    const c = all[s].slice(0, 3).findIndex(v => SUM_MARK_.test(String(v).normalize('NFKC').trim())) + 1;
    if (typeof all[s][c] === 'boolean') sh.getRange(s + 1, c + 1).removeCheckboxes().clearNote();
    if (all.some(isAddRow_)) return; // もうある
    sh.insertRowsBefore(s + 1, 1);
    const row = s + 1; // 入れた行（1始まり）
    sh.getRange(row, 1, 1, sh.getLastColumn()).clearContent().clearDataValidations().clearNote().setBackground(null);
    sh.getRange(row, 1).setValue(`行を${ADD_ROWS}追加`).setFontWeight('bold');
    sh.getRange(row, 2).insertCheckboxes().setValue(false).setNote(`チェックを入れると、この行の上に${ADD_ROWS}行追加します（合計などの数式もコピー）`);
  });
}

// インストール型の編集トリガー（スプシを編集した人がだれでも動く。実行はトリガーを入れた人の権限）
function onDaySheetEdit(e) {
  try {
    if (e && e.range && e.range.getSheet().getName() === CSV_SHEET) return onCsvSheetEdit_(e); // CSV取り込みシート
    if (e && e.range && e.range.getSheet().getName() === PRINT_SHEET) return onPrintSheetEdit_(e); // リスト印刷シート
    if (!e || !e.range || e.range.getColumn() !== 2 || String(e.value).toUpperCase() !== 'TRUE') return;
    const sh = e.range.getSheet();
    if (!DAY_SHEET_PATTERN.test(sh.getName())) return;
    if (!isAddRow_(sh.getRange(e.range.getRow(), 1, 1, 1).getValues()[0])) return;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { addDayRows_(sh, ADD_ROWS, true); } finally { lock.releaseLock(); }
    // 行が増えたので、チェックボックスの行は下にずれている
    const all = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
    const r = all.findIndex((v, i) => i && isAddRow_(v));
    if (r > 0) sh.getRange(r + 1, 2).setValue(false);
    try { sh.getParent().toast(`${ADD_ROWS}行追加しました（書式・数式もコピー）`, '買い物アプリ', 3); } catch (x) {}
  } catch (err) {
    try { e.range.setValue(false); e.range.getSheet().getParent().toast('行を追加できませんでした：' + err.message, '買い物アプリ', 6); } catch (x) {}
  }
}
/* ========== スプシで動く：お品書きの自動取得（時間トリガー autoFetchOshi） ========== */

// まとめて取り込む：リンクがあってお品書きが空の行を対象（定期実行用）。一度試した行は6時間あけて再挑戦
function autoFetchOshi() {
  const start = Date.now();
  const ss = ss_();
  const tried = {};
  const log = ss.getSheetByName(OSHI_FETCH_SHEET);
  if (log) log.getDataRange().getValues().slice(1).forEach(r => { tried[r[1] + '|' + r[2]] = r[0]; });
  let done = 0;
  for (const day of daySheets_(ss)) {
    const ctx = dayCtx_(ss, {}, day);
    const values = dayValues_(ctx.sh);
    const links = readLinks_(ctx.sh, ctx.F, values.length, day);
    for (let r = 1; r < values.length; r++) {
      if (Date.now() - start > 4.5 * 60 * 1000) return Logger.log(`時間切れで中断（${done}行処理）。次回の実行で続きから`);
      const row = r + 1;
      if (!links[row] || str_(values[r][ctx.F.oshi])) continue;
      const t = tried[day + '|' + row];
      if (t instanceof Date && Date.now() - t < 6 * 3600 * 1000) continue;
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { fetchOshiForRow_(ss, ctx, row, '自動取得'); } catch (e) { logFetch_(ss, day, row, '', '', 'エラー: ' + e.message); }
      finally { lock.releaseLock(); }
      done++;
    }
  }
  Logger.log(`お品書きの自動取得が終わりました（${done}行を処理）`);
}

// 1時間ごとに autoFetchOshi を動かす（1回だけ実行）
function setupAutoFetchTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'autoFetchOshi').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('autoFetchOshi').timeBased().everyHours(1).create();
  Logger.log('1時間ごとの自動取得を設定しました');
}
/* ========== スプシで動く：「CSV取り込み」シート（編集トリガー onDaySheetEdit から呼ぶ） ========== */

// アプリを使わずに、スプシだけで「買いたいサークルリスト（CSV）」を取り込むためのシート（人が使うので表示のまま）。
// 使い方：依頼した人・日・色を選ぶ → CSVをメモ帳などで開いて全部コピー → A12 に貼り付け
//        → 「確認する」にチェック（件数だけ数える）→「取り込む」にチェック（日別シートに書く）
// 書き方はアプリの取り込みと同じ（importCircles_）：新しいサークルは「＜集計＞」の上に行を足し、
// 配置は 地区＋ブロック＋番号＋a/b（なければ「未入力」）、依頼した人のセルを塗る（数量は空のまま）
const CSV_SHEET = 'CSV取り込み';
const CSV_FIRST_ROW = 12;   // CSVを貼る最初の行
const CSV_CELLS = { who: 'B4', day: 'B5', colors: 'B6', check: 'B7', run: 'B8', result: 'B9' };
const CSV_AUTO_DAY = 'CSVの曜日で自動';

function csvImportSheet_(ss) {
  let sh = ss.getSheetByName(CSV_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CSV_SHEET, ss.getSheets().length);
    sh.getRange('A1').setValue('📄 買いたいサークルリスト（CSV）の取り込み').setFontSize(14).setFontWeight('bold');
    sh.getRange('A2').setValue('① 依頼した人・日・色を選ぶ　② CSVをメモ帳などで開いて全部コピーし、A12を選んで貼り付け　③「確認する」にチェック → 結果を見て「取り込む」にチェック\n'
      + 'すでに買い物リストにあるサークルは行を足さず、依頼した人のセルを塗るだけ。数量は空のままなので、あとで入れてください。配置の a/b はCSVにないので「未入力」と入ります（赤くなったら直す）');
    sh.getRange('A2:F2').merge().setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(2, 64);
    sh.getRange('A4:A9').setValues([['依頼した人'], ['日'], ['取り込む色の番号'], ['① 確認する'], ['② 取り込む'], ['結果']]).setFontWeight('bold');
    sh.getRange(CSV_CELLS.colors).setNote('Webカタログのチェック色の番号。例：1,3（空なら全部）');
    sh.getRange('A11').setValue('↓ A12 から下に CSV を貼り付け（取り込みが終わったら消してOK）').setFontWeight('bold');
    sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 360);
    sh.getRange(CSV_CELLS.result).setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(9, 120);
  }
  // プルダウン・チェックボックスは毎回入れ直す（メンバーや日別シートが変わっても合うように）
  const dv = list => SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
  const names = members_();
  if (names.length) sh.getRange(CSV_CELLS.who).setDataValidation(dv(names));
  sh.getRange(CSV_CELLS.day).setDataValidation(dv([CSV_AUTO_DAY].concat(daySheets_(ss))));
  if (!str_(sh.getRange(CSV_CELLS.day).getValue())) sh.getRange(CSV_CELLS.day).setValue(CSV_AUTO_DAY);
  [CSV_CELLS.check, CSV_CELLS.run].forEach(a => { const r = sh.getRange(a); if (typeof r.getValue() !== 'boolean') r.insertCheckboxes(); });
  return sh;
}

// CSVの文字列 → 行の配列（"…" の中の , と改行に対応）
function parseCsvText_(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim()));
}

// 貼り付けた範囲 → CSVの行。1列に1行ずつ貼られたときは文字列を読み、列に分かれて貼られたときはそのまま使う
function csvRowsFromSheet_(values) {
  const lines = [], out = [];
  values.forEach(r => {
    const cells = r.map(v => (v instanceof Date ? '' : String(v)));
    const filled = cells.filter(c => c !== '').length;
    if (!filled) return;
    if (filled === 1 && cells[0] !== '' && cells.slice(1).every(c => c === '')) lines.push(cells[0]);
    else { if (lines.length) { out.push(...parseCsvText_(lines.join('\n'))); lines.length = 0; } out.push(cells); }
  });
  if (lines.length) out.push(...parseCsvText_(lines.join('\n')));
  return out;
}

// CSVの「曜日」など → 日別シート名（分からなければ null）
function csvDayName_(v, days) {
  const t = String(v || '').normalize('NFKC').trim(); if (!t) return null;
  let m = t.match(/([1-3])日目/); if (m) return days.find(d => d.indexOf(m[1] + '日目') === 0) || null;
  m = t.match(/^(\d{1,2})(日)?$/) || t.match(/(\d{1,2})日/);
  if (m) { const d = days.find(x => new RegExp('[_月]' + Number(m[1]) + '日').test(x)); if (d) return d; }
  m = t.match(/^[(（]?([月火水木金土日])[)）]?(曜日?)?$/);
  if (m) { const d = days.find(x => x.indexOf('(' + m[1] + ')') >= 0 || x.indexOf('（' + m[1] + '）') >= 0); if (d) return d; }
  return null;
}

// 行の配列 → [{ place, circle, hall, dayRaw, color }]（アプリの csvCircles と同じ読み方）
function csvCirclesFromRows_(rows) {
  const z = v => String(v == null ? '' : v).normalize('NFKC').trim();
  const out = [];
  if (rows.some(r => z(r[0]) === 'Circle')) {
    rows.filter(r => z(r[0]) === 'Circle').forEach(r => {
      const block = z(r[7]), no = z(r[8]), sub = z(r[21]);
      const ab = sub === '0' ? 'a' : sub === '1' ? 'b' : /^[ab]$/i.test(sub) ? sub.toLowerCase() : '';
      const place = block && no ? `${z(r[6])}${block}${no.padStart(2, '0')}${ab || '未入力'}` : '';
      out.push({ place, circle: z(r[10]), hall: z(r[6]), dayRaw: z(r[5]), color: z(r[2]) || 'なし' });
    });
    return out;
  }
  const hi = rows.findIndex(r => r.some(c => /サークル名?/.test(z(c))));
  if (hi < 0) return out;
  const h = rows[hi].map(z);
  const col = re => h.findIndex(x => re.test(x));
  const cP = col(/^(配置|スペース)/), cC = col(/^サークル(名)?$|^サークル名/), cH = col(/^(ホール|地区)/), cD = col(/^(日|曜日|参加日)/), cK = col(/^(色|チェック色)/);
  rows.slice(hi + 1).forEach(r => {
    const circle = cC >= 0 ? z(r[cC]) : '', place = cP >= 0 ? z(r[cP]) : '';
    if (!circle && !place) return;
    out.push({ place, circle, hall: cH >= 0 ? z(r[cH]) : '', dayRaw: cD >= 0 ? z(r[cD]) : '', color: (cK >= 0 && z(r[cK])) || 'なし' });
  });
  return out;
}

function onCsvSheetEdit_(e) {
  const sh = e.range.getSheet();
  const a1 = e.range.getA1Notation();
  if ([CSV_CELLS.check, CSV_CELLS.run].indexOf(a1) < 0 || String(e.value).toUpperCase() !== 'TRUE') return;
  const dryRun = a1 === CSV_CELLS.check;
  const out = sh.getRange(CSV_CELLS.result);
  try {
    const ss = sh.getParent();
    const who = str_(sh.getRange(CSV_CELLS.who).getValue());
    if (!who) throw new Error('「依頼した人」を選んでください');
    const days = daySheets_(ss);
    const daySel = str_(sh.getRange(CSV_CELLS.day).getValue()) || CSV_AUTO_DAY;
    const want = str_(sh.getRange(CSV_CELLS.colors).getValue()).normalize('NFKC').split(/[\s,、・]+/).filter(Boolean);
    const last = sh.getLastRow();
    if (last < CSV_FIRST_ROW) throw new Error('A12 から下に CSV を貼り付けてください');
    const vals = sh.getRange(CSV_FIRST_ROW, 1, last - CSV_FIRST_ROW + 1, Math.max(1, sh.getLastColumn())).getValues();
    const all = csvCirclesFromRows_(csvRowsFromSheet_(vals));
    if (!all.length) throw new Error('サークルが読み取れませんでした（CSVの形を確認してください）');
    const colorCount = {};
    all.forEach(x => { colorCount[x.color] = (colorCount[x.color] || 0) + 1; });
    const sel = want.length ? all.filter(x => want.indexOf(x.color) >= 0) : all;
    if (!sel.length) throw new Error('選んだ色のサークルがありません');
    // 日ごとに分ける
    const byDay = {}, noDay = [];
    sel.forEach(x => {
      const d = daySel !== CSV_AUTO_DAY ? daySel : csvDayName_(x.dayRaw, days);
      if (!d) { noDay.push(x.circle || x.place); return; }
      (byDay[d] = byDay[d] || []).push({ place: x.place, circle: x.circle, hall: x.hall });
    });
    const lines = [`${dryRun ? '【確認】' : '【取り込み済み】'} ${who} さんの分　${Utilities.formatDate(new Date(), TZ, 'M/d HH:mm')}`,
      '色ごとの件数：' + Object.keys(colorCount).map(c => `${c}（${colorCount[c]}件）`).join('　')];
    Object.keys(byDay).forEach(d => {
      const r = importCircles_(who, { day: d, requester: who, circles: byDay[d], dryRun });
      const n = k => r.results.filter(x => x.result === k).length;
      lines.push(`${d}：新規 ${n('added')}件／登録済み ${n('existing')}件／CSVの中で重複 ${n('dup')}件／エラー ${n('error')}件`);
    });
    if (noDay.length) lines.push(`日が分からず取り込めなかった ${noDay.length}件（「日」を選んで、もう一度）：` + noDay.slice(0, 10).join('、') + (noDay.length > 10 ? ' ほか' : ''));
    if (dryRun) lines.push('→ よければ「② 取り込む」にチェック');
    out.setValue(lines.join('\n'));
  } catch (err) {
    out.setValue('⚠️ ' + (err.message || err));
  } finally {
    e.range.setValue(false);
  }
}
/* ========== スプシで動く：「リスト印刷」シート（編集トリガー onDaySheetEdit から呼ぶ） ========== */

// スプシの印刷を楽にするための機能。日別シートの内容だけから、人ごとのリストをPDFにしてドライブに保存する（アプリは使わない）
// ・お品書きリスト（買う人用・前夜に）：その人が買う担当（移行先があれば移行先）。数＝依頼の合計。右端に欲しい人（名前×数）
// ・依頼物リスト（受け取る人用・開会前に印刷）：その人が頼んだもの。頼んだ数・単価・金額・だれから受け取るか。受け取りのチェック欄
// ・どちらも数が2個以上は白文字・黒塗り。人ごとに、入るだけ詰めて改ページし、タイトルの横にページ番号（1/3）
// 使い方：日・種類・人（空＝全員）を選んで「作る」にチェック。人ごとのPDFと、全員分を1つにしたPDFができる（同じ名前の古いPDFはゴミ箱へ）
// 作り方：Googleドキュメントに表を作って PDF にし、ドキュメントはゴミ箱へ（HTML からの変換はセルの塗りつぶしが消えるので使わない）
// 保存先：ドライブの「C109_リスト」フォルダ（スクリプトプロパティ LIST_FOLDER_ID。初回に自動で作る）。共有の設定は変えない
const PRINT_SHEET = 'リスト印刷';
const PRINT_CELLS = { day: 'B4', kind: 'B5', who: 'B6', run: 'B7', result: 'B8' };
const PRINT_KINDS = ['お品書きリスト（買う人用）', '依頼物リスト（受け取る人用）'];
const PRINT_ALL = '全員';
const PRINT_FOLDER_NAME = 'C109_リスト';

function printListSheet_(ss) {
  let sh = ss.getSheetByName(PRINT_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PRINT_SHEET, ss.getSheets().length);
    sh.getRange('A1').setValue('🖨️ リストをPDFにする').setFontSize(14).setFontWeight('bold');
    sh.getRange('A2:F2').merge().setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(2, 64);
    sh.getRange('A4:A8').setValues([['日'], ['種類'], ['人（空＝全員）'], ['作る'], ['結果']]).setFontWeight('bold');
    sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 420);
    sh.getRange(PRINT_CELLS.result).setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(8, 140);
  }
  sh.getRange('A2').setValue('日・種類・人を選んで「作る」にチェック。日別シートの内容から、人ごとのPDFと全員分をまとめたPDFをドライブの「' + PRINT_FOLDER_NAME + '」フォルダに作ります（同じ名前の古いPDFは置きかえ）。\n'
      + 'お品書きリスト＝前夜に買う人へ（右端に欲しい人）。依頼物リスト＝開会前に、受け取る人へ（頼んだ数・単価・金額・受け取り元）');
  const dv = list => SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
  const days = daySheets_(ss);
  if (days.length) sh.getRange(PRINT_CELLS.day).setDataValidation(dv(days));
  sh.getRange(PRINT_CELLS.kind).setDataValidation(dv(PRINT_KINDS));
  if (!str_(sh.getRange(PRINT_CELLS.kind).getValue())) sh.getRange(PRINT_CELLS.kind).setValue(PRINT_KINDS[0]);
  const names = members_();
  if (names.length) sh.getRange(PRINT_CELLS.who).setDataValidation(dv([PRINT_ALL].concat(names)));
  const r = sh.getRange(PRINT_CELLS.run); if (typeof r.getValue() !== 'boolean') r.insertCheckboxes();
  return sh;
}

function onPrintSheetEdit_(e) {
  const sh = e.range.getSheet();
  if (e.range.getA1Notation() !== PRINT_CELLS.run || String(e.value).toUpperCase() !== 'TRUE') return;
  const out = sh.getRange(PRINT_CELLS.result);
  try {
    out.setValue('作成中…（人数が多いと1分ほどかかります）');
    SpreadsheetApp.flush();
    const day = str_(sh.getRange(PRINT_CELLS.day).getValue());
    const kind = str_(sh.getRange(PRINT_CELLS.kind).getValue()) || PRINT_KINDS[0];
    const who = str_(sh.getRange(PRINT_CELLS.who).getValue());
    const res = makePrintLists_(sh.getParent(), day, kind === PRINT_KINDS[1] ? 'req' : 'buy', who && who !== PRINT_ALL ? who : '');
    out.setValue(`✅ ${hmNow_()} ${res.files.length}人分を作りました（${day}・${kind}）\nフォルダ：${res.folderUrl}\n`
      + (res.all ? `全員分：${res.all}\n` : '') + (res.skipped.length ? `該当なしで作らなかった人：${res.skipped.join('、')}` : ''));
  } catch (err) {
    out.setValue('⚠️ 作れませんでした：' + err.message);
  } finally {
    sh.getRange(PRINT_CELLS.run).setValue(false);
  }
}
function hmNow_() { return Utilities.formatDate(new Date(), TZ, 'M/d HH:mm'); }

// 日別シートを読んで、人ごとのリスト（行の配列）を作る
function printListData_(ss, day, mode) {
  const sh = ss.getSheetByName(day);
  if (!sh || !DAY_SHEET_PATTERN.test(day)) throw new Error('日を選んでください');
  const F = fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  const values = dayValues_(sh, F);
  const at = (v, k) => (F[k] == null ? '' : v[F[k]]);
  const bgs = F.place != null && values.length > 1 ? sh.getRange(2, F.place + 1, values.length - 1, 1).getBackgrounds() : [];
  const names = members_();
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const v = values[r];
    if (!str_(at(v, 'circle')) && !str_(at(v, 'item'))) continue;
    const req = {};
    names.forEach(m => { if (F.m[m] != null) { const n = Number(v[F.m[m]]) || 0; if (n) req[m] = n; } });
    const place = str_(at(v, 'place'));
    rows.push({
      row: r + 1, place, circle: str_(at(v, 'circle')), item: str_(at(v, 'item')),
      price: num_(at(v, 'price')), actualPrice: num_(at(v, 'actualPrice')), qty: num_(at(v, 'qty')),
      buyer: str_(at(v, 'buyer')), transfer: str_(at(v, 'transfer')), priority: str_(at(v, 'priority')),
      order: orderRank_(at(v, 'order')), note: str_(at(v, 'note')), hall: str_(at(v, 'hall')) || hallFromPlace_(place),
      type: str_(at(v, 'type')) || (isYellow_(bgs[r - 1] && bgs[r - 1][0]) ? 'シャッター' : ''),
      status: str_(at(v, 'status')), alloc: parseAlloc_(at(v, 'alloc')), req,
      key: itemKey_(place, str_(at(v, 'circle')), str_(at(v, 'item'))), id: str_(at(v, 'iid')),
    });
  }
  const byPerson = {};
  if (mode === 'buy') {
    rows.forEach(it => {
      const who = it.transfer || it.buyer;
      if (!who) return;
      (byPerson[who] = byPerson[who] || []).push(it);
    });
    // 並び順：アプリで保存した「自分」の順があればそれ。なければ シャッター → 順番 → 行
    Object.keys(byPerson).forEach(m => {
      const saved = getOrder_(ss, m, day), pos = {};
      saved.forEach((k, i) => { pos[k] = i; });
      const p = it => (pos[it.id] != null ? pos[it.id] : pos[it.key] != null ? pos[it.key] : 1e6);
      byPerson[m].sort((a, b) => (p(a) - p(b)) || ((a.type === 'シャッター' ? 0 : 1) - (b.type === 'シャッター' ? 0 : 1))
        || ((a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order)) || (a.row - b.row));
    });
  } else {
    rows.forEach(it => Object.keys(it.req).forEach(m => { (byPerson[m] = byPerson[m] || []).push(it); }));
    Object.keys(byPerson).forEach(m => byPerson[m].sort((a, b) => String(a.transfer || a.buyer).localeCompare(String(b.transfer || b.buyer), 'ja') || (a.row - b.row)));
  }
  return byPerson;
}

function printYen_(n) { return n == null ? '' : '¥' + Number(n).toLocaleString('ja-JP'); }
function printReqNames_(req) { return Object.keys(req).map(k => `${k}×${req[k]}`).join('、'); }

// 1ページに入れる行は、文字の長さから行の高さを見積もって、入るだけ詰める（ページ番号「1/3」を自分で数えるため）
// 高さの単位は pt。A4横 595pt − 上下の余白 48pt。見積もりがずれても はみ出さないよう、少し余らせる
const PRINT_PAGE_H = 547, PRINT_SAFE = 0.95;
function printTextW_(s, size) {   // 文字の幅のおおよそ（全角＝文字の大きさ、半角＝その0.55倍）
  let w = 0; for (const ch of String(s)) w += ch.charCodeAt(0) < 0x2000 ? size * 0.55 : size;
  return w;
}
function printRowH_(cells, cols, header) {
  let lines = 1;
  cells.forEach((v, i) => {
    const size = header ? 9 : (cols[i][4] === 'small' ? 9 : 10), inner = cols[i][1] - 6;
    lines = Math.max(lines, Math.ceil(printTextW_(v == null ? '' : v, size) / inner) || 1);
  });
  return lines * (header ? 11 : 12.5) + 5;
}
// 列：名前・幅(pt)・寄せ（c＝中央、r＝右）・数の列（2個以上を黒塗り白文字）・小さい文字
// A4横（842pt）から左右の余白を引いた 786pt に収める
const PRINT_COLS = {
  buy: [['済', 20, 'c'], ['配置', 52], ['サークル名', 112], ['頒布物', 166], ['価格', 46, 'r'], ['数', 26, 'c', 'qty'], ['金額', 50, 'r'],
    ['優先度', 70], ['備考', 80, '', '', 'small'], ['実際の価格・メモ', 68], ['欲しい人', 90, '', '', 'small']],
  req: [['受取', 24, 'c'], ['配置', 56], ['サークル名', 156], ['頒布物', 312], ['頼んだ数', 48, 'c', 'qty'], ['単価', 52, 'r'], ['金額', 56, 'r'], ['受け取り元', 74]],
};

// 人ごとのページ（ページ番号付き）。{ title, pn, sub, mode, rows, foot } の配列
function printPersonPages_(day, mode, m, list) {
  const dayLabel = day.replace('_', ' ');
  let rows, sum = 0, title, sub, foot = '';
  if (mode === 'buy') {
    rows = list.map(it => {
      const n = Object.keys(it.req).reduce((a, k) => a + it.req[k], 0);
      const amt = it.price != null && n ? it.price * n : null;
      if (amt != null) sum += amt;
      return ['□', it.place, it.circle, it.item, printYen_(it.price), n || '', printYen_(amt),
        [it.priority, it.type].filter(Boolean).join(' '), it.note, '', printReqNames_(it.req)];
    });
    title = `お品書きリスト　${m}`;
    sub = `${dayLabel}　${list.length}件　必要金額の目安 ${printYen_(sum)}（価格×数。価格が空の行は入っていません）`;
  } else {
    rows = list.map(it => {
      const want = it.req[m] || 0;
      const unit = it.actualPrice != null ? it.actualPrice : it.price;
      const amt = unit != null ? unit * want : null;
      if (amt != null) sum += amt;
      return ['□', it.place, it.circle, it.item, want || '', printYen_(unit), printYen_(amt), it.transfer || it.buyer];
    });
    title = `依頼物リスト　${m}`;
    sub = `${dayLabel}　${list.length}件　合計 ${printYen_(sum)}（単価×頼んだ数。価格が空の行は入っていません）`;
    foot = '単価は実際の価格（なければ予定の価格）。完売などで買えなかった分は、受け取るときに合計から引いてください';
  }
  const cols = PRINT_COLS[mode];
  const top = 20 + 14 + printRowH_(cols.map(c => c[0]), cols, true);   // タイトル・説明・見出しの行
  const footH = foot ? 14 : 0, limit = PRINT_PAGE_H * PRINT_SAFE;
  const hs = rows.map(r => printRowH_(r, cols, false));
  const chunks = [];
  let cur = [], h = top;
  rows.forEach((r, i) => {
    if (cur.length && h + hs[i] > limit) { chunks.push(cur); cur = []; h = top; }
    cur.push(r); h += hs[i];
  });
  // 最後のページに説明文が入らなければ、最後の行を次のページへ
  if (footH && cur.length > 1 && h + footH > limit) { const last = cur.pop(); chunks.push(cur); cur = [last]; }
  chunks.push(cur);
  return chunks.map((r, i) => ({ mode, title, pn: `${i + 1}/${chunks.length}`, sub: i === 0 ? sub : `${dayLabel}　（つづき）`,
    rows: r, foot: i === chunks.length - 1 ? foot : '' }));
}

// Googleドキュメントで表を作って PDF にする（HTML からの変換はセルの塗りつぶしが消えるため）
function printBuildPdf_(name, pages) {
  const doc = DocumentApp.create(name.replace(/\.pdf$/, ''));
  try {
    const body = doc.getBody();
    body.setPageWidth(842).setPageHeight(595).setMarginTop(24).setMarginBottom(24).setMarginLeft(28).setMarginRight(28);
    const H = DocumentApp.HorizontalAlignment, V = DocumentApp.VerticalAlignment;
    const para = (p, size, bold) => { p.setSpacingBefore(0).setSpacingAfter(2).setLineSpacing(1); p.editAsText().setFontSize(size).setBold(!!bold); return p; };
    pages.forEach((pg, pi) => {
      const cols = PRINT_COLS[pg.mode];
      if (pi) body.appendPageBreak();
      const t = pi ? body.appendParagraph('') : body.getParagraphs()[0];
      t.setText(`${pg.title}　　（${pg.pn}）`);
      para(t, 14, true);
      t.editAsText().setFontSize(t.getText().length - pg.pn.length - 2, t.getText().length - 1, 12);
      para(body.appendParagraph(pg.sub), 8.5);
      const data = [cols.map(c => c[0])].concat(pg.rows.map(r => r.map(v => String(v == null ? '' : v))));
      const tb = body.appendTable(data);
      tb.setBorderColor('#555555').setBorderWidth(0.75);
      tb.editAsText().setFontSize(10).setBold(false).setForegroundColor('#000000');
      cols.forEach((c, ci) => tb.setColumnWidth(ci, c[1]));
      for (let ri = 0; ri < data.length; ri++) {
        const row = tb.getRow(ri);
        for (let ci = 0; ci < cols.length; ci++) {
          const cell = row.getCell(ci), c = cols[ci];
          cell.setPaddingTop(2).setPaddingBottom(2).setPaddingLeft(3).setPaddingRight(3);
          const p = cell.getChild(0).asParagraph();
          p.setSpacingBefore(0).setSpacingAfter(0).setLineSpacing(1);
          if (ri === 0) {
            cell.setBackgroundColor('#e8e8e8').setVerticalAlignment(V.CENTER);
            cell.editAsText().setFontSize(9).setBold(true);
            p.setAlignment(H.CENTER);
            continue;
          }
          if (c[2] === 'c') p.setAlignment(H.CENTER); else if (c[2] === 'r') p.setAlignment(H.RIGHT);
          if (c[4] === 'small') cell.editAsText().setFontSize(9);
          if (c[3] === 'qty' && data[ri][ci] !== '') {
            cell.editAsText().setBold(true);
            if (Number(data[ri][ci]) >= 2) { cell.setBackgroundColor('#000000'); cell.editAsText().setForegroundColor('#ffffff'); }
          }
        }
      }
      if (pg.foot) para(body.appendParagraph(pg.foot), 8.5);
    });
    doc.saveAndClose();
    return DriveApp.getFileById(doc.getId()).getAs('application/pdf').setName(name);
  } finally {
    try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) {}
  }
}

function printFolder_() {
  const id = PROP.getProperty('LIST_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder(PRINT_FOLDER_NAME);
  PROP.setProperty('LIST_FOLDER_ID', f.getId());
  return f;
}
function printSave_(folder, name, pages) {
  const pdf = printBuildPdf_(name, pages);
  const it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);
  return folder.createFile(pdf);
}

// 本体。mode：buy＝お品書きリスト／req＝依頼物リスト。only：1人だけ作るとき
function makePrintLists_(ss, day, mode, only) {
  const byPerson = printListData_(ss, day, mode);
  const order = members_().concat(Object.keys(byPerson).filter(m => members_().indexOf(m) < 0));
  const targets = only ? [only] : order;
  const label = mode === 'buy' ? 'お品書きリスト' : '依頼物リスト';
  const dayShort = (day.match(DAY_SHEET_PATTERN) || [])[1] + '日目';
  const folder = printFolder_();
  const files = [], skipped = [], sections = [];
  targets.forEach(m => {
    const list = byPerson[m] || [];
    if (!list.length) { skipped.push(m); return; }
    const pages = printPersonPages_(day, mode, m, list);
    sections.push.apply(sections, pages);
    files.push(printSave_(folder, `${dayShort}_${label}_${m}.pdf`, pages).getUrl());
  });
  let all = '';
  if (!only && files.length > 1) all = printSave_(folder, `${dayShort}_${label}_全員.pdf`, sections).getUrl();
  return { files, skipped, all, folderUrl: folder.getUrl() };
}

// 手で実行して試す用（1日目・お品書きリスト・全員）
function testPrintLists() {
  const ss = ss_();
  const res = makePrintLists_(ss, daySheets_(ss)[0], 'buy', '');
  Logger.log(JSON.stringify(res, null, 2));
}
/* ========== 手で実行：シートの準備（upgradeSheet）・テスト用スプシの作成 ========== */

// 日別シートの右端に結果用の列を足し、メンバー・当日ログ・並び順シートを用意する
function upgradeSheet() {
  const ss = ss_();
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    let lastCol = sh.getLastColumn();
    const header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(firstLine_);
    // 旧名「振替先」は「移行先」に改名
    const oldIdx = header.indexOf('振替先');
    if (oldIdx >= 0 && header.indexOf('移行先') < 0) { sh.getRange(1, oldIdx + 1).setValue('移行先'); header[oldIdx] = '移行先'; }
    const missing = RESULT_COLS.filter(c => header.indexOf(c) < 0);
    if (!missing.length) return;
    if (sh.getMaxColumns() < lastCol + missing.length) sh.insertColumnsAfter(sh.getMaxColumns(), lastCol + missing.length - sh.getMaxColumns());
    sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]).setBackground('#e8f0fe').setFontWeight('bold');
  });
  setupAddRowBoxes_(ss); // 「集計」の行に「行を追加」のチェックボックス＋編集トリガー
  csvImportSheet_(ss); // スプシだけでCSVを取り込むシート（表示のまま）
  printListSheet_(ss); // お品書きリスト・依頼物リストをPDFにするシート（表示のまま）
  daySheets_(ss).forEach(name => ensureDayRules_(ss.getSheetByName(name))); // 「未入力」の配置を赤・優先度の上限（条件付き書式）
  morningSheet_(ss);
  walletSheet_(ss);
  bankTxSheet_(ss);
  reportSheet_(ss);
  // 頒布物の固定IDを採番（空欄のみ）
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const F = fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
    ensureIds_(sh, F, dayValues_(sh, F));
  });

  // メンバー表：なければ作る。あるときは見出しを書き換えない（幹部が列を足したり並べ替えたりしているため）
  let ms = memberSheet_(ss);
  if (!ms) {
    ms = ss.insertSheet(MEMBER_SHEET); // 幹部が直接さわる表なので隠さない
    ms.getRange(1, 1, 1, MEMBER_HEADER.length).setValues([MEMBER_HEADER]).setFontWeight('bold');
    ms.getRange(2, 1, DEFAULT_MEMBERS.length, 1).setValues(DEFAULT_MEMBERS.map(m => [m]));
  }
  const mcol = memberCols_(ms.getRange(1, 1, 1, Math.max(1, ms.getLastColumn())).getValues()[0]);
  if (mcol.id != null) { ms.getRange(2, mcol.id + 1, 100, 1).setNumberFormat('@'); ms.setColumnWidth(mcol.id + 1, 260); }

  let log = ss.getSheetByName(LOG_SHEET);
  if (!log) { log = newSheet_(ss, LOG_SHEET); log.setFrozenRows(1); }
  log.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold');

  if (!ss.getSheetByName(ORDER_SHEET)) {
    const os = newSheet_(ss, ORDER_SHEET);
    os.getRange(1, 1, 1, 4).setValues([['名前', '日', '並び順(JSON)', '更新時刻']]);
  }
  if (!ss.getSheetByName(GUIDE_SHEET)) {
    const gs = newSheet_(ss, GUIDE_SHEET);
    gs.getRange(1, 1, 1, 5).setValues([['順番', 'アイコン', 'タイトル', '対象（全員/メンバー/幹部）', '本文（Markdown）']]).setFontWeight('bold');
    gs.getRange(2, 1, DEFAULT_GUIDES.length, 5).setValues(DEFAULT_GUIDES);
    gs.setColumnWidth(3, 240); gs.setColumnWidth(5, 600);
    gs.getRange(2, 5, DEFAULT_GUIDES.length, 1).setWrap(true).setVerticalAlignment('top');
    gs.setFrozenRows(1);
  }
  shutterSheet_(ss);
  if (!ss.getSheetByName(POST_SHEET)) {
    newSheet_(ss, POST_SHEET).getRange(1, 1, 1, 4).setValues([['日時', '名前', '種類', '内容']]).setFontWeight('bold');
  }
  hideAppSheets_(ss);
  hideResultColumns_(ss);
  CacheService.getScriptCache().remove('members');
  resetLatest();
  checkTimezone();
}

function setupPrototype() {
  const ss = SpreadsheetApp.create('C109_買い物管理_試作');
  PROP.setProperty('SPREADSHEET_ID', ss.getId());
  ss.getActiveSheet().setName(MEMBER_SHEET);
  ss.getSheetByName(MEMBER_SHEET).getRange(1, 1, 1, MEMBER_HEADER.length).setValues([MEMBER_HEADER]).setFontWeight('bold');
  ss.getSheetByName(MEMBER_SHEET).getRange(2, 1, DEFAULT_MEMBERS.length, 1).setValues(DEFAULT_MEMBERS.map(m => [m]));

  const header = ['配置\n小文字注意\n\n※黄色塗りつぶしは\nシャッターサークル', 'サークル名', '頒布物', '価格']
    .concat(DEFAULT_MEMBERS)
    .concat(['合計\n数量', '必要金額', '当日買う人\n(直前で決めます）', '混雑記録（C108）', '委託', '優先度', '順番',
      '備考　→ここまで印刷範囲', 'ホール', '種類']);
  const halls = ['東123', '東123', '東123', '東7', '西', '南'];
  const types = ['シャッター', '壁', '島', '島', '壁', '島'];
  const blocks = ['A', 'B', 'C', 'あ', 'さ', 'ア'];
  const buyers = ['やま', '銀閣', 'がが', 'じろ', 'あくあ', 'きつね', 'トム', '津野'];
  const items = ['新刊セット', '新刊', 'アクリルスタンド', 'タペストリー', '既刊セット', 'ポストカード'];

  ['1日目_29日(火)', '2日目_30日(水)'].forEach((name, d) => {
    const sh = ss.insertSheet(name); // 日別シート（試作のダミー）は表示のまま
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setWrap(true);
    const rows = [];
    for (let i = 0; i < 24; i++) {
      const k = (i * 7 + d * 3) % 6;
      const row = new Array(header.length).fill('');
      row[0] = `${blocks[k]}-${String((i * 5) % 60 + 1).padStart(2, '0')}${i % 2 ? 'b' : 'a'}`;
      row[1] = `ダミーサークル${d + 1}-${i + 1}`;
      row[2] = items[(i + d) % items.length];
      row[3] = i % 5 === 3 ? '' : [500, 1000, 1500, 2000, 3000][(i + d) % 5];
      DEFAULT_MEMBERS.forEach((m, j) => { row[4 + j] = (i + j * 3 + d) % 5 === 0 ? 1 + ((i + j) % 2) : ''; });
      const r = i + 2;
      row[15] = `=SUM(E${r}:O${r})`;
      row[16] = `=D${r}*P${r}`;
      row[17] = buyers[(i + d) % buyers.length];
      row[20] = ['高', '中', '低'][i % 3];
      row[21] = Math.floor(i / buyers.length) + 1;
      row[23] = halls[k];
      row[24] = types[k];
      rows.push(row);
    }
    sh.getRange(2, 1, rows.length, header.length).setValues(rows);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(2);
  });
  upgradeSheet();
  Logger.log('テスト用スプシを作成しました: ' + ss.getUrl());
}
/* ========== 手で実行：道具（タイムゾーン・表示/非表示・メンバー追加・索引のリセット・掃除・振り返り・行の書式直し） ========== */

// 索引をすべて消す（当日ログを手で直したとき・スプシを切り替えたとき。次の同期で作り直される）
function resetLatest() {
  Object.keys(PROP.getProperties()).filter(k => k.indexOf('LATEST|') === 0).forEach(k => PROP.deleteProperty(k));
  Logger.log('「最後に買ったサークル」の索引を消しました（次の同期でログから作り直します）');
}

function cleanGenericOshi() { Logger.log(JSON.stringify(cleanGenericOshi_(null))); }

function buildReview() {
  const ss = ss_();
  const rows = ss.getSheetByName(LOG_SHEET).getDataRange().getValues().slice(1)
    .filter(r => ['done', 'partial', 'soldout', 'skip'].indexOf(r[3]) >= 0);
  let sh = ss.getSheetByName('振り返り');
  if (!sh) sh = newSheet_(ss, '振り返り');
  sh.clear();
  const out = [['完了時刻', '日', '実行者', 'ホール', '対象', '結果', '前の完了からの分', '並び時間(分)']]
    .concat(rows.map(r => [r[0], r[1], r[5], r[10], r[4], r[6], r[7], r[8]]));
  sh.getRange(1, 1, out.length, out[0].length).setValues(out);
  sh.setFrozenRows(1);
}

// エディタから実行：今のタイムゾーンと、同じ時刻がそれぞれでどう見えるかをログに出す
function checkTimezone() {
  const ss = ss_();
  CacheService.getScriptCache().remove('tz');
  const st = tzStatus_(ss), now = new Date();
  const f = tz => Utilities.formatDate(now, tz, 'yyyy/MM/dd HH:mm');
  Logger.log(`スプシ：${st.sheet}（${f(st.sheet)}）／GAS：${st.script}（${f(st.script)}）／日本時間：${f(TZ)}`);
  Logger.log(tzWarn_(ss) || 'OK：どちらも日本時間です');
}

// エディタから実行：スプシのタイムゾーンを日本時間にする。
// ※ すでに入っている日時は「見た目の時刻」のまま意味が変わる（例：UTCで 01:00 と記録されていたものは、日本時間の 01:00 になる）。
//    本番前（ログが空のうち）に実行すること
function fixSheetTimezone() {
  const ss = ss_();
  ss.setSpreadsheetTimeZone(TZ);
  CacheService.getScriptCache().remove('tz');
  checkTimezone();
}

// 幹部用（エディタから手動で実行）：隠したシート・列をいったん表示する／もう一度隠す
function showAppSheets() { const ss = ss_(); APP_SHEETS.forEach(n => { const sh = ss.getSheetByName(n); if (sh) sh.showSheet(); }); }

function hideAppSheets() { hideAppSheets_(ss_()); }

function showResultColumns() {
  const ss = ss_();
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(firstLine_);
    RESULT_COLS.forEach(c => { const i = header.indexOf(c); if (i >= 0) sh.showColumns(i + 1); });
  });
}

function hideResultColumns() { hideResultColumns_(ss_()); }

// 例: addMemberRun() の中の名前を書き換えて実行する
function addMemberRun() {
  addMember('新メンバー名', ''); // 第2引数はチーム名（なければ空）
}

// メンバーシートに行を足し、各日別シートの「合計」列の左に希望数の列を足す
function addMember(name, team) {
  name = String(name || '').trim();
  if (!name) throw new Error('名前を指定してください');
  const ss = ss_();
  const ms = memberSheet_(ss);
  const all = ms.getDataRange().getDisplayValues();
  const col = memberCols_(all[0] || []);
  const names = all.slice(1).map(r => String(r[col.name]).trim());
  if (names.indexOf(name) < 0) {
    const row = new Array(Math.max(1, ms.getLastColumn())).fill('');
    row[col.name] = name;
    if (col.team != null && team) row[col.team] = team; // 日ごとのチームは幹部がシートで決める
    ms.appendRow(row);
    if (col.id != null) ms.getRange(ms.getLastRow(), col.id + 1).setNumberFormat('@');
  }
  daySheets_(ss).forEach(sn => {
    const sh = ss.getSheetByName(sn);
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(firstLine_);
    if (header.indexOf(name) >= 0) return;
    const totalIdx = header.indexOf('合計');
    if (totalIdx < 0) throw new Error(sn + ' に「合計」列が見つかりません');
    const col = totalIdx + 1;                 // 「合計」の列番号（1始まり）
    const oldLast = colLetter_(col - 1);      // 今の最後のメンバー列
    sh.insertColumnBefore(col);
    sh.getRange(1, col).setValue(name);
    const newLast = colLetter_(col);
    // 「合計」「必要金額」の数式が最後のメンバー列で終わっていたら、新しい列まで広げる
    const lastRow = sh.getLastRow();
    if (lastRow >= 2) {
      const rng = sh.getRange(2, col + 1, lastRow - 1, 2);
      const fs = rng.getFormulas();
      const re = new RegExp(':(\\$?)' + oldLast + '(\\$?\\d+)', 'g');
      let changed = false;
      const out = fs.map(r => r.map(f => {
        if (!f) return f;
        const g = f.replace(re, ':$1' + newLast + '$2');
        if (g !== f) changed = true;
        return g;
      }));
      if (changed) {
        // 数式のないセルは値を残す
        const vals = rng.getValues();
        rng.setValues(out.map((r, i) => r.map((f, j) => f || vals[i][j])));
      }
    }
  });
  CacheService.getScriptCache().remove('members');
  Logger.log(name + ' を追加しました。メンバーシートにDiscord IDを入れてください（精算シートは別途対応）');
}

// 手で実行：日別シートの「行を10追加」の上にある空き行に、最後のデータ行の書式・プルダウンをコピーし、
// 集計の欄の数式の範囲ものばす（書式コピーが入る前の版で足した行を直すとき用。何度実行しても安全）
function fixBlankRows() {
  const ss = ss_();
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const all = sh.getDataRange().getValues();
    const end = sumRowIdx_(all);
    if (end < 0) return;
    const F = fields_(all[0]);
    const has = r => [F.place, F.circle, F.item].some(c => c != null && str_(all[r][c]));
    let lastData = 0;
    for (let r = 1; r < end; r++) if (has(r)) lastData = r;
    const n = end - lastData - 1;
    if (lastData < 1 || n < 1) return;
    copyRowFormat_(sh, F, lastData + 1, lastData + 2, n);
    extendSumRanges_(sh, lastData + 1, end + 1, end + 1);
    Logger.log(`${name}：${lastData + 2}〜${end}行目（${n}行）を直しました`);
  });
}

// Discord通知のテスト：スクリプトプロパティ DISCORD_WEBHOOK_URL に送って、結果を実行ログに出す
// 「実行」→ チャンネルに「通知のテスト」が届けばOK
function testDiscord() {
  const url = PROP.getProperty('DISCORD_WEBHOOK_URL');
  if (!url) { Logger.log('❌ スクリプトプロパティ DISCORD_WEBHOOK_URL がありません'); return; }
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ content: '🔔 C109 買い物管理：通知のテストです（testDiscord）', allowed_mentions: { parse: [] } }) });
  const code = r.getResponseCode();
  Logger.log(code >= 200 && code < 300 ? '✅ 送れました（' + code + '）。Discordのチャンネルを見てください' : '❌ 送れませんでした（' + code + '）：' + r.getContentText().slice(0, 200));
}
/* ========== 案内ページの初期内容（upgradeSheet で「案内」シートが無いときだけ書き込む） ========== */

// 列: 順番 / アイコン / タイトル / 対象（全員・メンバー・幹部） / 本文（Markdown）
const DEFAULT_GUIDES = [
  [1, '🤝', 'グループへの参加を検討している人へ', '全員', `> 👀 **興味を持ってくれてありがとうございます！**
> このページは、コミケの買い出しグループに**参加しようか迷っている人**向けの紹介です。どんなグループで、参加すると何ができて、何をお願いすることになるのかをまとめました。
> 読む時間の目安：**約5分**。気になることがあれば、参加を決める前に幹部（銀閣・がが・やま）に気軽に聞いてください。

## 1. どんなグループ？

### 1-1. ひとことで言うと
**約10人で手分けして、メンバー全員の欲しいものをまとめて買う「買い出しグループ」**です。

コミケは会場が広く、人気のサークルには長い列ができるので、一人で回れる数には限りがあります。このグループでは、メンバーの欲しいものを1つのリストにまとめ、**エリアごとに担当を分けて**買いに行きます。

### 1-2. 規模の目安
| 項目 | 目安（前回C108の実績） |
| --- | --- |
| メンバー | 約10人 |
| 参加日 | 2日間（参加できる日だけでもOK） |
| リストの件数 | 1日あたり200件以上（1日目 213件・2日目 241件） |
| 回るエリア | 東・西・南ホール、企業ブース |

### 1-3. 運営体制
| 役割 | 誰 | 主にやること |
| --- | --- | --- |
| 幹部 | 銀閣・がが・やま | 担当の割り振り、リストの確定、当日のトラブル対応、精算 |
| メンバー | 参加者全員 | 欲しいものの入力、当日の担当分の購入 |

## 2. 参加するとできること

### 2-1. 一人では回りきれない数が手に入る
ほかのメンバーが別のエリアを回ってくれるので、自分では行けないサークルの頒布物も手に入ります。

### 2-2. 当日の動きが事前に決まっている
担当と回る順番は前日までに決まり、当日はスマホの買い物アプリで自分のリストを上から順に回るだけです。「次どこ行こう」と迷う時間がありません。

### 2-3. 情報が共有される
- おしながき画像や混雑の記録をメンバー同士で共有しています
- 売り切れや数の制限などの情報は、Discordにすぐ流れます。自分が頼んだものが売り切れたときは、DiscordのDMで直接お知らせが届きます

### 2-4. お金の計算はまとめて
誰が誰の分をいくら立て替えたかは、幹部がまとめて計算します。その場で細かい計算をする必要はありません。

## 3. 参加したらお願いすること

> 🙏 **グループは「お互いさま」で成り立っています。**自分の分を買ってもらうかわりに、次のことをお願いしています。参加を決める前に、無理なくできそうか確認してください。

### 3-1. 期限までに欲しいものを入力する
- 共有のスプレッドシートに、締め切りまでに欲しいものを入力してください
- 締め切り後の追加は担当の割り振りが崩れるので、できるだけ避けてください

### 3-2. 当日、担当分を責任を持って買う
- 幹部が割り振った担当エリアを回り、ほかのメンバーの分も買ってもらいます
- 自分の欲しいものがないサークルにも並ぶことがあります

### 3-3. 担当分のお金を立て替える
- 担当分はいったんあなたが支払い、会期後の精算で戻ってきます
- 自分の買い物代に加えて、担当分を立て替えられるだけのお金を持ってきてください

### 3-4. 連絡ツールを使えるようにする
- 当日はスマホで**買い物アプリ**（ブラウザで開くだけ・インストール不要）と**Discord**を使います
- 難しい操作はありませんが、事前に一度ログインしておいてください

### 3-5. 受け渡しと精算まで参加する
- 買い物が終わったら集合して、戦利品の受け渡しと精算をします
- 途中で帰る予定がある場合は、事前に幹部に伝えてください

## 4. 参加した場合の流れ
| 時期 | やること |
| --- | --- |
| 参加表明 | 幹部に参加の意思を伝える |
| 参加が決まったら | Discord・買い物アプリ・スプレッドシートの準備 |
| 準備期間 | 欲しいものをスプレッドシートに入力 |
| 締め切り後 | 幹部が担当を決めて、リストを確定 |
| 当日 | 担当分を順に買って、アプリで状態を更新 |
| 当日の買い物後 | 戦利品の受け渡しと精算 |
| 会期後 | 反省点の提出（次回の改善に使います） |

参加が決まったら「はじめて参加する人へ（参加表明後）」で、もっと詳しい手順を案内します。

## 5. 必要なもの
| 必要なもの | 用途 |
| --- | --- |
| スマホ | 当日の買い物リストの確認・更新 |
| Discord（無料） | 買い物アプリへのログイン、連絡・相談、自動通知 |
| Googleアカウント | スプレッドシートへの入力 |
| 通行証（チケット・リストバンド） | 入場。手配については事前に幹部に相談してください |
| 立て替え用のお金 | 担当分の購入 |

## 6. よくある質問

### Q. コミケに行くのが初めてでも大丈夫？
大丈夫です。当日の動き方やトラブル時の対応はこのアプリの「案内」にまとめてあり、困ったときはDiscordですぐに相談できます。

### Q. 1日だけの参加でもいい？
参加できる日だけでも大丈夫です。参加する日は事前に幹部に伝えてください。

### Q. 欲しいものが少なくても参加していい？
問題ありません。担当分を買ってもらえるだけで、グループとしてはとても助かります。

### Q. 欲しいものが多すぎて迷惑にならない？
入力の量に決まった上限はありません。ただ、人気のサークルが集中した場合は、幹部が優先度を調整することがあります。

### Q. サークル参加や売り子と掛け持ちできる？
前回も掛け持ちのメンバーがいました。買い物に使える時間が限られる場合は、担当を調整するので事前に幹部に相談してください。

### Q. お金のトラブルが心配
立て替えた金額はスプレッドシートで記録し、幹部が精算します。お金の受け渡しも幹部が記録するので、言った・言わないにはなりにくい仕組みです。

## 7. 参加したいと思ったら
> ✋ **幹部（銀閣・がが・やま）の誰かに「参加したい」と連絡してください。**
> 1. 幹部に参加の意思を伝える
> 2. Discordとスプレッドシートに招待される
> 3. 買い物アプリにDiscordでログインし、表示されたIDを幹部に伝える
> 4. 「はじめて参加する人へ（参加表明後）」を読んで、欲しいものの入力を始める
>
> 迷っている段階でも、質問だけでも歓迎です。`],

  [2, '🔰', 'はじめて参加する人へ（参加表明後）', '全員', `> 🎉 **参加表明ありがとうございます！**
> このページは、C109の買い出しチームに**はじめて参加する人**のための手引きです。準備から当日、精算までの流れと、お願いしたいことをまとめています。
> 読む時間の目安：**約10分**。まず最後まで一度ざっと読んで、当日の前にもう一度「6. 当日の動き方」を読み返してください。わからないことは、遠慮なく幹部（銀閣・がが・やま）に聞いてください。

## 0. まずはこれだけ覚えてください
> ⭐ **大事なことは3つだけです**
> 1. **準備中はスプレッドシート、当日は買い物アプリ**　入力する場所が時期で変わります
> 2. **当日はアプリの「自分」タブを、上から順に回る**　行き先と買うものは全部そこに書いてあります
> 3. **困ったら一人で抱え込まない**　Discordか幹部にすぐ相談してください

## 1. このチームのしくみ

### 1-1. 買い出しチームとは
約10人で手分けして、**メンバー全員の欲しいものをまとめて買う**チームです。
- 自分の欲しいものを、**ほかのメンバーに買ってきてもらえます**
- そのかわり、あなたも**担当エリアで誰かの分を買います**
- 誰がどこを回るかは事前に決めるので、当日は迷わず動けます
- お金は会期後にまとめて精算するので、その場で細かいやりとりはしません

### 1-2. 役割
| 役割 | 誰 | 主にやること |
| --- | --- | --- |
| 幹部 | 銀閣・がが・やま | 担当の割り振り、リストの確定、当日のトラブル対応、精算 |
| メンバー | あなたを含む全員 | 欲しいものの入力、当日の担当分の購入、状態の更新 |

### 1-3. 使うツール
| ツール | 何に使う | いつ使う |
| --- | --- | --- |
| スプレッドシート | 欲しいものリストの入力 | 準備期間 |
| 買い物アプリ | 当日の買い物リスト、おしながき画像、案内・マニュアル | 準備期間〜当日 |
| Discord | アプリへのログイン、連絡・相談、自動通知 | ずっと |

## 2. 全体のスケジュール
| 時期 | やること | 誰が | 使うもの |
| --- | --- | --- | --- |
| 参加が決まったら | 各ツールの準備 | あなた | — |
| 準備期間 | 欲しいものをリストに書く | あなた | スプレッドシート |
| 準備期間 | おしながき画像を付ける | あなた | 買い物アプリ |
| 1次締め切り | リストの入力を締め切る | 全員 | スプレッドシート |
| 担当決め | 誰がどこを回るか決める | 幹部 | — |
| 当日 | 担当分を順に買って、状態を更新 | あなた | 買い物アプリ |
| 当日の買い物後 | 戦利品の受け渡しと精算 | 全員＋幹部 | — |
| 会期後 | 反省点の提出、未精算分の精算 | 全員 | 買い物アプリ |

締め切りなどの具体的な日付は「全体伝達事項」と「会期中のスケジュール」で案内します。

## 3. 参加が決まったらすぐやること
- [ ] **Discordに参加する**　連絡と自動通知はすべてここに流れます。通知をオンにしておいてください
- [ ] **買い物アプリにログインする**　共有されたURLを開いて「Discordでログイン」。表示されたIDを幹部に伝えると使えるようになります。ホーム画面に追加しておくと便利です
- [ ] **スプレッドシートを開けるか確認する**　共有されたリンクから開いて、自分の名前の列があるか見てください
- [ ] **参加する日程と通行証（チケット）の有無を幹部に伝える**

## 4. 欲しいものリストの書き方

### 4-1. 必ず埋める項目
| 項目 | 書き方 | 例 |
| --- | --- | --- |
| 配置 | Webカタログの表記に合わせる | 東Ａ01a |
| サークル名 | 正式な名前 | — |
| 頒布物 | **一字一句、正式な名前**で | 新刊「〇〇〇〇」 |
| 自分の名前の列 | 欲しい数を**半角数字だけ**で | 1 |
| 価格 | わかった時点で入力 | 500 |

### 4-2. 配置の書き方の注意
- ホールの方角（東・西・南）のあとのアルファベットは**全角**、番地は**半角**です
- 番地が1桁のときは頭に0を付けます（例：01）
- **末尾の a / b を書き忘れない**でください。机の左右が違うと、まったく別のサークルになります

### 4-3. 1つのサークルで複数買うとき
- **同じ人が複数買う**：1行にまとめて、頒布物に全部書き、価格は合計金額にします
- **人によって買うものが違う**：頒布物ごとに行を分けます

### 4-4. やってはいけないこと
> 🚫 **並び替え・フィルタを使わない**　全員の画面が変わってしまいます。自分だけ絞り込みたいときは「フィルタ表示」を使ってください
> 🚫 **数量の欄に数字以外を書かない**　精算の計算がエラーになります

### 4-5. おしながき画像を付ける（できれば）
- 買い物アプリの「全体」タブでそのサークルをタップし、「＋お品書きを追加」から画像を選びます
- スプレッドシートに書いた行は、すぐアプリに表示されます
- 当日、買う人がその場で中身を確認できるので、とても助かります

## 5. 前日までの準備

### 5-1. 持ち物チェックリスト
- [ ] 通行証（チケット・リストバンド）
- [ ] お金（千円札と小銭を多めに）
- [ ] 戦利品を入れる袋・封筒（本が折れないもの）
- [ ] CDやグッズ用の緩衝材
- [ ] スマホとモバイルバッテリー
- [ ] 飲み物・タオル
- [ ] 季節に合った防寒・暑さ対策

### 5-2. お金について
- 担当分は**あなたが立て替えて**買います。自分の分だけでなく、担当分の金額も見込んで持ってきてください
- 持っていく金額の目安は、担当が決まったあとに幹部から案内します

### 5-3. スマホの準備
- **前日の夜に一度アプリを開いて、自分の担当が並んでいるか確認してください**（ログインは30日間有効。前日に開いておけば会期中に切れることはありません）
- 「お品書きを端末に保存」を押しておくと、会場で電波が弱くても画像が見られます
- 回る順番を変えたいときは「行く順に並び替え」で自由に並べ替えられます

## 6. 当日の動き方
> 📱 当日は**買い物アプリの「自分」タブ**だけ見れば大丈夫です。電波が切れても操作でき、つながったときに自動で送信されます（右上に「未送信 n件」と出ます）。

### 6-1. 当日の大まかな流れ
集合時間や場所は「会期中のスケジュール」で案内します。
| 時間の目安 | やること |
| --- | --- |
| 朝 | 集合、通行証の受け渡し、入場 |
| 開場 | 担当リストの上から順に買い物スタート |
| 買い物中 | 買えたら状態を更新、困ったらDiscordで相談 |
| 担当分が終わったら | Discordで報告、手伝いか集合場所へ |
| 午後 | 戦利品の受け渡しと精算 |

### 6-2. 買い物の手順
1. **「自分」タブを開く**　一番上にあるのが次に行くサークルです
2. **行をタップして詳細を見る**　頒布物、みんなの欲しい数、おしながきを確認します
3. **列に並んだら「並び始め」を押す**（押し忘れても大丈夫。待ち時間の記録に使います）
4. **配置の a / b を確かめて買う**　おしながきと机の上を見比べると安心です
5. **値段を確認する**　「価格未定」の行は、実際の値段を必ず入力してください
6. **結果のボタンを押す**　その行は下に移り、次のサークルが一番上に来ます

### 6-3. ボタンの選び方
| ボタン | こんなとき | 通知 |
| --- | --- | --- |
| 購入完了 | 予定どおり買えた | なし |
| 一部だけ買えた | 数の制限で、予定より少なくしか買えなかった | Discord＋依頼した人にDM |
| （一部だけ のとき）残りをフォロー募集 | 限数（1人○部まで）で、別の人が並べば残りも買える | Discord（「私が行く」を押した人が買い足す） |
| 完売 | 売り切れていた | Discord＋依頼した人にDM |
| 変更あり（相談） | 値段や中身が違うなど、相談したい | Discord＋依頼した人にDM |
| 後回し | 列が長いなどで後でまた来る | なし |
| 買わない | 相談の結果、買わないことになった | 依頼した人にDM |
| 分担を移行 | 混雑などで、ほかの人に任せたい | 任せた相手にメンション |

### 6-4. 担当分が早く終わったら
- Discordで「終わりました」と報告してください
- アプリの「イマココ」タブで、各メンバーが最後に買った場所・いま並んでいる列・残りの件数がわかります。残りが多い人の手伝いに行けるととても助かります
- 「自分」「全体」の上に **🙋 フォロー募集** が出ていたら、限数で買えなかった残りです。近くにいたら「私が行く」を押して買い足してください
- イマココの「ひとこと」で「🙌 手が空いています」を出しておくと、ほかの人が頼みやすくなります（「🆘 応援ほしい」はDiscordにも流れます）

### 6-5. 困ったときは
- まずはこの「案内」の「トラブル発生時のマニュアル」を見てください
- 判断に迷ったら、Discordで聞くか幹部に連絡してください
- 当日になって急に欲しいものができたときは、サークル名・頒布物・値段をメモしておいて、受け渡しのときに幹部に伝えてください

## 7. 戦利品の受け渡しと精算

### 7-1. 受け渡し
- 買い物が終わったら、決められた集合場所で戦利品を依頼した人に渡します
- 渡すときに、頒布物と数が合っているか一緒に確認してください

### 7-2. 精算のしくみ
- 誰かの分を買った金額は**立て替え**として記録され、幹部がスプレッドシートでまとめて計算します
- 計算が終わると、**誰が誰にいくら払うか**がわかります。その場で個別に計算する必要はありません
- お金の受け渡しは、必ず幹部に記録してもらってください

## 8. 終わったあと
- アプリの「案内」タブの「反省点を送る」から、良かった点・改善してほしい点を送ってください。次回の改善に使います
- 当日に精算しきれなかった分は、後日幹部から連絡します

## 9. よくある質問

### Q. アプリの使い方が不安
当日やるのは「自分タブを開く」「行をタップ」「結果のボタンを押す」「必要なら値段を入れる」の4つだけです。前日までに一度触っておくと安心です。

### Q. 圏外で押したボタンはどうなる？
スマホに保存され、電波が戻ったときに自動で送信されます。右上の「未送信」が消えれば送信完了です。

### Q. 自分の欲しいものが少なくても参加していい？
問題ありません。担当分を買ってもらえるだけでとても助かります。

### Q. 間違えて違うものを買った・多く買ってしまった
まず幹部に報告してください。ほかに欲しい人がいないか探し、見つからなければ買った人が引き取るのが基本です。

### Q. 間違えてボタンを押した
行をタップして「未に戻す」を押せば元に戻ります。

## 10. 連絡先
| 内容 | 相談先 |
| --- | --- |
| 準備・リストの入力のこと | 幹部（銀閣・がが・やま）またはDiscord |
| 当日のトラブル | Discord、急ぎなら幹部に直接 |
| お金・精算のこと | 幹部 |`],

  [3, '📢', '全体伝達事項', 'メンバー', ''],
  [4, '📅', '会期中のスケジュール', 'メンバー', ''],
  [5, '🚨', 'トラブル発生時のマニュアル', 'メンバー', ''],
  [6, '🗂️', '幹部タスクリスト', '幹部', ''],
];
