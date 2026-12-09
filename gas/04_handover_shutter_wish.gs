/* ========== 戦利品の受け渡し ========== */

// 受け渡しシート: 日 / 行 / サークル / 依頼者 / 購入者 / 渡した時刻 / 記録者
function getHandover_(ss, day) {
  const sh = ss.getSheetByName(HANDOVER_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => {
    if (r[0] === day && r[5]) {
      const rec = { at: iso_(r[5]), by: str_(r[6]) };
      out[r[1] + '|' + r[3]] = rec;
      if (r[7]) out[str_(r[7]) + '|' + r[3]] = rec;
    }
  });
  return out;
}

function setHandover_(ss, member, op) {
  let sh = ss.getSheetByName(HANDOVER_SHEET);
  if (!sh) {
    sh = newSheet_(ss, HANDOVER_SHEET);
    sh.getRange(1, 1, 1, 8).setValues([['日', '行', 'サークル', '依頼者', '購入者', '渡した時刻', '記録者', 'ID']]).setFontWeight('bold');
  }
  if (!str_(sh.getRange(1, 8).getValue())) sh.getRange(1, 8).setValue('ID').setFontWeight('bold');
  const vals = sh.getRange(1, 1, sh.getLastRow(), 8).getValues();
  let idx = -1;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] !== op.day || vals[i][3] !== op.to) continue;
    const sameId = op.iid && str_(vals[i][7]) === String(op.iid);
    const sameRow = !str_(vals[i][7]) && Number(vals[i][1]) === Number(op.row);
    if (sameId || sameRow) { idx = i; break; }
  }
  const rowVals = [op.day, Number(op.row), String(op.circle || ''), op.to, String(op.giver || ''), op.done ? new Date(op.at || Date.now()) : '', member, String(op.iid || '')];
  if (idx > 0) sh.getRange(idx + 1, 1, 1, 8).setValues([rowVals]);
  else if (op.done) sh.appendRow(rowVals);
}

/* ========== シャッター抽出 ========== */
// 抽出シート: 日 / ホール列 / 並ぶ人 / 前後 / 初手 / 整列時刻 / 放出時刻 / 記録者（1行＝1人。同じ列に複数人なら行を増やす）

function shutterSheet_(ss) {
  let sh = ss.getSheetByName(SHUTTER_SHEET);
  if (!sh) {
    sh = newSheet_(ss, SHUTTER_SHEET);
    sh.getRange(1, 1, 1, SHUTTER_HEADER.length).setValues([SHUTTER_HEADER]).setFontWeight('bold').setBackground('#fff2cc');
    const rows = [];
    daySheets_(ss).forEach(d => SHUTTER_LINES.forEach(l => rows.push([d, l, '', '', '', '', '', ''])));
    if (rows.length) sh.getRange(2, 1, rows.length, SHUTTER_HEADER.length).setValues(rows);
    sh.getRange(2, 6, Math.max(rows.length, 1), 2).setNumberFormat('HH:mm');
    sh.setFrozenRows(1);
    sh.setColumnWidth(5, 220);
  }
  return sh;
}

function getShutter_(ss, day) {
  const sh = ss.getSheetByName(SHUTTER_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(r => r[0] === day && str_(r[1])).map(r => ({
    line: str_(r[1]), person: str_(r[2]), pos: str_(r[3]), first: str_(r[4]), linedAt: iso_(r[5]), releasedAt: iso_(r[6]), by: str_(r[7]),
  }));
}

// kind: lined（定位置に並んだ） / released（放出された） / reset（取り消し）
function setShutter_(ss, member, op) {
  const sh = shutterSheet_(ss);
  const vals = sh.getDataRange().getValues();
  const at = op.at ? new Date(op.at) : new Date();
  const isAdmin = !!memberMap_().admin[member];
  const rows = [];
  for (let i = 1; i < vals.length; i++) if (vals[i][0] === op.day && str_(vals[i][1]) === op.line) rows.push(i);
  if (!rows.length) throw new Error('抽出シートにその列がありません: ' + op.line);
  const people = rows.map(i => str_(vals[i][2])).filter(Boolean);
  if (!isAdmin && people.indexOf(member) < 0) throw new Error(`${op.line} の担当ではありません`);
  const hm = Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm');
  const notices = [];
  if (op.kind === 'lined') {
    rows.filter(i => str_(vals[i][2]) === member || (isAdmin && !people.length)).forEach(i => sh.getRange(i + 1, 6, 1, 3).setValues([[at, vals[i][6], member]]));
    const pos = rows.map(i => vals[i]).filter(r => str_(r[2]) === member).map(r => str_(r[3])).join('');
    notices.push({ kind: 'channel', text: `🚪 ${member}：${op.line}${pos ? '（' + pos + '）' : ''} に定位置OK（${hm}）` });
  } else if (op.kind === 'released') {
    if (rows.some(i => vals[i][6] instanceof Date)) return []; // 先に誰かが報告済み
    rows.forEach(i => sh.getRange(i + 1, 7, 1, 2).setValues([[at, member]]));
    const firsts = [...new Set(rows.map(i => str_(vals[i][4])).filter(Boolean))].join('／');
    notices.push({ kind: 'channel', mention: people.filter(p => p !== member),
      text: `🚀 ${op.line} 放出！ ${hm}（報告：${member}）${firsts ? '\n初手：' + firsts : ''}` });
  } else if (op.kind === 'reset') {
    if (!isAdmin) throw new Error('取り消しは幹部のみできます');
    rows.forEach(i => sh.getRange(i + 1, 6, 1, 3).setValues([['', '', member]]));
  } else {
    throw new Error('不明な操作です');
  }
  return notices;
}

/* ========== 欲しい！リクエスト ========== */
// リクエストシート: ID / 日 / 行 / サークル / 頒布物 / 依頼者 / 数 / メモ / 状態 / 処理者 / 申請時刻 / 処理時刻 / 理由
const WISH_HEADER = ['ID', '日', '行', 'サークル', '頒布物', '依頼者', '数', 'メモ', '状態', '処理者', '申請時刻', '処理時刻', '理由'];

function wishSheet_(ss) {
  let sh = ss.getSheetByName(WISH_SHEET);
  if (!sh) { sh = newSheet_(ss, WISH_SHEET); sh.getRange(1, 1, 1, WISH_HEADER.length).setValues([WISH_HEADER]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}

// 日別シート名（例「1日目_29日(火)」）から、その日の前日の締め切り時刻を返す
function wishDeadline_(day) {
  const m = String(day).match(/_(\d{1,2})日/);
  if (!m) return null;
  const t = (PROP.getProperty('WISH_DEADLINE_TIME') || WISH_DEADLINE_TIME).match(/^(\d{1,2}):(\d{2})$/) || ['', '21', '00'];
  const pad = n => String(n).padStart(2, '0');
  const d = new Date(`${EVENT_YEAR}-${pad(EVENT_MONTH)}-${pad(m[1])}T${pad(t[1])}:${t[2]}:00+09:00`);
  d.setTime(d.getTime() - 86400000); // 前日
  return d;
}

function getWishes_(ss, day) {
  const sh = ss.getSheetByName(WISH_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(r => r[1] === day).map(r => ({
    id: str_(r[0]), row: Number(r[2]), circle: str_(r[3]), item: str_(r[4]), member: str_(r[5]), qty: Number(r[6]) || 1,
    memo: str_(r[7]), status: str_(r[8]) || '申請中', by: str_(r[9]), at: iso_(r[10]), doneAt: iso_(r[11]), reason: str_(r[12]),
  }));
}

// 欲しい！：締め切りまでなら、日別シートの自分の希望数をその場で書き換える（承認なし）。0で取り消し
function addWish_(member, req) {
  const dl = wishDeadline_(req.day);
  if (dl && Date.now() > dl.getTime()) {
    throw new Error(`受付は ${Utilities.formatDate(dl, 'Asia/Tokyo', 'M/d HH:mm')} で締め切りました`);
  }
  const qty = Math.max(0, Math.min(20, Math.round(Number(req.qty))));
  if (isNaN(qty)) throw new Error('数が正しくありません');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let label, owner, old;
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    const v = readRow_(ctx, req);
    const col = ctx.F.m[member];
    if (col == null) throw new Error(`${member} さんの希望数の列がありません（幹部に addMember を頼んでください）`);
    old = Number(v[col]) || 0;
    if (old === qty) return { qty, old, unchanged: true };
    ctx.sh.getRange(Number(req.row), col + 1).setValue(qty || '');
    label = `${str_(v[ctx.F.place])} ${str_(v[ctx.F.circle])}「${str_(v[ctx.F.item])}」`;
    owner = str_(v[ctx.F.transfer]) || str_(v[ctx.F.buyer]);
    const id = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = new Date();
    wishSheet_(ss).appendRow([id, req.day, Number(req.row), str_(v[ctx.F.circle]), str_(v[ctx.F.item]), member, qty, String(req.memo || ''), '反映', member, now, now, `${old}→${qty}`]);
  } finally {
    lock.releaseLock();
  }
  const text = qty === 0
    ? `🙅 ${member} さんが ${label} の依頼を取り消しました（${old} → 0）`
    : `🙋 ${member} さん：${label} の希望数 ${old} → ${qty}${req.memo ? '\nメモ：' + req.memo : ''}`;
  sendChannel_({ text, mention: owner && owner !== member ? [owner] : [] });
  return { qty, old };
}

// 幹部が承認すると、日別シートの依頼者の希望数に足す
function decideWish_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('承認・却下は幹部のみできます');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let w;
  try {
    const ss = ss_();
    const sh = wishSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex((r, k) => k > 0 && str_(r[0]) === String(req.id));
    if (i < 0) throw new Error('リクエストが見つかりません');
    w = vals[i];
    if (str_(w[8]) && str_(w[8]) !== '申請中') throw new Error(`すでに「${str_(w[8])}」になっています`);
    if (req.approve) {
      const ctx = dayCtx_(ss, {}, w[1]);
      const v = readRow_(ctx, { row: w[2], circle: w[3] });
      const col = ctx.F.m[str_(w[5])];
      if (col == null) throw new Error(`${w[5]} さんの希望数の列がありません（addMember で追加してください）`);
      const cur = Number(v[col]) || 0;
      ctx.sh.getRange(Number(w[2]), col + 1).setValue(cur + Number(w[6]));
    }
    sh.getRange(i + 1, 9, 1, 5).setValues([[req.approve ? '承認' : '却下', member, w[10], new Date(), String(req.reason || '')]]);
    try { CacheService.getScriptCache().remove('links_' + w[1]); } catch (e) {}
  } finally {
    lock.releaseLock();
  }
  const text = req.approve
    ? `✅ 欲しい！リクエストが承認されました：${w[3]}「${w[4]}」×${w[6]}（${member}）`
    : `🙅 欲しい！リクエストは見送りになりました：${w[3]}「${w[4]}」×${w[6]}（${member}）${req.reason ? '\n理由：' + req.reason : ''}`;
  if (!sendDM_(str_(w[5]), text)) sendChannel_({ text, mention: [str_(w[5])] });
  return { decided: true };
}

