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
