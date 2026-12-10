// 画面ファイルとお品書き画像をスマホに保存して、圏外でも開けるようにする
// 中身を更新するたびに番号を上げる（スマホに古い画面を残さないため）。表示用の版（v1.3）とは別
const CACHE = 'comike-proto-v54';
const IMG_CACHE = 'comike-oshi-v1';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', './index.html', './manifest.webmanifest', './icons/apple-touch-icon.png', './icons/icon-192.png', './map-data.js'])));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== IMG_CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // お品書き画像（Googleドライブ）は一度見たら端末に保存
  if (req.destination === 'image' && /(^|\.)drive\.google\.com$|googleusercontent\.com$/.test(url.hostname)) {
    e.respondWith(caches.open(IMG_CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const r = await fetch(req); c.put(req, r.clone()); return r; } catch (err) { return hit || Response.error(); }
    }));
    return;
  }

  if (url.origin !== location.origin) return; // GASへの通信には触らない
  if (url.pathname.endsWith('/sw.js')) return;   // 版の確認は必ずネットから

  // 画面本体（index.html）はネット優先。4秒で返ってこなければ／圏外なら保存済みを使う
  // （iPhoneのホーム画面アプリで古い画面が残り続けないように）
  if (req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match('./index.html');
      const net = fetch(req, { cache: 'no-store' }).then(r => { if (r.ok) c.put('./index.html', r.clone()); return r; });
      const timeout = new Promise(res => setTimeout(() => res(null), 4000));
      try {
        const r = await Promise.race([net, timeout]);
        return r || hit || await net;
      } catch (err) { return hit || Response.error(); }
    }));
    return;
  }

  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
