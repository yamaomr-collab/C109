/* ========== 手で実行：シートの準備（upgradeSheet）・テスト用スプシの作成 ========== */

// 日別シートの右端に結果用の列を足し、メンバー・当日ログ・並び順シートを用意する
function upgradeSheet() {
  const ss = ss_();
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    let lastCol = sh.getLastColumn();
    const header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(firstLine_);
    // 旧名「振替先」は「移行先」に改名
    const oldIdx = header.indexOf('振替先');
    if (oldIdx >= 0 && header.indexOf('移行先') < 0) { sh.getRange(1, oldIdx + 1).setValue('移行先'); header[oldIdx] = '移行先'; }
    const missing = RESULT_COLS.filter(c => header.indexOf(c) < 0);
    if (!missing.length) return;
    if (sh.getMaxColumns() < lastCol + missing.length) sh.insertColumnsAfter(sh.getMaxColumns(), lastCol + missing.length - sh.getMaxColumns());
    sh.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]).setBackground('#e8f0fe').setFontWeight('bold');
  });
  setupAddRowBoxes_(ss); // 「集計」の行に「行を追加」のチェックボックス＋編集トリガー
  csvImportSheet_(ss); // スプシだけでCSVを取り込むシート（表示のまま）
  printListSheet_(ss); // お品書きリスト・依頼物リストをPDFにするシート（表示のまま）
  daySheets_(ss).forEach(name => ensureDayRules_(ss.getSheetByName(name))); // 「未入力」の配置を赤・優先度の上限（条件付き書式）
  morningSheet_(ss);
  walletSheet_(ss);
  bankTxSheet_(ss);
  reportSheet_(ss);
  // 頒布物の固定IDを採番（空欄のみ）
  daySheets_(ss).forEach(name => {
    const sh = ss.getSheetByName(name);
    const F = fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
    ensureIds_(sh, F, dayValues_(sh, F));
  });

  // メンバー表：なければ作る。あるときは見出しを書き換えない（幹部が列を足したり並べ替えたりしているため）
  let ms = memberSheet_(ss);
  if (!ms) {
    ms = ss.insertSheet(MEMBER_SHEET); // 幹部が直接さわる表なので隠さない
    ms.getRange(1, 1, 1, MEMBER_HEADER.length).setValues([MEMBER_HEADER]).setFontWeight('bold');
    ms.getRange(2, 1, DEFAULT_MEMBERS.length, 1).setValues(DEFAULT_MEMBERS.map(m => [m]));
  }
  const mcol = memberCols_(ms.getRange(1, 1, 1, Math.max(1, ms.getLastColumn())).getValues()[0]);
  if (mcol.id != null) { ms.getRange(2, mcol.id + 1, 100, 1).setNumberFormat('@'); ms.setColumnWidth(mcol.id + 1, 260); }

  let log = ss.getSheetByName(LOG_SHEET);
  if (!log) { log = newSheet_(ss, LOG_SHEET); log.setFrozenRows(1); }
  log.getRange(1, 1, 1, LOG_HEADER.length).setValues([LOG_HEADER]).setFontWeight('bold');

  if (!ss.getSheetByName(ORDER_SHEET)) {
    const os = newSheet_(ss, ORDER_SHEET);
    os.getRange(1, 1, 1, 4).setValues([['名前', '日', '並び順(JSON)', '更新時刻']]);
  }
  if (!ss.getSheetByName(GUIDE_SHEET)) {
    const gs = newSheet_(ss, GUIDE_SHEET);
    gs.getRange(1, 1, 1, 5).setValues([['順番', 'アイコン', 'タイトル', '対象（全員/メンバー/幹部）', '本文（Markdown）']]).setFontWeight('bold');
    gs.getRange(2, 1, DEFAULT_GUIDES.length, 5).setValues(DEFAULT_GUIDES);
    gs.setColumnWidth(3, 240); gs.setColumnWidth(5, 600);
    gs.getRange(2, 5, DEFAULT_GUIDES.length, 1).setWrap(true).setVerticalAlignment('top');
    gs.setFrozenRows(1);
  }
  shutterSheet_(ss);
  if (!ss.getSheetByName(POST_SHEET)) {
    newSheet_(ss, POST_SHEET).getRange(1, 1, 1, 4).setValues([['日時', '名前', '種類', '内容']]).setFontWeight('bold');
  }
  hideAppSheets_(ss);
  hideResultColumns_(ss);
  CacheService.getScriptCache().remove('members');
  resetLatest();
  checkTimezone();
}

function setupPrototype() {
  const ss = SpreadsheetApp.create('C109_買い物管理_試作');
  PROP.setProperty('SPREADSHEET_ID', ss.getId());
  ss.getActiveSheet().setName(MEMBER_SHEET);
  ss.getSheetByName(MEMBER_SHEET).getRange(1, 1, 1, MEMBER_HEADER.length).setValues([MEMBER_HEADER]).setFontWeight('bold');
  ss.getSheetByName(MEMBER_SHEET).getRange(2, 1, DEFAULT_MEMBERS.length, 1).setValues(DEFAULT_MEMBERS.map(m => [m]));

  const header = ['配置\n小文字注意\n\n※黄色塗りつぶしは\nシャッターサークル', 'サークル名', '頒布物', '価格']
    .concat(DEFAULT_MEMBERS)
    .concat(['合計\n数量', '必要金額', '当日買う人\n(直前で決めます）', '混雑記録（C108）', '委託', '優先度', '順番',
      '備考　→ここまで印刷範囲', 'ホール', '種類']);
  const halls = ['東123', '東123', '東123', '東7', '西', '南'];
  const types = ['シャッター', '壁', '島', '島', '壁', '島'];
  const blocks = ['A', 'B', 'C', 'あ', 'さ', 'ア'];
  const buyers = ['やま', '銀閣', 'がが', 'じろ', 'あくあ', 'きつね', 'トム', '津野'];
  const items = ['新刊セット', '新刊', 'アクリルスタンド', 'タペストリー', '既刊セット', 'ポストカード'];

  ['1日目_29日(火)', '2日目_30日(水)'].forEach((name, d) => {
    const sh = ss.insertSheet(name); // 日別シート（試作のダミー）は表示のまま
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setWrap(true);
    const rows = [];
    for (let i = 0; i < 24; i++) {
      const k = (i * 7 + d * 3) % 6;
      const row = new Array(header.length).fill('');
      row[0] = `${blocks[k]}-${String((i * 5) % 60 + 1).padStart(2, '0')}${i % 2 ? 'b' : 'a'}`;
      row[1] = `ダミーサークル${d + 1}-${i + 1}`;
      row[2] = items[(i + d) % items.length];
      row[3] = i % 5 === 3 ? '' : [500, 1000, 1500, 2000, 3000][(i + d) % 5];
      DEFAULT_MEMBERS.forEach((m, j) => { row[4 + j] = (i + j * 3 + d) % 5 === 0 ? 1 + ((i + j) % 2) : ''; });
      const r = i + 2;
      row[15] = `=SUM(E${r}:O${r})`;
      row[16] = `=D${r}*P${r}`;
      row[17] = buyers[(i + d) % buyers.length];
      row[20] = ['高', '中', '低'][i % 3];
      row[21] = Math.floor(i / buyers.length) + 1;
      row[23] = halls[k];
      row[24] = types[k];
      rows.push(row);
    }
    sh.getRange(2, 1, rows.length, header.length).setValues(rows);
    sh.setFrozenRows(1);
    sh.setFrozenColumns(2);
  });
  upgradeSheet();
  Logger.log('テスト用スプシを作成しました: ' + ss.getUrl());
}
