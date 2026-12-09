/* ========== 読み込み ========== */

function ss_() {
  const id = PROP.getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('SPREADSHEET_ID が未設定です（setupPrototype を実行してください）');
  return SpreadsheetApp.openById(id);
}

function daySheets_(ss) {
  // 1〜3日目それぞれ最初の1枚だけ、日の順に
  const byDay = {};
  ss.getSheets().map(s => s.getName()).forEach(n => {
    const m = n.match(DAY_SHEET_PATTERN);
    if (m && !byDay[m[1]]) byDay[m[1]] = n;
  });
  return Object.keys(byDay).sort().slice(0, MAX_DAYS).map(k => byDay[k]);
}

// 配置の先頭（東・西・南）からホールを推定（ホール列が空のとき）
function hallFromPlace_(place) {
  const c = String(place || '').trim().charAt(0);
  return '東西南'.indexOf(c) >= 0 && c ? c : '';
}
function isYellow_(hex) {
  const m = String(hex || '').match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map(x => parseInt(x, 16));
  // 黄色系（濃い黄色〜薄い黄色）：赤と緑が近く、青が低い
  return r >= 200 && g >= 180 && Math.abs(r - g) <= 45 && b <= Math.min(r, g) - 30;
}

function firstLine_(h) { return String(h).split('\n')[0].trim(); }

// 日別シートの終わり：アプリが使うのはこの行の上まで（下は人が作った集計の欄）。
// A列が「行を10追加」の行（行を足すチェックボックスの行。集計のすぐ上）か、
// 左の3列のどこかに「集計」「<集計>」「＜集計＞」とだけ書いてある行の、先に出てくるほう。0始まりの行番号、なければ -1
const SUM_MARK_ = /^[<＜〈【\[]?\s*集計\s*[>＞〉】\]]?$/;
const ADD_MARK_ = /^行を\d+(行)?追加$/;
const isAddRow_ = row => ADD_MARK_.test(String(row[0]).normalize('NFKC').replace(/\s/g, ''));
const isSumRow_ = row => row.slice(0, 3).some(v => SUM_MARK_.test(String(v).normalize('NFKC').trim()));
function sumRowIdx_(values) {
  for (let r = 1; r < values.length; r++) if (isAddRow_(values[r]) || isSumRow_(values[r])) return r;
  return -1;
}
// 日別シートの値（見出し＋「集計」の上まで）。F があれば、集計の欄にうっかり付いたIDを消す
function dayValues_(sh, F) {
  const all = sh.getDataRange().getValues();
  const end = sumRowIdx_(all);
  if (end < 0) return all;
  if (F && F.iid != null) {
    const ids = [];
    for (let r = end; r < all.length; r++) if (/^i[0-9a-z]{6,}$/.test(str_(all[r][F.iid]))) ids.push(r + 1);
    if (ids.length) sh.getRangeList(ids.map(r => colLetter_(F.iid + 1) + r)).clearContent();
  }
  return all.slice(0, end);
}

function members_() { return memberMap_().names; }

function fields_(header) {
  const first = header.map(firstLine_);
  const find = names => {
    names = [].concat(names);
    for (const name of names) { const i = first.indexOf(name); if (i >= 0) return i; }
    for (const name of names) { const i = first.findIndex(h => h.indexOf(name) === 0); if (i >= 0) return i; }
    return null;
  };
  const F = {};
  Object.keys(FIELD_HEADERS).forEach(k => { F[k] = find(FIELD_HEADERS[k]); });
  F.m = {};
  members_().forEach(m => { const i = first.indexOf(m); F.m[m] = i < 0 ? null : i; });
  return F;
}

function itemKey_(place, circle, item) { return [place, circle, item].join('|'); }

// 頒布物の固定ID：空欄の行に採番する（人が入力する必要はない）
function newItemId_() { return 'i' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6); }
function ensureIds_(sh, F, values) {
  if (F.iid == null) return values;
  const missing = [];
  for (let r = 1; r < values.length; r++) {
    const has = str_(values[r][F.circle]) || str_(values[r][F.item]);
    if (has && !str_(values[r][F.iid])) missing.push(r);
  }
  if (!missing.length) return values;
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const col = sh.getRange(2, F.iid + 1, values.length - 1, 1);
    const cur = col.getValues();
    missing.forEach(r => { if (!str_(cur[r - 1][0])) cur[r - 1][0] = newItemId_(); values[r][F.iid] = cur[r - 1][0]; });
    col.setValues(cur);
  } finally {
    lock.releaseLock();
  }
  return values;
}

function getState_(day, me) {
  const ss = ss_();
  const days = daySheets_(ss);
  if (!day || days.indexOf(day) < 0) day = days[0];
  const sh = ss.getSheetByName(day);
  const F = fields_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]);
  const values = ensureIds_(sh, F, dayValues_(sh, F));
  const at = (v, k) => (F[k] == null ? '' : v[F[k]]);
  const links = readLinks_(sh, F, values.length, day);
  // 黄色の塗りつぶし＝シャッター（スプシの運用ルール）。種類が空のときに使う
  const bgs = F.place != null && values.length > 1 ? sh.getRange(2, F.place + 1, values.length - 1, 1).getBackgrounds() : [];
  // 混雑の記録（見出しが「混雑」で始まる列をすべて）
  const crowdCols = values[0].map((h, i) => ({ i, label: firstLine_(h) })).filter(c => c.label.indexOf('混雑') === 0);
  const items = [];
  for (let r = 1; r < values.length; r++) {
    const v = values[r];
    if (!str_(at(v, 'circle')) && !str_(at(v, 'item'))) continue;
    const req = {};
    members_().forEach(m => {
      if (F.m[m] != null) { const n = Number(v[F.m[m]]) || 0; if (n) req[m] = n; }
    });
    const place = str_(at(v, 'place')), circle = str_(at(v, 'circle')), item = str_(at(v, 'item'));
    items.push({
      row: r + 1, key: itemKey_(place, circle, item),
      place, circle, item,
      price: num_(at(v, 'price')), total: num_(at(v, 'total')),
      buyer: str_(at(v, 'buyer')), priority: str_(at(v, 'priority')), order: num_(at(v, 'order')),
      note: str_(at(v, 'note')), hall: str_(at(v, 'hall')) || hallFromPlace_(place),
      type: str_(at(v, 'type')) || (isYellow_(bgs[r - 1] && bgs[r - 1][0]) ? 'シャッター' : ''), req,
      crowd: crowdCols.map(c => ({ label: c.label.replace(/^混雑(対応)?(記録|状況)?/, '').replace(/[（）()]/g, '') || c.label, text: str_(v[c.i]) })).filter(c => c.text),
      status: str_(at(v, 'status')) || '未', actualPrice: num_(at(v, 'actualPrice')), qty: num_(at(v, 'qty')),
      transfer: str_(at(v, 'transfer')), start: iso_(at(v, 'start')), done: iso_(at(v, 'done')),
      updBy: str_(at(v, 'updBy')), updAt: iso_(at(v, 'updAt')), memo: str_(at(v, 'memo')),
      oshi: str_(at(v, 'oshi')).split(/\s+/).filter(Boolean),
      links: links[r + 1] || [],
      id: str_(at(v, 'iid')), alloc: parseAlloc_(at(v, 'alloc')),
    });
  }
  const mm = memberMap_();
  const role = mm.admin[me] ? 'admin' : 'member';
  return {
    day, days, members: mm.names, teams: teamsFor_(mm, day), items, isAdmin: role === 'admin',
    guides: getGuides_(ss, role),
    myOrder: getOrder_(ss, me, day),
    handover: getHandover_(ss, day),
    bank: getBank_(ss, day), bankBuffer: BANK_BUFFER,
    morning: role === 'admin' ? getMorning_(ss, day) : null,
    regs: role === 'admin' ? regList_() : null,
    bankTx: getBankTx_(ss, day, me, role === 'admin'),
    reports: getReports_(ss, day),
    wishes: getWishes_(ss, day),
    shutter: getShutter_(ss, day),
    wishDeadline: (wishDeadline_(day) || '') && wishDeadline_(day).toISOString(),
    log: recentLog_(ss, 40),
    latest: latestByMember_(ss, day, teamsFor_(mm, day)),
    tzWarn: role === 'admin' ? tzWarn_(ss) : '',
    serverTime: new Date().toISOString(), serverVersion: SERVER_VERSION,
  };
}

// 同期の軽量化：内容の指紋（hash）が画面の持っているもの（since）と同じなら、中身を送らない。
// スプシの読み込みは毎回するが、送る量（とスマホ側の描き直し）がほぼゼロになる
function stateReply_(me, req) {
  const st = getState_(req.day, me);
  const serverTime = st.serverTime;
  delete st.serverTime; // 毎回変わるので指紋に含めない
  const hash = stateHash_(Object.assign({ me }, st));
  if (req.since && req.since === hash) {
    return { ok: true, me, same: true, day: st.day, hash, serverTime, serverVersion: SERVER_VERSION };
  }
  return Object.assign({ ok: true, me }, st, { hash, serverTime });
}
function stateHash_(o) {
  const d = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(o), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(d).replace(/=+$/, '');
}

function recentLog_(ss, n) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - n + 1);
  return sh.getRange(start, 1, last - start + 1, LOG_HEADER.length).getValues().reverse().map(r => ({
    at: iso_(r[0]), day: str_(r[1]), op: str_(r[3]), label: str_(r[4]), member: str_(r[5]), text: str_(r[6]),
  }));
}

// みんなの「最後に買ったサークル」（完了・一部・完売・買わない）
// 当日ログが数千行になっても毎回の同期で読み直さないよう、日ごとの索引（スクリプトのプロパティ）を使う。
// 索引は操作を記録するたび（applyOps_）に更新。索引がないとき（GAS更新直後など）だけ、ログを後ろから読んで作り直す
const LATEST_OPS = ['done', 'partial', 'soldout', 'skip'];
// スプシを切り替えたとき（試作→本番）に前の索引を使わないよう、スプシのIDも鍵に入れる
const latestKey_ = day => 'LATEST|' + (PROP.getProperty('SPREADSHEET_ID') || '') + '|' + day;
// 索引をすべて消す（当日ログを手で直したとき・スプシを切り替えたとき。次の同期で作り直される）
function resetLatest() {
  Object.keys(PROP.getProperties()).filter(k => k.indexOf('LATEST|') === 0).forEach(k => PROP.deleteProperty(k));
  Logger.log('「最後に買ったサークル」の索引を消しました（次の同期でログから作り直します）');
}
function readLatest_(day) {
  const raw = PROP.getProperty(latestKey_(day));
  if (raw == null) return null;
  try { return JSON.parse(raw) || {}; } catch (e) { return null; }
}
function saveLatest_(day, idx) {
  try { PROP.setProperty(latestKey_(day), JSON.stringify(idx)); } catch (e) { /* 保存できなくてもログから作り直せる */ }
}
function latestEntry_(r) {
  return { at: iso_(r[0]), label: str_(r[4]), text: str_(r[6]), hall: str_(r[10]), place: str_(r[11]) };
}
// 当日ログを後ろから3,000行ずつ読み、その日の各メンバーの最後の完了を集める（全員そろうか先頭まで）
function scanLatest_(ss, day) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const found = {};
  if (!sh) return found;
  const names = members_();
  let end = sh.getLastRow();
  const CHUNK = 3000;
  while (end >= 2) {
    const start = Math.max(2, end - CHUNK + 1);
    const rows = sh.getRange(start, 1, end - start + 1, LOG_HEADER.length).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      const m = str_(r[5]);
      if (!m || found[m] || str_(r[1]) !== day || LATEST_OPS.indexOf(r[3]) < 0) continue;
      found[m] = latestEntry_(r);
    }
    if (names.every(n => found[n])) break;
    end = start - 1;
  }
  return found;
}
function latestByMember_(ss, day, teams) {
  let found = readLatest_(day);
  if (!found) {
    found = scanLatest_(ss, day);
    // 作り直した索引は、ほかの人が操作中でなければ保存（操作中なら、その操作が保存する）
    const lock = LockService.getScriptLock();
    if (lock.tryLock(0)) {
      try { if (!readLatest_(day)) saveLatest_(day, found); } finally { lock.releaseLock(); }
    }
  }
  return members_().map(m => Object.assign({ member: m, team: teams[m] || '' }, found[m] || { at: '' }))
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''));
}

/* ========== 購入先リンク ========== */

// 配置・サークル名・頒布物・備考のセルに付いたハイパーリンク（リンク挿入・HYPERLINK関数・URLの直書き）を集める
function readLinks_(sh, F, nRows, day) {
  const cache = CacheService.getScriptCache();
  const key = 'links_' + day;
  const c = cache.get(key);
  if (c) return JSON.parse(c);
  const out = {};
  if (nRows < 2) return out;
  // 並び順＝優先順位。お品書きの取り込みは、頒布物（C列）のリンク → サークル名（B列）→ 配置 → 備考の順に試す
  const cols = [['item', '頒布物'], ['circle', 'サークル'], ['place', '配置'], ['note', '備考']].filter(x => F[x[0]] != null);
  cols.forEach(([k, name]) => {
    const rng = sh.getRange(2, F[k] + 1, nRows - 1, 1);
    const rich = rng.getRichTextValues();
    const forms = rng.getFormulas();
    for (let i = 0; i < nRows - 1; i++) {
      const row = i + 2;
      const add = (url, label) => {
        if (!/^https?:\/\//i.test(url)) return;
        const list = out[row] = out[row] || [];
        if (!list.some(l => l.url === url)) list.push({ url, label: (label || name).trim().slice(0, 40) || name });
      };
      const f = forms[i][0];
      const m = f && f.match(/HYPERLINK\(\s*"([^"]+)"\s*(?:[,;]\s*"([^"]*)")?/i);
      if (m) add(m[1], m[2] || name);
      const rt = rich[i][0];
      if (rt) {
        rt.getRuns().forEach(run => { const u = run.getLinkUrl(); if (u) add(u, run.getText() || name); });
        (rt.getText().match(/https?:\/\/[^\s"'<>）)]+/g) || []).forEach(u => add(u, name));
      }
    }
  });
  try { cache.put(key, JSON.stringify(out), 120); } catch (e) {}
  return out;
}

