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
