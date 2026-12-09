/* ========== シートの準備（何度実行しても安全） ========== */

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

/* ========== タイムゾーンの確認 ========== */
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

/* ========== アプリが作るシートは非表示に ========== */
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

/* ========== メンバー追加 ========== */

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

function colLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/* ========== テスト環境の作成 ========== */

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

