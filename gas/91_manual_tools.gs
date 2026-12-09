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
