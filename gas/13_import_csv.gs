/* ========== 買いたいサークルリスト（CSV）の取り込み：幹部用 ========== */
// 画面で CSV を読み、日ごとに { day, requester, circles:[{place, circle, hall}] } を送ってくる。
// ・すでに日別シートにあるサークル（配置か、サークル名が同じ）は行を足さない
// ・新しいサークルは、「集計」の行の上の空き行（足りなければ行を挿入）に 配置・サークル名・ホール を書く
//   （頒布物・価格・数量は空のまま）。「合計」「必要金額」などの数式は、上の行と同じ形で入れる（addDayRows_）
// ・依頼した人の列のセル（そのサークルの行すべて）を塗る。数量は入れない
// ・自分の分はだれでも取り込める。ほかの人の分は幹部だけ
// dryRun のときは、数えるだけでシートは変えない
// 返す results：送られた順に { i, result: 'added'（新規登録）| 'existing'（登録済み）| 'dup'（CSVの中で重複）| 'error', reason }

const IMPORT_COLOR = '#cfe2f3'; // 取り込みで塗るセルの色（薄い青）

// 配置の比べ方：全角→半角、空白・ハイフンをとる、先頭の 東/西/南（＋数字）をとる、最後の a/b だけ小文字に
// （ブロックの大文字・小文字は区別する：東の「A」と南の「a」は別のブロック）
function placeKey_(p) {
  return String(p || '').normalize('NFKC').replace(/[\s\-－ー―‐]/g, '').replace(/^[東西南]\d*/, '').replace(/[AB]$/, m => m.toLowerCase());
}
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
    const byPlace = {}, byName = {};
    for (let r = 1; r < values.length; r++) {
      const p = placeKey_(values[r][F.place]), c = circleKey_(values[r][F.circle]);
      if (p) (byPlace[p] = byPlace[p] || []).push(r + 1);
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
      const rows = (pk && byPlace[pk]) || byName[ck] || null;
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
      // 依頼した人のセルを塗る（数量は入れない）
      const uniq = [...new Set(paint)];
      if (uniq.length) sh.getRangeList(uniq.map(r => colLetter_(wc + 1) + r)).setBackground(IMPORT_COLOR);
    }
    return { day, requester: who, results, added: added.map(a => a.circle || a.place), existing, dupInCsv, painted: !req.dryRun };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 日別シートの行を足す（「集計」の行の上に） ---------- */
// 最後のデータ行の下の空き行を使う。空き行は「集計」の直前に1行だけ残し（集計の数式の範囲がのびるように）、
// 足りないぶんはその残した空き行の前に挿入する。数式（合計・必要金額など）は最後のデータ行と同じ形で入れる。
// 戻り値：使える行の最初の行番号（1始まり）。そこから n 行が空いている
function addDayRows_(sh, n) {
  const all = sh.getDataRange().getValues();
  const F = fields_(all[0]);
  const end = sumRowIdx_(all);            // 「集計」の行（0始まり）。なければ -1
  const limit = end < 0 ? all.length : end;
  const has = r => [F.place, F.circle, F.item].some(c => c != null && str_(all[r][c]));
  let lastData = 0;                       // 最後のデータ行（0始まり。0＝見出しだけ）
  for (let r = 1; r < limit; r++) if (has(r)) lastData = r;
  const start = lastData + 2;             // 書き始める行（1始まり）
  if (end >= 0) {
    const blanks = end - lastData - 1;    // データと「集計」のあいだの空き行
    const usable = Math.max(0, blanks - 1);
    if (n > usable) {
      const need = n - usable;
      if (blanks >= 1) sh.insertRowsBefore(end, need);   // 残した空き行（＝集計の直前の行。1始まりで end 行目）の前に
      else sh.insertRowsBefore(end + 1, need);           // 空き行がないときは「集計」の行の前に
    }
  } else {
    sh.insertRowsAfter(lastData + 1, n);
  }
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

/* ---------- スプシで行を足す：「集計」の行のチェックボックス ---------- */
// upgradeSheet が、各日別シートの「集計」の行（「集計」と書いたセルの右どなり）にチェックボックスを置き、
// 編集のトリガー（onDaySheetEdit）を入れる。チェックを入れると、集計の上に ADD_ROWS 行足してチェックを外す
const ADD_ROWS = 10;
function setupAddRowBoxes_(ss) {
  const trig = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onDaySheetEdit');
  if (!trig.some(t => t.getTriggerSourceId() === ss.getId())) ScriptApp.newTrigger('onDaySheetEdit').forSpreadsheet(ss).onEdit().create();
  trig.filter(t => t.getTriggerSourceId() !== ss.getId()).forEach(t => ScriptApp.deleteTrigger(t)); // 前のスプシの分は消す
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const all = sh.getDataRange().getValues();
    const end = sumRowIdx_(all);
    if (end < 0) return;
    const c = addBoxCol_(all[end]);
    const cell = sh.getRange(end + 1, c + 1);
    if (cell.getValue() === '' || typeof cell.getValue() === 'boolean') {
      cell.insertCheckboxes().setValue(false).setNote(`チェックを入れると、この「集計」の上に${ADD_ROWS}行追加します（数式もコピー）`);
    }
  });
}
// 「集計」と書いたセルの右どなり
function addBoxCol_(row) {
  for (let c = 0; c < Math.min(3, row.length); c++) if (SUM_MARK_.test(String(row[c]).normalize('NFKC').trim())) return c + 1;
  return 1;
}
// インストール型の編集トリガー（スプシを編集した人がだれでも動く。実行はトリガーを入れた人の権限）
function onDaySheetEdit(e) {
  try {
    if (!e || !e.range || String(e.value).toUpperCase() !== 'TRUE') return;
    const sh = e.range.getSheet();
    if (!DAY_SHEET_PATTERN.test(sh.getName())) return;
    const r = e.range.getRow(), c = e.range.getColumn();
    const row = sh.getRange(r, 1, 1, Math.min(3, sh.getLastColumn())).getValues()[0];
    if (!row.some(v => SUM_MARK_.test(String(v).normalize('NFKC').trim())) || addBoxCol_(row) + 1 !== c) return;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { addDayRows_(sh, ADD_ROWS); } finally { lock.releaseLock(); }
    // 行が増えたので、チェックボックスの行は下にずれている
    const all = sh.getDataRange().getValues();
    const end = sumRowIdx_(all);
    if (end >= 0) sh.getRange(end + 1, addBoxCol_(all[end]) + 1).setValue(false);
    try { sh.getParent().toast(`${ADD_ROWS}行追加しました`, '買い物アプリ', 3); } catch (x) {}
  } catch (err) {
    try { e.range.setValue(false); e.range.getSheet().getParent().toast('行を追加できませんでした：' + err.message, '買い物アプリ', 6); } catch (x) {}
  }
}
