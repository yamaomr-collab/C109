// フォロー・ひとことの GAS モックテスト（Code.gs を vm で読み、スプシを差し替える）
// 使い方: node tools/test/follow.test.js（Code.gs を作り直してから）
const fs = require('fs'), vm = require('vm');
const CODE = fs.readFileSync(require('path').join(__dirname, '../../Code.gs'), 'utf8');

function makeSheet(name, rows) {
  const data = rows.map(r => r.slice());
  const sh = {
    name, data,
    getLastRow: () => data.length,
    getLastColumn: () => Math.max(...data.map(r => r.length)),
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues: () => { const out = []; for (let i = 0; i < nr; i++) { const row = data[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] ?? '')); } return out; },
        getValue: () => (data[r - 1] || [])[c - 1] ?? '',
        setValues: vals => { vals.forEach((row, i) => { const t = data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((v, j) => { t[c - 1 + j] = v; }); }); const ret = { setFontWeight: () => ret, setBackground: () => ret }; return ret; },
        setValue: v => { const t = data[r - 1] = data[r - 1] || []; t[c - 1] = v; const ret = { setFontWeight: () => ret, setBackground: () => ret }; return ret; },
        getBackgrounds: () => Array.from({ length: nr }, () => Array(nc).fill('#ffffff')),
      };
    },
    getDataRange() { return this.getRange(1, 1, data.length, this.getLastColumn()); },
    appendRow: r => data.push(r),
    setFrozenRows() {},
  };
  return sh;
}

const MEMBERS = ['やま', 'がが', 'じろ', 'つの'];
const HEAD = ['配置', 'サークル名', '頒布物', '価格', ...MEMBERS, '合計', '当日買う人', '状況', '実際の価格', '購入数', '移行先', '並び始め', '完了時刻', '更新者', '更新時刻', 'メモ', 'お品書き', '内訳', 'ID'];
const DAY = '1日目_29日(火)';
const day = makeSheet(DAY, [HEAD,
  ['東A01a', 'ほしぞら', '新刊', 1000, 1, 1, 1, 0, 3, 'がが', '未', '', '', '', '', '', '', '', '', '', '', 'iaaaaaa1'],
  ['行を10追加', '', ''],
]);
const log = makeSheet('当日ログ', [['時刻', '日', '行', '操作', '対象', '名前', '内容', '待ち', '並び', 'ID', 'ホール', '配置']]);
const sheets = { [DAY]: day, '当日ログ': log };
const props = {};
const notices = [];
const ctx = {
  console, Date, JSON, Math, Object, Array, String, Number, Set, Map, RegExp, Error,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
  SpreadsheetApp: { flush() {} },
  Utilities: { formatDate: (d) => d.toISOString().slice(11, 16) },
};
vm.createContext(ctx);
vm.runInContext(CODE, ctx);
const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n, [])) };
ctx.ss_ = () => ss;
ctx.memberMap_ = () => ({ names: MEMBERS, admin: { やま: true }, byId: {}, byName: {}, team: {}, teamDay: {}, passDay: {} });
ctx.sendNotice_ = n => notices.push(n);
ctx.newSheet_ = (s, n) => (sheets[n] = makeSheet(n, []));

const F = ctx.fields_(HEAD);
const row = () => day.data[1];
const col = k => row()[F[k]];
let n = 0;
const T = new Date('2026-12-29T11:00:00+09:00').getTime();
const op = (member, o) => {
  const r = vm.runInContext('applyOps_', ctx)(member, [Object.assign({ id: 'op' + (++n), day: DAY, row: 2, iid: 'iaaaaaa1', circle: 'ほしぞら', item: '新刊', at: new Date(T + n * 60000).toISOString() }, o)]);
  return r.results[0];
};
const check = (name, cond) => { console.log((cond ? 'OK  ' : 'NG  ') + name); if (!cond) process.exitCode = 1; };

let r = op('がが', { type: 'partial', qty: 1, alloc: { やま: 1 }, follow: true });
check('一部＋フォロー募集', r.ok && col('status') === '一部' && col('qty') === 1 && col('memo') === '【フォロー募集】');
check('一部の通知に募集が入る', notices.some(x => /フォロー募集中/.test(x.text || '')));
r = op('じろ', { type: 'follow' });
check('じろがフォロー', r.ok && col('memo') === '【フォロー中:じろ】');
r = op('つの', { type: 'follow' });
check('つのは弾かれる', !r.ok && /じろ さんが向かっています/.test(r.error));
r = op('じろ', { type: 'followbuy', add: 3 });
check('残りより多いと弾かれる', !r.ok && /残り/.test(r.error));
r = op('じろ', { type: 'followbuy', add: 1 });
check('1点買い足し → まだ一部・また募集', r.ok && col('status') === '一部' && col('qty') === 2 && col('memo') === '【フォロー募集】' && col('alloc') === '{"やま":1}');
r = op('つの', { type: 'follow' });
r = op('つの', { type: 'unfollow' });
check('やめると募集に戻る', r.ok && col('memo') === '【フォロー募集】');
r = op('つの', { type: 'follow' });
r = op('つの', { type: 'followbuy', add: 1, price: 1200 });
check('全部そろうと購入済・印が消える・内訳クリア', r.ok && col('status') === '購入済' && col('qty') === 3 && col('memo') === '' && col('alloc') === '' && col('actualPrice') === 1200);
r = op('つの', { type: 'follow' });
check('購入済にはフォローできない', !r.ok && /一部/.test(r.error));
// 終了とメモの保持
op('がが', { type: 'reset' });
op('がが', { type: 'memo', memo: '机の右側' });
op('がが', { type: 'partial', qty: 1, alloc: {}, follow: true });
check('既存のメモを残して印を付ける', col('memo') === '【フォロー募集】机の右側');
r = op('やま', { type: 'followend', memo: '完売' });
check('フォロー終了', r.ok && col('status') === '一部' && col('memo') === '机の右側（フォロー終了：完売）');
check('依頼者にDM', notices.some(x => x.kind === 'dm' && x.to === 'がが' && /これ以上買い足せません/.test(x.text)));
op('がが', { type: 'followopen' });
check('あとから募集', col('memo') === '【フォロー募集】机の右側（フォロー終了：完売）');
op('がが', { type: 'done' });
check('購入完了で印が外れる', col('status') === '購入済' && !/フォロー/.test(col('memo').slice(0, 6)));
// 索引（イマココ）に買い足しが入る
const latest = JSON.parse(Object.entries(props).find(([k]) => k.startsWith('LATEST'))[1]);
check('イマココの索引に買い足し（つの）', latest['つの'] && /買い足し/.test(latest['つの'].text));
// ひとこと
vm.runInContext('applyOps_', ctx)('じろ', [{ id: 's1', day: DAY, type: 'report', kind: 'say', text: '🆘 応援ほしい', at: new Date(T).toISOString() }]);
vm.runInContext('applyOps_', ctx)('つの', [{ id: 's2', day: DAY, type: 'report', kind: 'say', text: '☕ 休憩中', at: new Date(T).toISOString() }]);
vm.runInContext('applyOps_', ctx)('つの', [{ id: 's3', day: DAY, type: 'report', kind: 'say', text: '', at: new Date(T + 1000).toISOString() }]);
const reps = vm.runInContext('getReports_', ctx)(ss, DAY);
check('ひとこと（じろ）', reps['じろ'] && reps['じろ'].say.text === '🆘 応援ほしい');
check('ひとことを消す（つの）', !reps['つの'] || !reps['つの'].say);
check('🆘 はチャンネルに流れる', notices.some(x => x.kind === 'channel' && /応援ほしい（じろ/.test(x.text)));
check('戻り報告シートに見出し「ひとこと」', sheets['戻り報告'].data[0][6] === 'ひとこと');
