/* ========== お品書き画像 ========== */

function oshiFolder_() {
  const folderId = PROP.getProperty('OSHI_FOLDER_ID');
  let folder;
  try { folder = folderId ? DriveApp.getFolderById(folderId) : null; } catch (e) { folder = null; }
  if (!folder) { folder = DriveApp.createFolder('C109_お品書き'); PROP.setProperty('OSHI_FOLDER_ID', folder.getId()); }
  return folder;
}

// 画像をドライブに保存し、アプリで表示できるURLを返す
function saveOshiBlob_(blob, day, v, F) {
  const name = `${day}_${str_(v[F.place])}_${str_(v[F.circle])}_${Date.now()}`.replace(/[\\/:*?"<>|]/g, '_');
  blob.setName(name);
  const file = oshiFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1600';
}

function appendOshi_(ss, ctx, row, v, urls, member, how) {
  const cur = str_(v[ctx.F.oshi]);
  const all = (cur ? cur.split(/\s+/) : []).concat(urls);
  writeResult_(ctx, row, v, { oshi: all.join('\n'), updBy: member, updAt: new Date() });
  ss.getSheetByName(LOG_SHEET).appendRow([new Date(), ctx.sh.getName(), row, 'oshi',
    `${str_(v[ctx.F.place])} ${str_(v[ctx.F.circle])}`, member, how, '', '', 'up_' + Date.now(),
    str_(v[ctx.F.hall]), str_(v[ctx.F.place])]);
}

function uploadOshi_(member, req) {
  const m = String(req.dataUrl || '').match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) throw new Error('画像データが不正です');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    const v = readRow_(ctx, req);
    const url = saveOshiBlob_(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], 'x.jpg'), req.day, v, ctx.F);
    appendOshi_(ss, ctx, Number(req.row), v, [url], member, 'お品書きを追加');
    return { url };
  } finally {
    lock.releaseLock();
  }
}

/* ========== お品書きの自動取得（リンクから） ========== */
// X(Twitter)の投稿は非公式の中継サービス（fxtwitter / vxtwitter）経由で画像を探す。
// それ以外のサイトはページの代表画像（og:image）を使う。取れなかったら何もしない（手動で追加）。

const OSHI_FETCH_SHEET = 'お品書き取得';
const UA = 'Mozilla/5.0 (compatible; C109-oshinagaki/1.0)';

function tweetId_(url) {
  const m = String(url).match(/^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/i);
  return m ? m[1] : null;
}

// リンクから画像URLの候補を探す
function findImageUrls_(url) {
  const id = tweetId_(url);
  if (id) {
    const tries = [
      () => {
        const r = UrlFetchApp.fetch('https://api.fxtwitter.com/status/' + id, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
        if (r.getResponseCode() !== 200) return [];
        const t = JSON.parse(r.getContentText()).tweet || {};
        return ((t.media && t.media.photos) || []).map(p => p.url);
      },
      () => {
        const r = UrlFetchApp.fetch('https://api.vxtwitter.com/Twitter/status/' + id, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
        if (r.getResponseCode() !== 200) return [];
        const t = JSON.parse(r.getContentText());
        return (t.media_extended || []).filter(m => m.type === 'image').map(m => m.url)
          .concat((t.mediaURLs || []).filter(u => /\.(jpe?g|png|webp)/i.test(u)));
      },
    ];
    for (const f of tries) {
      try { const u = f(); if (u.length) return { urls: [...new Set(u)].slice(0, 4), via: 'X' }; } catch (e) {}
    }
    return { urls: [], via: 'X', reason: 'Xの投稿から画像を取れませんでした' };
  }
  if (/^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\//i.test(url)) return { urls: [], reason: 'Xの投稿URLではありません（プロフィール等）' };
  if (/^https?:\/\/([^/]+\.)?circle\.ms\//i.test(url)) return { urls: [], reason: 'コミケWebカタログのページからは取り込みません' };
  try {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': UA } });
    if (r.getResponseCode() !== 200) return { urls: [], reason: 'ページを開けませんでした(' + r.getResponseCode() + ')' };
    const html = r.getContentText().slice(0, 300000);
    const m = html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i);
    if (!m) return { urls: [], reason: '代表画像が見つかりませんでした' };
    const img = m[1].replace(/&amp;/g, '&');
    if (isGenericImage_(img)) return { urls: [], reason: '代表画像がサイト共通のロゴでした' };
    return { urls: [img], via: 'ページ' };
  } catch (e) {
    return { urls: [], reason: 'ページを開けませんでした' };
  }
}

// サイト共通のロゴ・既定画像（お品書きではないもの）
function isGenericImage_(url) {
  return /s\.pximg\.net\/(www|common)\//i.test(url)          // pixiv のロゴ（ユーザーページなど）
    || /circle\.ms\//i.test(url)                               // コミケWebカタログ
    || /(^|[\/_-])(logo|favicon|apple-touch-icon|default[_-]?ogp?|ogp[_-]?default|noimage|no_image)[^\/]*\.(png|jpe?g|gif|webp|svg)/i.test(url);
}

function downloadImage_(url) {
  if (/pbs\.twimg\.com/.test(url) && !/name=/.test(url)) url += (url.indexOf('?') < 0 ? '?' : '&') + 'name=large';
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': UA } });
  if (r.getResponseCode() !== 200) return null;
  const blob = r.getBlob();
  if (!/^image\//.test(blob.getContentType() || '')) return null;
  if (blob.getBytes().length > 15 * 1024 * 1024) return null;
  return blob;
}

// 1行分を取り込む。戻り値 { added: 枚数, reason }
function fetchOshiForRow_(ss, ctx, row, member, pasted) {
  const v = ctx.sh.getRange(row, 1, 1, ctx.sh.getLastColumn()).getValues()[0];
  // アプリで貼り付けたURLがあればそれを優先、なければスプシのリンク
  const links = pasted ? [pasted] : (readLinks_(ctx.sh, ctx.F, ctx.sh.getLastRow(), ctx.sh.getName())[row] || []).map(l => l.url);
  if (!links.length) return { added: 0, reason: 'リンクがありません' };
  const have = str_(v[ctx.F.oshi]);
  const saved = [];
  let reason = '';
  for (const link of links) {
    const found = findImageUrls_(link);
    if (!found.urls.length) { reason = found.reason || reason; continue; }
    for (const u of found.urls) {
      if (have.indexOf(u) >= 0) continue;
      const blob = downloadImage_(u);
      if (blob) saved.push(saveOshiBlob_(blob, ctx.sh.getName(), v, ctx.F));
    }
    if (saved.length) break; // 最初に取れたリンクで十分
  }
  if (saved.length) appendOshi_(ss, ctx, row, v, saved, member, `リンクからお品書きを取得（${saved.length}枚）`);
  logFetch_(ss, ctx.sh.getName(), row, str_(v[ctx.F.circle]), links[0], saved.length ? `取得 ${saved.length}枚` : (reason || '画像なし'));
  return { added: saved.length, reason };
}

function logFetch_(ss, day, row, circle, link, result) {
  let sh = ss.getSheetByName(OSHI_FETCH_SHEET);
  if (!sh) { sh = newSheet_(ss, OSHI_FETCH_SHEET); sh.getRange(1, 1, 1, 6).setValues([['日時', '日', '行', 'サークル', 'リンク', '結果']]).setFontWeight('bold'); }
  sh.appendRow([new Date(), day, row, circle, link, result]);
}

// アプリの「リンクから取り込む」ボタン
function fetchOshiAction_(member, req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const ctx = dayCtx_(ss, {}, req.day);
    readRow_(ctx, req); // 行ずれチェック
    const pasted = String(req.url || '').trim();
    if (pasted && !/^https?:\/\//i.test(pasted)) throw new Error('URLの形が正しくありません');
    return fetchOshiForRow_(ss, ctx, Number(req.row), member, pasted || null);
  } finally {
    lock.releaseLock();
  }
}

// まとめて取り込む：リンクがあってお品書きが空の行を対象（定期実行用）。一度試した行は6時間あけて再挑戦
function autoFetchOshi() {
  const start = Date.now();
  const ss = ss_();
  const tried = {};
  const log = ss.getSheetByName(OSHI_FETCH_SHEET);
  if (log) log.getDataRange().getValues().slice(1).forEach(r => { tried[r[1] + '|' + r[2]] = r[0]; });
  let done = 0;
  for (const day of daySheets_(ss)) {
    const ctx = dayCtx_(ss, {}, day);
    const values = ctx.sh.getDataRange().getValues();
    const links = readLinks_(ctx.sh, ctx.F, values.length, day);
    for (let r = 1; r < values.length; r++) {
      if (Date.now() - start > 4.5 * 60 * 1000) return Logger.log(`時間切れで中断（${done}行処理）。次回の実行で続きから`);
      const row = r + 1;
      if (!links[row] || str_(values[r][ctx.F.oshi])) continue;
      const t = tried[day + '|' + row];
      if (t instanceof Date && Date.now() - t < 6 * 3600 * 1000) continue;
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { fetchOshiForRow_(ss, ctx, row, '自動取得'); } catch (e) { logFetch_(ss, day, row, '', '', 'エラー: ' + e.message); }
      finally { lock.releaseLock(); }
      done++;
    }
  }
  Logger.log(`お品書きの自動取得が終わりました（${done}行を処理）`);
}

// 幹部がアプリから：指定日の「リンクはあるのにお品書きが空」の行をまとめて取り込む（約4分で打ち切り）
function fetchOshiDay_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('一括取り込みは幹部のみできます');
  const start = Date.now();
  const ss = ss_();
  const ctx = dayCtx_(ss, {}, req.day);
  const values = ctx.sh.getDataRange().getValues();
  const links = readLinks_(ctx.sh, ctx.F, values.length, req.day);
  let tried = 0, added = 0, rest = 0;
  for (let r = 1; r < values.length; r++) {
    const row = r + 1;
    if (!links[row] || str_(values[r][ctx.F.oshi])) continue;
    if (Date.now() - start > 4 * 60 * 1000) { rest++; continue; }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try { const res = fetchOshiForRow_(ss, ctx, row, member); tried++; if (res.added) added++; }
    catch (e) { tried++; }
    finally { lock.releaseLock(); }
  }
  return { tried, added, rest };
}

// 共通ロゴの掃除：同じ画像（中身が同じ）が3つ以上のサークルに入っていたらロゴとみなして外し、ドライブからも削除
function cleanGenericOshi_(member) {
  if (member && !memberMap_().admin[member]) throw new Error('掃除は幹部のみできます');
  const start = Date.now();
  const ss = ss_();
  const entries = []; // { day, row, url, id }
  daySheets_(ss).forEach(day => {
    const ctx = dayCtx_(ss, {}, day);
    const vals = ctx.sh.getDataRange().getValues();
    for (let r = 1; r < vals.length; r++) {
      str_(vals[r][ctx.F.oshi]).split(/\s+/).filter(Boolean).forEach(url => {
        const m = url.match(/[?&]id=([\w-]+)/);
        if (m) entries.push({ day, row: r + 1, url, id: m[1], circle: str_(vals[r][ctx.F.circle]) });
      });
    }
  });
  const byHash = {};
  let checked = 0;
  for (const e of entries) {
    if (Date.now() - start > 4.5 * 60 * 1000) break;
    try {
      const bytes = DriveApp.getFileById(e.id).getBlob().getBytes();
      e.hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes));
      (byHash[e.hash] = byHash[e.hash] || []).push(e);
      checked++;
    } catch (err) { /* 消えたファイルは無視 */ }
  }
  const bad = new Set();
  Object.values(byHash).forEach(list => {
    if (new Set(list.map(x => x.day + '|' + x.circle)).size >= 3) list.forEach(x => bad.add(x.url));
  });
  if (!bad.size) return { checked, removed: 0, total: entries.length };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    daySheets_(ss).forEach(day => {
      const ctx = dayCtx_(ss, {}, day);
      const rng = ctx.sh.getRange(2, ctx.F.oshi + 1, Math.max(1, ctx.sh.getLastRow() - 1), 1);
      const vals = rng.getValues();
      let changed = false;
      const out = vals.map(r => {
        const urls = str_(r[0]).split(/\s+/).filter(Boolean);
        const keep = urls.filter(u => !bad.has(u));
        if (keep.length !== urls.length) changed = true;
        return [keep.join('\n')];
      });
      if (changed) rng.setValues(out);
    });
  } finally {
    lock.releaseLock();
  }
  entries.filter(e => bad.has(e.url)).forEach(e => { try { DriveApp.getFileById(e.id).setTrashed(true); } catch (err) {} });
  return { checked, removed: bad.size, total: entries.length };
}
function cleanGenericOshi() { Logger.log(JSON.stringify(cleanGenericOshi_(null))); }

// 1時間ごとに autoFetchOshi を動かす（1回だけ実行）
function setupAutoFetchTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'autoFetchOshi').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('autoFetchOshi').timeBased().everyHours(1).create();
  Logger.log('1時間ごとの自動取得を設定しました');
}

