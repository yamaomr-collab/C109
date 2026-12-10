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
