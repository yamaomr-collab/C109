// 画面のスクショ（GAS と Open-Meteo をモック）。使い方: node shoot.js
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = '/home/claude/c109', OUT = '/tmp/deck/shots';

const ME = 'やま';
const MEMBERS = ['やま', '銀閣', 'がが', '弟', 'カンタ', 'シキサカス', 'トム', '津野', 'じろ', 'あくあ', 'きつね'];
const DAY = '1日目_29日(火)', DAYS = ['1日目_29日(火)', '2日目_30日(水)', '3日目_31日(木)'];
const now = new Date();
const ago = m => new Date(Date.now() - m * 60000).toISOString();
let row = 2;
function it(o) {
  const r = row++;
  const base = { row: r, place: '', circle: '', item: '', price: 1000, total: 1, buyer: ME, priority: '', order: null, note: '', hall: '東123', type: '島',
    req: {}, crowd: [], status: '未', actualPrice: null, qty: null, transfer: '', start: '', done: '', updBy: '', updAt: '', memo: '', oshi: [], links: [], id: 'i' + r + 'abcdef', alloc: null };
  const x = Object.assign(base, o);
  x.key = [x.place, x.circle, x.item].join('|');
  x.total = Object.values(x.req).reduce((a, b) => a + b, 0) || x.total;
  return x;
}
const items = [
  it({ place: '東A01ab', circle: 'ほしぞら工房', item: '新刊セット', price: 2000, type: 'シャッター', buyer: ME, req: { やま: 1, 銀閣: 1 }, priority: 'S', order: 1,
    crowd: [{ label: 'C108', text: '【初手必須】10:20に外列・11時半前に完売' }], links: [{ label: 'BOOTH', url: 'https://example.com' }] }),
  it({ place: '東ア22ab', circle: 'しろくま堂', item: '新刊「冬の本」', price: 1000, type: '壁', buyer: ME, req: { やま: 1, がが: 1 }, priority: 'A', order: 2,
    crowd: [{ label: 'C108', text: '【少し並ぶ】15〜30分' }] }),
  it({ place: '東キ25b', circle: 'こもれび舎', item: 'アクリルスタンド', price: 1500, buyer: ME, req: { トム: 1 }, priority: 'A', status: '購入済', qty: 1, done: ago(25), updBy: ME }),
  it({ place: '東ク33ab', circle: 'みなと書房', item: '既刊セット', price: 3000, buyer: ME, req: { 津野: 1 }, priority: 'B', start: ago(6) }),
  it({ place: '東モ55a', circle: 'ゆうやけ通信', item: '新刊', price: 500, buyer: ME, req: { きつね: 2 }, priority: 'B', status: '完売', qty: 0, done: ago(40), updBy: ME }),
  it({ place: '東フ10a', circle: 'あおぞらラボ', item: 'ポストカードセット', price: 0, buyer: ME, req: { やま: 1 } }),
  it({ place: '西あ26ab', circle: 'きのこ亭', item: '新刊', price: 1000, hall: '西', buyer: '銀閣', req: { やま: 1, 弟: 1 }, priority: 'A' }),
  it({ place: '西ほ17a', circle: 'ねこまど', item: 'タペストリー', price: 4000, hall: '西', type: '壁', buyer: '銀閣', req: { やま: 1 }, priority: 'B', status: '購入済', qty: 1, done: ago(12), updBy: '銀閣' }),
  it({ place: '南a14a', circle: 'ひだまり印刷', item: '新刊', price: 800, hall: '南', buyer: 'がが', req: { やま: 1, カンタ: 1 } }),
  it({ place: '南t41b', circle: 'つきみ屋', item: '新刊・既刊', price: 1200, hall: '南', buyer: 'がが', req: { じろ: 1 }, status: '一部', qty: 1, alloc: { じろ: 1 }, done: ago(8) }),
  it({ place: '東ヨ34a', circle: 'そらいろ', item: '新刊', price: 700, hall: '東7', buyer: 'トム', req: { あくあ: 1 } }),
  it({ place: '東ム27a', circle: 'はるかぜ', item: 'グッズセット', price: 2500, hall: '東7', type: '壁', buyer: 'トム', req: { やま: 1 }, status: '購入済', qty: 1, done: ago(30) }),
  it({ place: '企業1343', circle: 'サンプル出版', item: '限定ショッパー', price: 3500, hall: '東123', type: '企業', buyer: '津野', req: { 銀閣: 1 } }),
];
global.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) };
const DEFAULT_GUIDES = (0, eval)(fs.readFileSync(path.join(ROOT, 'Code.gs'), 'utf8') + ';DEFAULT_GUIDES');
const guides = DEFAULT_GUIDES.map(r => ({ order: r[0], icon: r[1], title: r[2], audience: r[3], body: r[4], updatedBy: '', updatedAt: '' }));
const teams = { やま: 'A', 銀閣: 'A', がが: 'B', トム: 'B', 津野: 'A' };
function state(isAdmin) {
  return {
    ok: true, me: ME, day: DAY, days: DAYS, members: MEMBERS, teams, items: JSON.parse(JSON.stringify(items)), isAdmin,
    guides, myOrder: [], handover: {}, bank: { やま: { need: 9000, total: 15000, at: ago(200) } }, bankBuffer: 2000,
    morning: isAdmin ? { rows: MEMBERS.map((n, i) => ({ row: i + 2, name: n, kanpa: i % 3 ? 0 : 500, pass: ['やま①', 'やま②', '銀閣①', ''][i % 4], done: i < 6, at: i < 6 ? ago(300 - i * 5) : '', by: '銀閣', memo: '', order: i })),
      passTypes: ['やま①', 'やま②', '銀閣①', '◆一般', '☆スタッフ'], passSharedOk: false, wallet: { total: 5500, today: 3000, recent: [] } } : null,
    regs: isAdmin ? { pending: [], unlinked: [] } : null,
    bankTx: [], reports: { 銀閣: { done: { at: ago(5), eta: ago(-15) } }, がが: { wake: { at: ago(400) } } },
    wishes: [], shutter: [], wishDeadline: new Date(Date.now() + 86400000).toISOString(),
    log: [
      { at: ago(8), day: DAY, op: 'partial', label: '南t41b つきみ屋 新刊・既刊', member: 'がが', text: '一部だけ購入（1点）' },
      { at: ago(12), day: DAY, op: 'done', label: '西ほ17a ねこまど タペストリー', member: '銀閣', text: '購入完了' },
      { at: ago(25), day: DAY, op: 'done', label: '東キ25b こもれび舎 アクリルスタンド', member: ME, text: '購入完了' },
      { at: ago(30), day: DAY, op: 'done', label: '東ム27a はるかぜ グッズセット', member: 'トム', text: '購入完了' },
      { at: ago(40), day: DAY, op: 'soldout', label: '東モ55a ゆうやけ通信 新刊', member: ME, text: '完売' },
    ],
    latest: MEMBERS.slice(0, 6).map((m, i) => ({ member: m, team: teams[m] || '', at: ago(5 + i * 7), place: ['東キ25b', '西ほ17a', '南t41b', '', '', '東ム27a'][i], hall: ['東123', '西', '南', '', '', '東7'][i], circle: '', left: 3 - (i % 3) })),
    tzWarn: '', serverTime: new Date().toISOString(), serverVersion: '1.4', hash: 'h' + Date.now(),
  };
}
function weather() {
  const d0 = new Date(); const daily = { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_probability_max: [], wind_speed_10m_max: [] };
  const hourly = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], apparent_temperature: [] };
  for (let i = 0; i < 16; i++) {
    const d = new Date(d0.getTime() + i * 86400000); const s = d.toISOString().slice(0, 10);
    daily.time.push(s); daily.weather_code.push([1, 2, 3, 61][i % 4]); daily.temperature_2m_max.push(11 + (i % 3)); daily.temperature_2m_min.push(4 + (i % 2));
    daily.precipitation_probability_max.push([10, 20, 40, 70][i % 4]); daily.wind_speed_10m_max.push(12 + i % 5);
    for (let h = 0; h < 24; h++) { hourly.time.push(`${s}T${String(h).padStart(2, '0')}:00`); hourly.temperature_2m.push(5 + Math.round(6 * Math.sin((h - 6) / 24 * Math.PI))); hourly.weather_code.push([1, 2, 3][h % 3]); hourly.precipitation_probability.push((h * 3) % 40); hourly.apparent_temperature.push(2 + Math.round(5 * Math.sin((h - 6) / 24 * Math.PI))); }
  }
  return { daily, hourly };
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/' || p === '/C109/') p = '/index.html';
  p = p.replace(/^\/C109/, '');
  const f = path.join(ROOT, p);
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  const ext = path.extname(f); res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/json' }[ext] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise(r => server.listen(8765, r));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  async function newPage(opts = {}) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });
    await ctx.route(/script\.google\.com/, async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      const j = body.action === 'state' ? state(!!opts.admin) : { ok: true, me: ME, results: [], applied: [] };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    });
    await ctx.route(/open-meteo\.com/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(weather()) }));
    await ctx.route(/googleusercontent|drive\.google|discord/, r => r.fulfill({ status: 404, body: '' }));
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('PAGEERR', e.message));
    if (opts.loggedIn !== false) {
      await page.addInitScript(() => { localStorage.setItem('cm_token', JSON.stringify('dummy')); localStorage.setItem('cm_exp', JSON.stringify(Date.now() + 20 * 86400000)); localStorage.setItem('cm_theme', JSON.stringify(window.__theme || 'dark')); });
    }
    await page.goto('http://localhost:8765/index.html');
    await page.waitForTimeout(900);
    return page;
  }
  const shot = async (page, name, full) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: !!full }); console.log('shot', name); };
  const go = async (page, ph, v) => { await page.evaluate(([ph, v]) => { setPhase(ph); setView(v); }, [ph, v]); await page.waitForTimeout(400); };

  // ログイン画面
  let p = await newPage({ loggedIn: false }); await shot(p, '00_login'); await p.context().close();

  p = await newPage();
  await go(p, 'pre', 'weather'); await p.waitForTimeout(600); await shot(p, '10_pre_weather');
  await go(p, 'pre', 'req'); await shot(p, '11_pre_req');
  await go(p, 'pre', 'all'); await shot(p, '12_pre_all');
  await go(p, 'pre', 'mine'); await shot(p, '13_pre_mine');
  await go(p, 'pre', 'guide'); await shot(p, '14_pre_guide');
  await p.evaluate(() => openCsvImport()); await shot(p, '15_csv');
  await p.evaluate(() => { closeSheet(); csvImp = null; });
  await p.evaluate(() => openLook()); await shot(p, '16_look'); await p.evaluate(() => closeSheet());

  await go(p, 'morning', 'rollcall'); await shot(p, '20_morning_rollcall');
  await go(p, 'morning', 'money'); await shot(p, '21_morning_money');

  await go(p, 'during', 'mine'); await shot(p, '30_during_mine');
  await p.evaluate(() => tapCard(3)); await shot(p, '31_detail');
  await p.evaluate(() => closeSheet());
  await go(p, 'during', 'all'); await shot(p, '32_during_all');
  await go(p, 'during', 'people'); await shot(p, '33_people');
  await go(p, 'during', 'log'); await shot(p, '34_log');

  await go(p, 'after', 'check'); await shot(p, '40_after_check');
  await go(p, 'after', 'handover'); await shot(p, '41_after_handover');
  await go(p, 'after', 'settle'); await shot(p, '42_after_settle');
  await p.context().close();

  p = await newPage({ admin: true });
  await go(p, 'morning', 'desk'); await shot(p, '50_admin_desk');
  await go(p, 'pre', 'all'); await shot(p, '51_admin_all');
  await p.context().close();

  await browser.close(); server.close();
})();
