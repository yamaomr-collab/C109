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
