/* ========== スプシで動く：「リスト印刷」シート（編集トリガー onDaySheetEdit から呼ぶ） ========== */

// スプシの印刷を楽にするための機能。日別シートの内容だけから、人ごとのリストをPDFにしてドライブに保存する（アプリは使わない）
// ・お品書きリスト（買う人用・前夜に）：その人が買う担当（移行先があれば移行先）。依頼した人の名前は出さない。数＝依頼の合計
// ・依頼物リスト（受け取る人用・買い物後）：その人が頼んだもの。自分の数・状況・だれから受け取るか・金額。受け取りのチェック欄
// 使い方：日・種類・人（空＝全員）を選んで「作る」にチェック。人ごとのPDFと、全員分を1つにしたPDFができる（同じ名前の古いPDFはゴミ箱へ）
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
    sh.getRange('A2').setValue('日・種類・人を選んで「作る」にチェック。日別シートの内容から、人ごとのPDFと全員分をまとめたPDFをドライブの「' + PRINT_FOLDER_NAME + '」フォルダに作ります（同じ名前の古いPDFは置きかえ）。\n'
      + 'お品書きリスト＝前夜に買う人へ（依頼した人の名前は出ません）。依頼物リスト＝買い物後に受け取る人へ（状況・受け取り元・金額）');
    sh.getRange('A2:F2').merge().setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(2, 64);
    sh.getRange('A4:A8').setValues([['日'], ['種類'], ['人（空＝全員）'], ['作る'], ['結果']]).setFontWeight('bold');
    sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 420);
    sh.getRange(PRINT_CELLS.result).setWrap(true).setVerticalAlignment('top');
    sh.setRowHeight(8, 140);
  }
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

// 受け取る人の数：購入済＝頼んだ数、一部＝内訳があればその数（なければ未定）、完売・買わない＝0、未記録＝null
function printGot_(it, m) {
  const want = it.req[m] || 0;
  if (it.status === '購入済') return want;
  if (it.status === '一部') return it.alloc ? (it.alloc[m] || 0) : null;
  if (it.status === '完売' || it.status === '買わない') return 0;
  return null;
}

function printEsc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function printYen_(n) { return n == null ? '' : '¥' + Number(n).toLocaleString('ja-JP'); }

function printPersonHtml_(day, mode, m, list) {
  const dayLabel = day.replace('_', ' ');
  if (mode === 'buy') {
    let sum = 0;
    const trs = list.map((it, i) => {
      const n = Object.keys(it.req).reduce((a, k) => a + it.req[k], 0);
      const amt = it.price != null && n ? it.price * n : null;
      if (amt != null) sum += amt;
      return `<tr><td class="ck">□</td><td class="c">${i + 1}</td><td class="nw">${printEsc_(it.place)}</td><td>${printEsc_(it.circle)}</td><td>${printEsc_(it.item)}</td>`
        + `<td class="r">${printYen_(it.price)}</td><td class="c b">${n || ''}</td><td class="r">${printYen_(amt)}</td>`
        + `<td class="c">${printEsc_(it.priority)}${it.type === 'シャッター' ? '<br>シャッター' : (it.type ? '<br>' + printEsc_(it.type) : '')}</td><td class="s">${printEsc_(it.note)}</td><td class="w"></td></tr>`;
    }).join('');
    return `<h1>お品書きリスト　${printEsc_(m)}</h1><p class="sub">${printEsc_(dayLabel)}　${list.length}件　必要金額の目安 ${printYen_(sum)}（価格×数。価格が空の行は入っていません）</p>
      <table><thead><tr><th>済</th><th>順</th><th>配置</th><th>サークル名</th><th>頒布物</th><th>価格</th><th>数</th><th>金額</th><th>優先度</th><th>備考</th><th>実際の価格・メモ</th></tr></thead><tbody>${trs}</tbody></table>`;
  }
  let sum = 0, unknown = 0;
  const trs = list.map(it => {
    const want = it.req[m] || 0, got = printGot_(it, m);
    const unit = it.actualPrice != null ? it.actualPrice : it.price;
    const amt = got != null && unit != null ? unit * got : null;
    if (amt != null) sum += amt; else if (got == null) unknown++;
    const st = it.status || '未記録';
    return `<tr><td class="ck">□</td><td class="nw">${printEsc_(it.place)}</td><td>${printEsc_(it.circle)}</td><td>${printEsc_(it.item)}</td>`
      + `<td class="c">${want}</td><td class="c b">${got == null ? (it.status === '一部' ? '未定' : '') : got}</td><td class="c">${printEsc_(st)}</td>`
      + `<td>${printEsc_(it.transfer || it.buyer)}</td><td class="r">${printYen_(unit)}</td><td class="r">${printYen_(amt)}</td></tr>`;
  }).join('');
  return `<h1>依頼物リスト　${printEsc_(m)}</h1><p class="sub">${printEsc_(dayLabel)}　${list.length}件　受け取る分の合計 ${printYen_(sum)}${unknown ? `（ほかに状況が未記録・内訳未定が${unknown}件）` : ''}</p>
    <table><thead><tr><th>受取</th><th>配置</th><th>サークル名</th><th>頒布物</th><th>頼んだ数</th><th>受け取る数</th><th>状況</th><th>受け取り元</th><th>単価</th><th>金額</th></tr></thead><tbody>${trs}</tbody></table>
    <p class="sub">受け取る数：購入済＝頼んだ数、一部＝内訳の数、完売・買わない＝0。単価は実際の価格（なければ予定の価格）</p>`;
}

function printDocHtml_(sections) {
  return `<html><head><meta charset="utf-8"><style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: sans-serif; font-size: 10pt; color: #000; }
    h1 { font-size: 15pt; margin: 0 0 2mm; } .sub { font-size: 9pt; margin: 0 0 3mm; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #555; padding: 1.5mm 1.5mm; vertical-align: top; }
    th { background: #e8e8e8; font-size: 9pt; white-space: nowrap; }
    tr { page-break-inside: avoid; }
    .c { text-align: center; } .r { text-align: right; white-space: nowrap; } .nw { white-space: nowrap; } .b { font-weight: bold; }
    .ck { text-align: center; font-size: 13pt; width: 8mm; } .s { font-size: 8.5pt; } .w { width: 30mm; }
    .pb { page-break-before: always; }
  </style></head><body>${sections.map((s, i) => `<div class="${i ? 'pb' : ''}">${s}</div>`).join('')}</body></html>`;
}

function printFolder_() {
  const id = PROP.getProperty('LIST_FOLDER_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = DriveApp.createFolder(PRINT_FOLDER_NAME);
  PROP.setProperty('LIST_FOLDER_ID', f.getId());
  return f;
}
function printSave_(folder, name, html) {
  const it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);
  const pdf = Utilities.newBlob(html, 'text/html', name.replace(/\.pdf$/, '.html')).getAs('application/pdf').setName(name);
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
    const sec = printPersonHtml_(day, mode, m, list);
    sections.push(sec);
    files.push(printSave_(folder, `${dayShort}_${label}_${m}.pdf`, printDocHtml_([sec])).getUrl());
  });
  let all = '';
  if (!only && sections.length > 1) all = printSave_(folder, `${dayShort}_${label}_全員.pdf`, printDocHtml_(sections)).getUrl();
  return { files, skipped, all, folderUrl: folder.getUrl() };
}

// 手で実行して試す用（1日目・お品書きリスト・全員）
function testPrintLists() {
  const ss = ss_();
  const res = makePrintLists_(ss, daySheets_(ss)[0], 'buy', '');
  Logger.log(JSON.stringify(res, null, 2));
}
