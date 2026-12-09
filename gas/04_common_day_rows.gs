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
