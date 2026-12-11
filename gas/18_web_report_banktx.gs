/* ========== Webアプリ：戻り報告・銀行との授受 ========== */

function reportSheet_(ss) {
  let sh = ss.getSheetByName(REPORT_SHEET);
  if (!sh) {
    sh = newSheet_(ss, REPORT_SHEET);
    sh.getRange(1, 1, 1, REPORT_HEADER.length).setValues([REPORT_HEADER]).setFontWeight('bold').setBackground('#ead1dc');
    sh.setFrozenRows(1);
  }
  return sh;
}

// { 名前: { done: {at, eta}, arrived: {at}, say: {at, text} } }（あとの記録が優先。「取消」で消える）
function getReports_(ss, day) {
  const sh = ss.getSheetByName(REPORT_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().forEach((r, i) => {
    if (!i || r[0] !== day) return;
    const n = str_(r[1]), k = str_(r[2]);
    const o = out[n] = out[n] || {};
    if (k === '買い物完了') { o.done = { at: iso_(r[4]), eta: iso_(r[3]) }; delete o.arrived; }
    else if (k === '到着') o.arrived = { at: iso_(r[4]) };
    else if (k === '取消') { delete o.done; delete o.arrived; }
    else if (MORNING_KINDS[k]) o[MORNING_KINDS[k]] = { at: iso_(r[4]) };
    else if (k === '朝の取消') { delete o.wake; delete o.leave; delete o.meet; }
    else if (k === 'ひとこと') { const t = str_(r[6]); if (t) o.say = { at: iso_(r[4]), text: t }; else delete o.say; }
  });
  return out;
}

// 当日朝の点呼（起床 → 出発 → 集合場所に到着）。アプリの一覧で見る。「出発」だけDiscordのチャンネルにも流す（やま 12/10）
const MORNING_KINDS = { '起床': 'wake', '出発': 'leave', '集合場所に到着': 'meet' };

// ひとこと（「休憩中」「応援ほしい」など、イマココに出す短い状態）。空で送ると消える。🆘 で始まるものだけチャンネルにも流す
const SAY_MAX = 40;
function setSay_(ss, member, op) {
  const text = String(op.text || '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX);
  const at = new Date(op.at || Date.now());
  const sh = reportSheet_(ss);
  if (!str_(sh.getRange(1, 7).getValue())) sh.getRange(1, 7).setValue(REPORT_HEADER[6]).setFontWeight('bold').setBackground('#ead1dc'); // 前からあるシートに見出しを足す
  sh.appendRow([op.day, member, 'ひとこと', '', at, '', text]);
  if (/^🆘/.test(text)) return [{ kind: 'channel', text: `${text}（${member}・${Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm')}）` }];
  return [];
}

function setReport_(ss, member, op) {
  if (op.kind === 'say') return setSay_(ss, member, op);
  const kind = { done: '買い物完了', arrived: '到着', reset: '取消', wake: '起床', leave: '出発', meet: '集合場所に到着', mreset: '朝の取消' }[op.kind];
  if (!kind) throw new Error('報告の種類が不正です');
  if (MORNING_KINDS[kind] || kind === '朝の取消') {
    const at = new Date(op.at || Date.now());
    reportSheet_(ss).appendRow([op.day, member, kind, '', at, '']);
    if (kind === '出発') return [{ kind: 'channel', text: `🚃 ${member} さんが家を出発しました（${Utilities.formatDate(at, 'Asia/Tokyo', 'HH:mm')}）` }];
    return [];
  }
  const names = memberMap_().names;
  const to = (op.to || []).filter(n => n !== member && names.indexOf(n) >= 0);
  const eta = op.kind === 'done' && op.eta ? new Date(op.eta) : '';
  const at = new Date(op.at || Date.now());
  reportSheet_(ss).appendRow([op.day, member, kind, eta, at, to.join('、')]);
  if (op.kind === 'reset') return [];
  const hm = d => Utilities.formatDate(d, 'Asia/Tokyo', 'HH:mm');
  const text = op.kind === 'done'
    ? `🛍️ ${member} さんが買い物を終えました。${eta ? hm(eta) + 'ごろ' : 'まもなく'}受け渡し所に戻ります`
    : `📍 ${member} さんが受け渡し所に到着しました（${hm(at)}）`;
  const notices = [{ kind: 'channel', text }];
  to.forEach(n => notices.push({ kind: 'dm', to: n, text: text + '\n→ 依頼した品物を受け取ってください' }));
  return notices;
}

// 1件＝1回のお金のやりとり。記録した側と反対の側が「確認」すると成立（＝エビデンス）。
//   メンバーが記録 → 幹部（銀行）が確認 ／ 幹部がメンバーの分を記録 → そのメンバーが確認
// 証拠画像（振込・PayPayの画面など）はドライブの非公開フォルダに保存し、本人と幹部だけがアプリから見られる

function bankTxSheet_(ss) {
  let sh = ss.getSheetByName(BANKTX_SHEET);
  if (!sh) {
    sh = newSheet_(ss, BANKTX_SHEET);
    sh.getRange(1, 1, 1, BANKTX_HEADER.length).setValues([BANKTX_HEADER]).setFontWeight('bold').setBackground('#cfe2f3');
    sh.setFrozenRows(1);
  }
  return sh;
}

function bankEvidenceFolder_() {
  const id = PROP.getProperty('BANK_FOLDER_ID');
  let f = null;
  try { f = id ? DriveApp.getFolderById(id) : null; } catch (e) { f = null; }
  if (!f) { f = DriveApp.createFolder('C109_銀行エビデンス（非公開）'); PROP.setProperty('BANK_FOLDER_ID', f.getId()); }
  return f;
}

// 区分（シートの値）→ 画面での種類。「先払い」は精算シートの「先払い金」行が SUMIFS で拾う
const TX_KIND = { pay: '銀行に支払い', receive: '銀行から受け取り', prepay: '先払い' };

const TX_DIR_ = { '銀行に支払い': 'pay', '銀行から受け取り': 'receive', '先払い': 'prepay' };

const TX_TEXT = { pay: '→ 銀行に支払い', receive: '← 銀行から受け取り', prepay: '→ 銀行に先払い' };

function txObj_(r, i) {
  return { row: i + 1, id: str_(r[0]), at: iso_(r[1]), day: str_(r[2]), name: str_(r[3]), dir: TX_DIR_[str_(r[4])] || 'pay',
    amount: Number(r[5]) || 0, method: str_(r[6]), by: str_(r[7]), hasImg: !!str_(r[8]), memo: str_(r[9]),
    confBy: str_(r[10]), confAt: iso_(r[11]), state: str_(r[12]) || '確認待ち' };
}

function getBankTx_(ss, day, me, isAdmin) {
  const sh = ss.getSheetByName(BANKTX_SHEET);
  if (!sh) return [];
  return sh.getDataRange().getValues().map(txObj_).filter((t, i) => i && t.day === day && (isAdmin || t.name === me));
}

function bankTx_(member, req) {
  const mm = memberMap_();
  const name = str_(req.name) || member;
  if (name !== member && !mm.admin[member]) throw new Error('他の人の分を記録できるのは幹部だけです');
  if (mm.names.indexOf(name) < 0) throw new Error('メンバーにいない名前です: ' + name);
  const amount = Math.round(Number(req.amount));
  if (!(amount > 0)) throw new Error('金額を入れてください');
  const dir = TX_KIND[req.dir] || TX_KIND.pay;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let rec;
  try {
    const ss = ss_();
    if (daySheets_(ss).indexOf(req.day) < 0) throw new Error('日付が不正です');
    const sh = bankTxSheet_(ss);
    // 二重送信：同じ送信IDはそのまま返す
    if (req.cid) {
      const vals = sh.getDataRange().getValues();
      for (let i = 1; i < vals.length; i++) if (str_(vals[i][0]) === String(req.cid)) return { tx: txObj_(vals[i], i), dup: true };
    }
    let fileId = '';
    const m = String(req.dataUrl || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
    if (m) {
      const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], `${req.day}_${name}_${dir}_${Date.now()}.jpg`.replace(/[\\/:*?"<>|]/g, '_'));
      fileId = bankEvidenceFolder_().createFile(blob).getId(); // 共有しない（非公開）
    }
    const id = String(req.cid || ('t' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)));
    const row = [id, new Date(), req.day, name, dir, amount, str_(req.method) || '現金', member, fileId, str_(req.memo), '', '', '確認待ち'];
    sh.appendRow(row);
    rec = txObj_(row, sh.getLastRow() - 1);
  } finally {
    lock.releaseLock();
  }
  // 相手側に確認をお願いする
  const text = `🏦 ${name} さん ${TX_TEXT[rec.dir]} ¥${amount.toLocaleString()}（${rec.method}・${String(req.day).split('_')[0]}）\n記録：${member}${rec.hasImg ? '（証拠画像あり）' : ''}\n→ アプリの銀行タブで「確認」をお願いします`;
  if (name === member) {
    const admins = Object.keys(mm.admin).filter(a => a !== member);
    const viaDM = admins.filter(a => sendDM_(a, text));
    if (!viaDM.length) sendNotice_({ kind: 'channel', text });
  } else {
    sendNotice_({ kind: 'dm', to: name, text });
  }
  return { tx: rec };
}

function bankTxConfirm_(member, req) {
  const mm = memberMap_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = bankTxSheet_(ss_());
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex((r, k) => k && str_(r[0]) === String(req.id));
    if (i < 1) throw new Error('記録が見つかりません');
    const t = txObj_(vals[i], i);
    if (req.cancel) {
      if (t.by !== member && !mm.admin[member]) throw new Error('取り消せるのは記録した人か幹部だけです');
      if (t.state === '確認済み' && !mm.admin[member]) throw new Error('確認済みの記録は幹部しか取り消せません');
      sh.getRange(i + 1, 11, 1, 3).setValues([[member, new Date(), '取消']]);
      return { ok: true };
    }
    if (t.state !== '確認待ち') throw new Error('この記録は「' + t.state + '」です');
    // 記録した側と反対の側が確認する
    const recordedBySelf = t.by === t.name;
    const can = recordedBySelf ? (mm.admin[member] && member !== t.name) : (member === t.name);
    if (!can) throw new Error(recordedBySelf ? '確認は銀行（幹部）がします' : `確認は ${t.name} さん本人がします`);
    sh.getRange(i + 1, 11, 1, 3).setValues([[member, new Date(), '確認済み']]);
    if (recordedBySelf) sendNotice_({ kind: 'dm', to: t.name, text: `✅ 銀行との授受 ¥${t.amount.toLocaleString()} を ${member} さんが確認しました` });
  } finally {
    lock.releaseLock();
  }
  return { ok: true };
}

function bankImg_(member, req) {
  const sh = ss_().getSheetByName(BANKTX_SHEET);
  if (!sh) throw new Error('記録がありません');
  const r = sh.getDataRange().getValues().find((x, k) => k && str_(x[0]) === String(req.id));
  if (!r || !str_(r[8])) throw new Error('証拠画像がありません');
  if (str_(r[3]) !== member && !memberMap_().admin[member]) throw new Error('見られるのは本人と幹部だけです');
  const blob = DriveApp.getFileById(str_(r[8])).getBlob();
  return { dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}
