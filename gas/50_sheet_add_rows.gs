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
