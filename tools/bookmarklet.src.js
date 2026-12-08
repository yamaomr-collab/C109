(function () {
  var APP = 'https://yamaomr-collab.github.io/C109/', ORIGIN = 'https://yamaomr-collab.github.io';
  var imgs = Array.prototype.slice.call(document.images).filter(function (i) {
    return i.complete && i.naturalWidth >= 250 && i.naturalHeight >= 250 && !/logo|icon|banner|btn|button|sprite/i.test(i.src);
  }).sort(function (a, b) { return b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight; }).slice(0, 4);
  if (!imgs.length) { alert('このページで大きい画像が見つかりませんでした。お品書きが表示されているページで押してください'); return; }
  var w = window.open(APP + '?import=1', 'honkumi');
  var ready = false, data = null;
  function send() {
    if (ready && data && w) w.postMessage({ type: 'honkumi-oshi', title: document.title, url: location.href, text: (document.body.innerText || '').slice(0, 4000), images: data }, ORIGIN);
  }
  window.addEventListener('message', function (e) {
    if (e.origin === ORIGIN && e.data && e.data.type === 'honkumi-ready') { ready = true; send(); }
  });
  function shrink(src, sw, sh) {
    var sc = Math.min(1, 1600 / Math.max(sw, sh));
    var c = document.createElement('canvas');
    c.width = Math.round(sw * sc); c.height = Math.round(sh * sc);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85);
  }
  function direct(img) { try { return shrink(img, img.naturalWidth, img.naturalHeight); } catch (e) { return null; } }
  function one(img) {
    return fetch(img.currentSrc || img.src, { credentials: 'include' })
      .then(function (r) { if (!r.ok) throw 0; return r.blob(); })
      .then(function (b) { return createImageBitmap(b); })
      .then(function (bm) { return shrink(bm, bm.width, bm.height); })
      .catch(function () { return direct(img); });
  }
  Promise.all(imgs.map(one)).then(function (list) {
    data = list.filter(Boolean);
    if (!data.length) { alert('画像を読み込めませんでした（このページの画像は外から取り出せない形式でした）'); if (w) w.close(); return; }
    send();
  });
})();
