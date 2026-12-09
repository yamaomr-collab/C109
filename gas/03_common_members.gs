/* ========== 共通：メンバー表（(幹)メンバー） ========== */

// メンバーシート: A=名前 B=Discord ID C=チーム D=幹部（何か入っていれば幹部）
// メンバー表のシート。「(幹)メンバー」→ 旧名「メンバー」→ 名前に「メンバー」を含む最初のシート
function memberSheet_(ss) {
  ss = ss || ss_();
  return ss.getSheetByName(MEMBER_SHEET) || ss.getSheetByName('メンバー') ||
    ss.getSheets().find(s => s.getName().indexOf('メンバー') >= 0) || null;
}

// メンバー表の新しく作るときの見出し（列は見出しの名前で探すので、順番を入れ替えても動く）
const MEMBER_HEADER = ['名前', 'Discord ID（数字・文字列として入力）', '幹部（○を入れる）',
  '1日目参加チーム\nN/Aならチームに属さないけど参加', '2日目参加チーム\nN/Aならチームに属さないけど参加', '3日目参加チーム\nN/Aならチームに属さないけど参加',
  '1日目通行証', '2日目通行証', '3日目通行証'];

// 見出し（1行目の1行目の文字）から列の位置を探す。0始まり。見つからなければ null
function memberCols_(header) {
  const h = header.map(x => firstLine_(x).normalize('NFKC'));
  const find = re => { const i = h.findIndex(x => re.test(x)); return i >= 0 ? i : null; };
  const byDay = re => { const o = {}; h.forEach((x, i) => { const m = x.match(re); if (m && o[m[1] + '日目'] == null) o[m[1] + '日目'] = i; }); return o; };
  const c = {
    name: find(/^名前/), id: find(/^Discord/i), admin: find(/^幹部/),
    team: find(/^チーム/),                                    // 旧：全日共通のチーム
    teamDay: byDay(/^([1-3])日目参加チーム/), passDay: byDay(/^([1-3])日目通行証/),
  };
  // 見出しが読めない古い表は、昔の並び（名前・ID・チーム・幹部）とみなす
  if (c.name == null && c.id == null) return { name: 0, id: 1, team: 2, admin: 3, teamDay: {}, passDay: {} };
  if (c.name == null) c.name = 0;
  return c;
}

// チーム欄の「無所属」「N/A」「#N/A」「-」「なし」は、チームなし（参加はする）
const noTeam_ = t => !t || /^(#?N\/?A|-|－|ー|なし|無し|無所属|むしょぞく)$/i.test(String(t).normalize('NFKC').trim());

function memberMap_() {
  const cache = CacheService.getScriptCache();
  const c = cache.get('members');
  if (c) return JSON.parse(c);
  const sh = memberSheet_();
  if (!sh) throw new Error('メンバー表のシート（(幹)メンバー）が見つかりません');
  const all = sh.getDataRange().getDisplayValues();
  const col = memberCols_(all[0] || []);
  const at = (r, i) => (i == null ? '' : String(r[i] || '').trim());
  const byId = {}, byName = {}, team = {}, admin = {}, names = [], teamDay = {}, passDay = {};
  Object.keys(col.teamDay).forEach(d => { teamDay[d] = {}; });
  Object.keys(col.passDay).forEach(d => { passDay[d] = {}; });
  all.slice(1).forEach(r => {
    const name = at(r, col.name), id = at(r, col.id);
    if (!name) return;
    if (names.indexOf(name) < 0) names.push(name);
    if (id) { byId[id] = name; byName[name] = id; }
    const t = at(r, col.team);
    if (!noTeam_(t)) team[name] = t;
    Object.keys(col.teamDay).forEach(d => { const v = at(r, col.teamDay[d]); if (!noTeam_(v)) teamDay[d][name] = v; });
    Object.keys(col.passDay).forEach(d => { const v = at(r, col.passDay[d]); if (v) passDay[d][name] = v; });
    const a = at(r, col.admin);
    if (a && a.toUpperCase() !== 'FALSE') admin[name] = true;
  });
  const map = { byId, byName, team, teamDay, passDay, admin, names };
  cache.put('members', JSON.stringify(map), 120);
  return map;
}

// その日のチーム（「1日目参加チーム」などの列があればその日の列、なければ全日共通の「チーム」列）
function teamsFor_(mm, day) {
  const d = mm.teamDay && mm.teamDay[dayLabel_(day)];
  if (d) return d;
  return Object.keys(mm.teamDay || {}).length ? {} : (mm.team || {});
}

function members_() { return memberMap_().names; }
