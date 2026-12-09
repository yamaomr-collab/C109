/* ========== Webアプリ：朝の受付（カンパ・通行証）とカンパ財布 ========== */

const dayLabel_ = day => String(day || '').split('_')[0].normalize('NFKC'); // '1日目_29日(火)' → '1日目'

function morningSheet_(ss) {
  let sh = ss.getSheetByName(MORNING_SHEET);
  if (!sh) {
    sh = newSheet_(ss, MORNING_SHEET);
    sh.getRange(1, 1, 1, MORNING_HEADER.length).setValues([MORNING_HEADER]).setFontWeight('bold').setBackground('#fce5cd');
    sh.setFrozenRows(1);
    sh.getRange('F:F').setNumberFormat('HH:mm');
  }
  return sh;
}

function walletSheet_(ss) {
  let sh = ss.getSheetByName(WALLET_SHEET);
  if (!sh) {
    sh = newSheet_(ss, WALLET_SHEET);
    sh.getRange(1, 1, 1, WALLET_HEADER.length).setValues([WALLET_HEADER]).setFontWeight('bold').setBackground('#d9ead3');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('M/d HH:mm');
    sh.getRange('E:E').setNumberFormat('#,##0');
  }
  return sh;
}

// その日の受付名簿を初めて開いたときに作る。
// 「通行証関連」シートがあれば：2行目＝名前、A列「1日目」などの行の記号で参加者を決める
//   ☆＝スタッフ参加（自分で入場・カンパ0）／◆＝一般参加（カンパは目安額）／?＝未定／☓・-・空＝不参加
// なければ「メンバー」シートの全員。通行証の初期値は、メンバー表の「○日目通行証」（例：やま①）。
//カンパの目安は「本組カンパ」の「1日目参加」などの行（I列名・J列金額）
function seedMorning_(ss, sh, day) {
  const label = dayLabel_(day);
  const guide = {};
  const ks = ss.getSheetByName('本組カンパ');
  if (ks) ks.getDataRange().getValues().forEach(r => {
    const name = String(r[8] || '').normalize('NFKC');
    if (name.indexOf('日目参加') > 0) guide[name.replace('参加', '')] = Number(String(r[9]).replace(/[^0-9]/g, '')) || 0;
  });
  const std = guide[label] || 0;
  const rows = [];
  const passOf = passOfDay_(label);
  const ps = ss.getSheetByName('通行証関連');
  if (ps) {
    const v = ps.getDataRange().getValues();
    const names = v[1] || [];
    const line = v.find(r => String(r[0] || '').normalize('NFKC').trim() === label);
    if (line) names.forEach((n, c) => {
      n = str_(n); const mark = str_(line[c]);
      if (!c || !n || !mark || /^[☓×xX✕\-－ー]$/.test(mark)) return;
      if (mark === '☆') rows.push([day, n, 0, passOf[n] || 'スタッフ（各自）', '', '', '', 'スタッフ', rows.length + 1]);
      else rows.push([day, n, std, passOf[n] || '', '', '', '', mark === '?' || mark === '？' ? '参加未定' : '', rows.length + 1]);
    });
  }
  if (!rows.length) members_().forEach(m => rows.push([day, m, std, passOf[m] || '', '', '', '', '', rows.length + 1]));
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, MORNING_HEADER.length).setValues(rows);
}

// メンバー表の「○日目通行証」：{ 名前: 'やま①' }。列がなければ空
function passOfDay_(label) {
  try { const p = memberMap_().passDay || {}; return p[label] || {}; } catch (e) { return {}; }
}

function getMorning_(ss, day) {
  const sh = morningSheet_(ss);
  let vals = sh.getDataRange().getValues();
  if (!vals.slice(1).some(r => r[0] === day)) {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      vals = sh.getDataRange().getValues();
      if (!vals.slice(1).some(r => r[0] === day)) { seedMorning_(ss, sh, day); vals = sh.getDataRange().getValues(); }
    } finally { lock.releaseLock(); }
  }
  const rows = [];
  vals.forEach((r, i) => {
    if (!i || r[0] !== day) return;
    rows.push({ row: i + 1, name: str_(r[1]), kanpa: Number(r[2]) || 0, pass: str_(r[3]), done: !!str_(r[4]),
      at: iso_(r[5]), by: str_(r[6]), memo: str_(r[7]), order: Number(r[8]) || i });
  });
  rows.sort((a, b) => a.order - b.order);
  // 受付で未設定の人は、メンバー表の「○日目通行証」を表示（受付で入れた値のほうが優先）
  const passOf = passOfDay_(dayLabel_(day));
  rows.forEach(r => { if (!r.pass && passOf[r.name]) { r.pass = passOf[r.name]; r.passFrom = 'member'; } });
  const passTypes = [...new Set([...Object.values(passOf), ...PASS_TYPES])]
    .sort((a, b) => a.localeCompare(b, 'ja', { numeric: true }));
  const w = walletSheet_(ss).getDataRange().getValues().slice(1).filter(r => r[4] !== '');
  const total = w.reduce((a, r) => a + (Number(r[4]) || 0), 0);
  const today = w.filter(r => r[1] === day).reduce((a, r) => a + (Number(r[4]) || 0), 0);
  const recent = w.slice(-30).reverse().map(r => ({ at: iso_(r[0]), day: str_(r[1]), kind: str_(r[2]), memo: str_(r[3]), amount: Number(r[4]) || 0, by: str_(r[5]) }));
  return { rows, passTypes, passSharedOk: PASS_SHARED_OK, wallet: { total, today, recent } };
}

function walletAppend_(ss, day, kind, memo, amount, member, id) {
  walletSheet_(ss).appendRow([new Date(), day, kind, memo, amount, member, id || '']);
}

// 受付の1行を更新：kanpa / pass / memo の変更、done（完了・取り消し）、add（人を追加）
function setMorning_(ss, member, op) {
  const sh = morningSheet_(ss);
  if (op.add) {
    const name = str_(op.add);
    if (!name) throw new Error('名前を入れてください');
    sh.appendRow([op.day, name, Math.max(0, Math.round(Number(op.kanpa) || 0)), str_(op.pass), '', '', '', str_(op.memo), sh.getLastRow() + 1]);
    return;
  }
  const row = Number(op.row);
  const v = row >= 2 ? sh.getRange(row, 1, 1, MORNING_HEADER.length).getValues()[0] : null;
  if (!v || v[0] !== op.day || str_(v[1]) !== String(op.name)) throw new Error('受付の行がずれています: ' + op.name);
  if (op.kanpa != null && op.kanpa !== '') {
    if (str_(v[4])) throw new Error(`${op.name} さんは対応済みです。金額を変えるときは先に完了を取り消してください`);
    v[2] = Math.max(0, Math.round(Number(op.kanpa) || 0));
  }
  if (op.pass != null) v[3] = str_(op.pass);
  if (op.memo != null) v[7] = str_(op.memo);
  if (op.done === true && !str_(v[4])) {
    if (!str_(v[3])) v[3] = passOfDay_(dayLabel_(op.day))[str_(v[1])] || ''; // メンバー表の通行証を受付の記録にも残す
    v[4] = '○'; v[5] = new Date(op.at || Date.now()); v[6] = member;
    if (Number(v[2]) > 0) walletAppend_(ss, op.day, 'カンパ', v[1] + (v[3] ? `（${v[3]}）` : ''), Number(v[2]), member, op.id);
  } else if (op.done === false && str_(v[4])) {
    if (Number(v[2]) > 0) walletAppend_(ss, op.day, 'カンパ取消', v[1], -Number(v[2]), member, op.id);
    v[4] = ''; v[5] = ''; v[6] = '';
  }
  sh.getRange(row, 1, 1, MORNING_HEADER.length).setValues([v]);
}

// 財布の手入力：in（入れた）／out（使った）／set（数えた金額に合わせる＝差額を記録）
function addWallet_(ss, member, op) {
  const amt = Math.round(Number(op.amount));
  if (!(amt >= 0)) throw new Error('金額が不正です');
  const memo = str_(op.memo);
  if (op.kind === 'in') walletAppend_(ss, op.day, '入金', memo, amt, member, op.id);
  else if (op.kind === 'out') { if (!memo) throw new Error('何に使ったかを入れてください'); walletAppend_(ss, op.day, '支出', memo, -amt, member, op.id); }
  else if (op.kind === 'set') {
    const cur = walletSheet_(ss).getDataRange().getValues().slice(1).reduce((a, r) => a + (Number(r[4]) || 0), 0);
    if (amt !== cur) walletAppend_(ss, op.day, '残高合わせ', memo || `数えたら ¥${amt.toLocaleString()}`, amt - cur, member, op.id);
  } else throw new Error('不明な区分です');
}
