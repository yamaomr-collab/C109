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
