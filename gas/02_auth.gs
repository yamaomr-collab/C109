/* ========== 認証（Discord） ========== */

const SESSION_DAYS = 30;

function sessionSecret_() {
  let s = PROP.getProperty('SESSION_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); PROP.setProperty('SESSION_SECRET', s); }
  return s;
}
function sign_(payload) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, sessionSecret_())).replace(/=+$/, '');
}

// Discordのトークンで本人確認したあと、アプリ用のログイン（30日有効）を発行する
function login_(discordToken) {
  const u = discordUser_(discordToken);
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = Utilities.base64EncodeWebSafe(JSON.stringify({ id: u.id, name: u.username, exp }), Utilities.Charset.UTF_8).replace(/=+$/, '');
  return { session: 's1.' + payload + '.' + sign_(payload), exp, registered: !!memberMap_().byId[u.id] };
}

function verifySession_(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || sign_(parts[1]) !== parts[2]) throw new Error('auth_failed');
  let pad = parts[1]; while (pad.length % 4) pad += '=';
  const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(pad)).getDataAsString('UTF-8'));
  if (!(d.exp > Date.now())) throw new Error('auth_failed');
  return { id: d.id, username: d.name };
}

function auth_(token) {
  if (!token) throw new Error('no_token');
  const u = String(token).indexOf('s1.') === 0 ? verifySession_(token) : discordUser_(token);
  u.member = memberMap_().byId[u.id] || null;
  return u;
}

function discordUser_(token) {
  if (!token) throw new Error('no_token');
  const key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  const cache = CacheService.getScriptCache();
  let u = cache.get(key);
  if (u) {
    u = JSON.parse(u);
  } else {
    const res = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: 'Bearer ' + token },
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) throw new Error('auth_failed');
    const d = JSON.parse(res.getContentText());
    u = { id: d.id, username: d.global_name || d.username };
    cache.put(key, JSON.stringify(u), 21600);
  }
  return u;
}

// メンバーシート: A=名前 B=Discord ID C=チーム D=幹部（何か入っていれば幹部）
function memberMap_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('members');
  if (c) return JSON.parse(c);
  const sh = ss_().getSheetByName(MEMBER_SHEET);
  const vals = sh.getDataRange().getDisplayValues().slice(1);
  const byId = {}, byName = {}, team = {}, admin = {}, names = [];
  vals.forEach(r => {
    const name = String(r[0] || '').trim(), id = String(r[1] || '').trim(), t = String(r[2] || '').trim();
    if (name && names.indexOf(name) < 0) names.push(name);
    if (name && id) { byId[id] = name; byName[name] = id; }
    if (name && t) team[name] = t;
    if (name && String(r[3] || '').trim() && String(r[3]).toUpperCase() !== 'FALSE') admin[name] = true;
  });
  const map = { byId, byName, team, admin, names };
  cache.put('members', JSON.stringify(map), 120);
  return map;
}

// 幹部用：「メンバー」シートを直したあと、2分のキャッシュを待たずに読み直す
function reloadMembers_(member) {
  if (!memberMap_().admin[member]) throw new Error('幹部のみ操作できます');
  CacheService.getScriptCache().remove('members');
  const mm = memberMap_();
  return { count: mm.names.length, admins: Object.keys(mm.admin).length };
}

/* ---------- 登録のお願い（未登録の人 → 幹部がアプリで承認） ---------- */
// 登録待ちはスクリプトプロパティ PENDING_REGS に {DiscordID: {name, wish, team, at}} で持つ
function pendingRegs_() { try { return JSON.parse(PROP.getProperty('PENDING_REGS') || '{}'); } catch (e) { return {}; } }
function savePendingRegs_(o) { PROP.setProperty('PENDING_REGS', JSON.stringify(o)); }
function registerRequest_(user, req) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  let first;
  try {
    const p = pendingRegs_();
    first = !p[user.id];
    p[user.id] = { name: user.username, wish: str_(req.wish).slice(0, 20), team: str_(req.team).slice(0, 10), at: new Date().toISOString() };
    savePendingRegs_(p);
  } finally { lock.releaseLock(); }
  // 同じ人の連打で何度も通知しない（10分）
  const c = CacheService.getScriptCache(), k = 'regn_' + user.id;
  if (first || !c.get(k)) {
    c.put(k, '1', 600);
    const admins = Object.keys(memberMap_().admin);
    const w = str_(req.wish);
    sendChannel_({ mention: admins, text: `🆕 メンバー登録のお願い：**${user.username}**${w ? `（アプリでの名前の希望：${w}）` : ''}\nアプリの「案内」タブ →「登録待ち」から承認してください（IDのコピーは不要）` });
  }
  return { requested: true };
}
// 幹部向け：登録待ちの一覧と、まだDiscord IDが入っていないメンバー名
function regList_() {
  const p = pendingRegs_(), mm = memberMap_();
  return {
    pending: Object.keys(p).map(id => Object.assign({ id }, p[id])).sort((a, b) => String(a.at).localeCompare(String(b.at))),
    unlinked: mm.names.filter(n => !mm.byName[n]),
  };
}
// 幹部が承認：既存の名前（IDが空の行）にIDを入れる、または新しい名前で追加する。dismiss で見送り
function approveReg_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('幹部のみ操作できます');
  const id = str_(req.discordId), name = str_(req.name);
  const p = pendingRegs_();
  if (!p[id]) throw new Error('この登録待ちは、もうありません（ほかの幹部が対応済みかも）');
  if (req.dismiss) { delete p[id]; savePendingRegs_(p); return { dismissed: true }; }
  if (!name) throw new Error('名前を選んでください');
  const ms = ss_().getSheetByName(MEMBER_SHEET);
  const rows = ms.getDataRange().getDisplayValues();
  if (rows.some((r, i) => i && str_(r[1]) === id)) throw new Error('このDiscord IDは、もう登録されています');
  let r = rows.findIndex((x, i) => i && str_(x[0]) === name);
  if (r > 0 && str_(rows[r][1])) throw new Error(`「${name}」には別のDiscord IDが入っています`);
  if (r < 0) { addMember(name, str_(req.team)); r = ms.getLastRow() - 1; }
  const cell = ms.getRange(r + 1, 2);
  cell.setNumberFormat('@'); cell.setValue(id);
  if (str_(req.team) && !str_(rows[r] && rows[r][2])) ms.getRange(r + 1, 3).setValue(str_(req.team));
  delete p[id]; savePendingRegs_(p);
  CacheService.getScriptCache().remove('members');
  sendDM_(name, `✅ C109買い物アプリに「${name}」として登録されました。アプリを開き直すと使えます。`);
  return { linked: name };
}

