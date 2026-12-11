/* ========== Webアプリ：書き込み（状況・価格・数量・移行など） ========== */

function applyOps_(member, ops) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const results = [];
  const notices = [];
  try {
    const ss = ss_();
    const cache = CacheService.getScriptCache();
    const logSh = ss.getSheetByName(LOG_SHEET);
    const ctxs = {};
    let ledger = null; // 当日ログの操作ID（キャッシュが切れたときの台帳）
    const latest = {};  // 日 → みんなの最後の完了（索引。最後にまとめて保存）
    const seen = id => {
      if (cache.get('op_' + id)) return true;
      if (!ledger) {
        const last = logSh.getLastRow();
        const start = Math.max(2, last - 8000);
        ledger = new Set(last >= 2 ? logSh.getRange(start, 10, last - start + 1, 1).getValues().map(r => str_(r[0])) : []);
      }
      return ledger.has(String(id));
    };
    ops.forEach(op => {
      if (!op || !op.id) return;
      if (seen(op.id)) { results.push({ id: op.id, ok: true, dup: true }); return; }
      try {
        if (op.type === 'reorder') {
          saveOrder_(ss, member, op.day, op.keys);
        } else if (op.type === 'handover') {
          setHandover_(ss, member, op);
        } else if (op.type === 'shutter') {
          setShutter_(ss, member, op).forEach(n => notices.push(n));
        } else if (op.type === 'report') {
          setReport_(ss, member, op).forEach(n => notices.push(n));
        } else if (op.type === 'morning' || op.type === 'wallet') {
          if (!memberMap_().admin[member]) throw new Error('受付・財布は幹部のみ操作できます');
          if (op.type === 'morning') setMorning_(ss, member, op); else addWallet_(ss, member, op);
        } else {
          const r = applyOne_(ss, ctxs, logSh, member, op);
          const logRow = [new Date(), op.day, op.row, op.type, r.label, member, r.logText,
            r.wait == null ? '' : r.wait, r.queue == null ? '' : r.queue, op.id, r.hall, r.place];
          logSh.appendRow(logRow);
          if (LATEST_OPS.indexOf(op.type) >= 0) {
            const d = String(op.day);
            if (!latest[d]) latest[d] = readLatest_(d) || scanLatest_(ss, d); // scan は今書いた行も含む
            latest[d][member] = latestEntry_(logRow);
          }
          (r.notices || []).forEach(n => notices.push(n));
        }
        cache.put('op_' + op.id, '1', 21600);
        results.push({ id: op.id, ok: true });
      } catch (err) {
        const msg = String((err && err.message) || err);
        results.push({ id: op.id, ok: false, error: msg, conflict: msg.indexOf('競合') === 0 });
      }
    });
    Object.keys(latest).forEach(d => saveLatest_(d, latest[d]));
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  mergeNotices_(notices).forEach(sendNotice_);
  return { results };
}

function dayCtx_(ss, ctxs, day) {
  let ctx = ctxs[day];
  if (!ctx) {
    const sh = ss.getSheetByName(day);
    if (!sh) throw new Error('シートがありません: ' + day);
    const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
    ctx = ctxs[day] = { sh, F: fields_(header) };
    RESULT_KEYS.filter(k => k !== 'alloc').forEach(k => {
      if (ctx.F[k] == null) throw new Error('結果用の列がありません: ' + [].concat(FIELD_HEADERS[k])[0] + '（upgradeSheet を実行してください）');
    });
  }
  return ctx;
}

// 操作の対象行を探す。IDがあればIDで（並び替えで行が動いても安全）、なければ行番号で。
// 見つけた行番号は op.row に入れ直す。サークル名・頒布物も照合して、違えば書き込まない
function readRow_(ctx, op) {
  const { sh, F } = ctx;
  let row = Number(op.row);
  if (op.iid && F.iid != null) {
    if (!ctx.idMap) {
      const ids = sh.getRange(2, F.iid + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
      ctx.idMap = {};
      ids.forEach((r, i) => { const k = str_(r[0]); if (k) ctx.idMap[k] = i + 2; });
    }
    if (!ctx.idMap[op.iid]) throw new Error('この頒布物が見つかりません（行が削除された可能性）: ' + (op.circle || op.iid));
    row = ctx.idMap[op.iid];
  }
  if (!(row >= 2)) throw new Error('行番号が不正です');
  if (ctx.sumRow == null) { // 「集計」の行（1始まり）。この行から下には書き込まない
    const n = sh.getLastRow();
    const end = n ? sumRowIdx_(sh.getRange(1, 1, n, Math.min(3, sh.getLastColumn())).getValues()) : -1;
    ctx.sumRow = end < 0 ? Infinity : end + 1;
  }
  if (row >= ctx.sumRow) throw new Error('集計の欄の行には書き込めません: ' + (op.circle || row));
  const v = sh.getRange(row, 1, 1, sh.getLastColumn()).getValues()[0];
  if (op.circle != null && str_(v[F.circle]) !== String(op.circle)) {
    throw new Error('行がずれています（サークル名が違います）: ' + op.circle);
  }
  if (op.item != null && F.item != null && str_(v[F.item]) !== String(op.item)) {
    throw new Error('行がずれています（頒布物が違います）: ' + op.circle + '「' + op.item + '」');
  }
  op.row = row;
  return v;
}

// 内訳（希望者別の購入数）: {"やま":1,"きつね":0}
function parseAlloc_(v) {
  if (!v) return null;
  try { const o = JSON.parse(String(v)); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}

function writeResult_(ctx, row, v, set) {
  const { sh, F } = ctx;
  Object.keys(set).forEach(k => {
    if (F[k] == null) {
      if (k === 'alloc' && set[k]) throw new Error('「内訳」列がありません（upgradeSheet を実行してください）');
      delete set[k];
    }
  });
  const keys = RESULT_KEYS.filter(k => F[k] != null);
  const idxs = keys.map(k => F[k]);
  const minI = Math.min.apply(null, idxs), maxI = Math.max.apply(null, idxs);
  if (maxI - minI + 1 === keys.length) {
    const rowVals = v.slice(minI, maxI + 1);
    Object.keys(set).forEach(k => { rowVals[F[k] - minI] = set[k]; });
    sh.getRange(row, minI + 1, 1, rowVals.length).setValues([rowVals]);
  } else {
    Object.keys(set).forEach(k => sh.getRange(row, F[k] + 1).setValue(set[k]));
  }
}

function applyOne_(ss, ctxs, logSh, member, op) {
  const ctx = dayCtx_(ss, ctxs, op.day);
  const F = ctx.F;
  const v = readRow_(ctx, op);
  const row = Number(op.row);

  const at = op.at ? new Date(op.at) : new Date();
  const place = str_(v[F.place]), hall = str_(v[F.hall]);
  const label = `${place} ${str_(v[F.circle])}「${str_(v[F.item])}」`;
  const total = num_(v[F.total]);
  const effBuyer = str_(v[F.transfer]) || str_(v[F.buyer]);
  const requesters = members_().filter(m => F.m[m] != null && Number(v[F.m[m]]) > 0 && m !== member);
  const set = {};
  const notices = [];
  let logText = '', wait = null, queue = null;

  const finish = () => {
    set.done = at;
    wait = prevDoneMinutes_(logSh, member, op.day, at);
    const st = v[F.start];
    if (st instanceof Date) queue = Math.round((at - st) / 60000);
  };
  const toRequesters = text => requesters.forEach(m => notices.push({ kind: 'dm', to: m, text }));

  // 競合の検出：自分が操作したあとに、別の人がこの行の状況を変えていたら止める（force で上書き）
  const STATUS_OPS = ['start', 'done', 'partial', 'soldout', 'change', 'later', 'skip', 'transfer', 'reset', 'alloc'].concat(FOLLOW_OPS);
  const lastAt = F.updAt != null ? v[F.updAt] : null, lastBy = F.updBy != null ? str_(v[F.updBy]) : '';
  if (!op.force && STATUS_OPS.indexOf(op.type) >= 0 && lastAt instanceof Date && op.at &&
      lastBy && lastBy !== member && lastAt.getTime() > new Date(op.at).getTime() + 1000) {
    throw new Error(`競合: ${label} は ${lastBy} さんが ${Utilities.formatDate(lastAt, 'Asia/Tokyo', 'HH:mm')} に「${str_(v[F.status]) || '未'}」にしています`);
  }
  // 希望者（内訳の対象）：依頼数が1以上の人。自分も含む
  const wanters = {};
  members_().forEach(m => { if (F.m[m] != null && Number(v[F.m[m]]) > 0) wanters[m] = Number(v[F.m[m]]); });
  const checkAlloc = (alloc, qty) => {
    if (!alloc || typeof alloc !== 'object') return '';
    const out = {};
    let sum = 0;
    Object.keys(alloc).forEach(k => {
      const n = Math.floor(Number(alloc[k]) || 0);
      if (n <= 0) return;
      if (wanters[k] == null) throw new Error(`内訳の名前が依頼者にいません: ${k}`);
      if (n > wanters[k]) throw new Error(`${k} さんの内訳が依頼数（${wanters[k]}）を超えています`);
      out[k] = n; sum += n;
    });
    if (sum > qty) throw new Error(`内訳の合計（${sum}）が購入数（${qty}）を超えています`);
    return Object.keys(out).length ? JSON.stringify(out) : '';
  };
  const allocText = j => { const o = parseAlloc_(j) || {}; return Object.keys(o).map(k => `${k}${o[k]}`).join('・'); };

  switch (op.type) {
    case 'start':
      set.start = at;
      set.status = '未';
      logText = '並び始め';
      break;
    case 'done': {
      set.status = '購入済';
      set.qty = op.qty != null && op.qty !== '' ? Number(op.qty) : total;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      set.alloc = '';
      finish();
      const noPrice = set.actualPrice == null && !(num_(v[F.price]) > 0) && !(num_(v[F.actualPrice]) > 0);
      logText = `購入完了 ${set.qty}点` + (set.actualPrice != null ? ` ¥${set.actualPrice}` : '') + (noPrice ? '（価格未入力）' : '');
      if (PROP.getProperty('NOTIFY_DONE') === '1') notices.push({ kind: 'channel', text: `✅ 購入 ${label} ${set.qty}点（${member}）` });
      if (PROP.getProperty('NOTIFY_REQUESTER_DONE') === '1') toRequesters(`✅ 依頼した ${label} を ${member} さんが購入しました`);
      break;
    }
    case 'partial':
      set.status = '一部';
      set.qty = Number(op.qty) || 0;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      set.alloc = checkAlloc(op.alloc, set.qty);
      finish();
      if (op.follow && set.qty < total) set.memo = followMemo_(FOLLOW_OPEN, v[F.memo]);
      else if (followState_(v[F.memo])) set.memo = followMemo_('', v[F.memo]);
      logText = `一部購入 ${set.qty}/${total}点` + (set.alloc ? `（内訳 ${allocText(set.alloc)}）` : '（内訳は未定）') + (set.memo ? '・残りをフォロー募集' : '');
      notices.push({ kind: 'channel', text: `⚠️ 一部購入 ${label} ${set.qty}/${total}点（${member}）` + (set.alloc ? `\n内訳：${allocText(set.alloc)}` : '→ 分け方を決めてください')
        + (set.memo ? `\n🙋 残り${total - set.qty}点をフォロー募集中（限数など。アプリの「フォロー募集」から「私が行く」）` : '') });
      toRequesters(`⚠️ 依頼した ${label} は ${set.qty}/${total}点しか買えませんでした（${member}）` + (set.alloc ? `\n内訳：${allocText(set.alloc)}` : '。分け方はあとで相談します'));
      break;
    case 'alloc': {
      if (str_(v[F.status]) !== '一部') throw new Error('内訳を決められるのは「一部購入」のときだけです');
      set.alloc = checkAlloc(op.alloc, num_(v[F.qty]));
      logText = '内訳 ' + (set.alloc ? allocText(set.alloc) : '（取り消し）');
      if (set.alloc) {
        notices.push({ kind: 'channel', text: `🧮 内訳決定 ${label}：${allocText(set.alloc)}（${member}）` });
        toRequesters(`🧮 ${label} の分け方が決まりました：${allocText(set.alloc)}`);
      }
      break;
    }
    case 'soldout':
      set.status = '完売';
      set.qty = 0;
      set.alloc = '';
      finish();
      logText = '完売';
      notices.push({ kind: 'channel', text: `❌ 完売 ${label}（報告：${member}）` });
      toRequesters(`❌ 依頼した ${label} は完売でした（報告：${member}）`);
      break;
    case 'change':
      set.status = '変更あり';
      set.memo = String(op.memo || '');
      logText = '変更あり（相談）: ' + set.memo;
      notices.push({ kind: 'channel', text: `💬 変更あり・相談 ${label}（${member}）\n${set.memo}` });
      toRequesters(`💬 依頼した ${label} について相談があります（${member}）\n${set.memo}\n→ Discordで返事をお願いします`);
      break;
    case 'later':
      set.status = '後回し';
      logText = '後回し';
      break;
    case 'skip':
      set.status = '買わない';
      set.qty = 0;
      set.alloc = '';
      finish();
      logText = '買わない' + (op.memo ? `（${op.memo}）` : '');
      toRequesters(`🚫 依頼した ${label} は「買わない」になりました（${member}${op.memo ? '：' + op.memo : ''}）`);
      break;
    case 'price':
      set.actualPrice = Number(op.price);
      if (!(set.actualPrice >= 0)) throw new Error('価格が不正です');
      logText = `価格 ¥${set.actualPrice}`;
      break;
    case 'transfer':
      if (members_().indexOf(op.to) < 0) throw new Error('移行先が不正です');
      set.transfer = op.to === str_(v[F.buyer]) ? '' : op.to;
      logText = `分担を移行 ${effBuyer || '未定'} → ${op.to}`;
      notices.push({ kind: 'transfer', from: effBuyer || '未定', to: op.to, by: member, label });
      break;
    case 'reset':
      set.status = '未';
      set.qty = '';
      set.start = '';
      set.done = '';
      set.alloc = '';
      logText = '未に戻す';
      break;
    case 'memo':
      set.memo = String(op.memo || '');
      logText = 'メモ: ' + set.memo;
      break;
    case 'followopen': case 'follow': case 'unfollow': case 'followbuy': case 'followend': {
      const r = applyFollow_(op, v, F, member, total, label, at);
      Object.assign(set, r.set);
      if (op.type === 'followbuy') { set.done = at; wait = prevDoneMinutes_(logSh, member, op.day, at); }
      logText = r.logText;
      r.notices.forEach(n => notices.push(n));
      if (r.toRequesters) toRequesters(r.toRequesters);
      break;
    }
    default:
      throw new Error('不明な操作: ' + op.type);
  }
  // 「一部」でなくなったら、フォローの印は外す（スプシで見て紛らわしくないように）
  if (set.status && set.status !== '一部' && set.memo == null && followState_(v[F.memo])) set.memo = followMemo_('', v[F.memo]);
  set.updBy = member;
  set.updAt = new Date();
  writeResult_(ctx, row, v, set);
  return { label, logText, notices, wait, queue, hall, place };
}

function prevDoneMinutes_(logSh, member, day, at) {
  const last = logSh.getLastRow();
  if (last < 2) return null;
  const start = Math.max(2, last - 500);
  const rows = logSh.getRange(start, 1, last - start + 1, 6).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r[5] === member && r[1] === day && LATEST_OPS.indexOf(r[3]) >= 0 && r[0] instanceof Date) {
      return Math.round((at - r[0]) / 60000);
    }
  }
  // 直近500行になければ索引（ログが多い日でも、前の完了から何分かを出せるように）
  const e = (readLatest_(day) || {})[member];
  if (e && e.at) { const t = new Date(e.at); if (t < at) return Math.round((at - t) / 60000); }
  return null;
}

/* ----- フォロー（限数などで「一部だけ」になった残りを、別の人が買い足しに行く） -----
 * スプシだけでも分かるように、印は「メモ」列の先頭に書く（状況は「一部」のまま。購入数・内訳の意味も変えない＝精算はそのまま）
 *   【フォロー募集】…残りを買いに行ける人を探している
 *   【フォロー中:名前】…その人が買いに向かっている
 * 買い足せたら購入数を増やし、依頼数に届いたら「購入済」にする（印は消える）
 */
const FOLLOW_OPS = ['followopen', 'follow', 'unfollow', 'followbuy', 'followend'];
const FOLLOW_OPEN = '【フォロー募集】';
const FOLLOW_RE = /^【フォロー(募集|中[:：]([^】]*))】\s*/;

function followState_(memo) {
  const m = String(memo || '').match(FOLLOW_RE);
  if (!m) return null;
  return { open: m[1] === '募集', by: m[2] ? m[2].trim() : '' };
}
// 印を付け替える（mark が空なら印を外す）。ほかのメモはそのまま残す
function followMemo_(mark, memo) {
  const rest = String(memo || '').replace(FOLLOW_RE, '').trim();
  return (mark || '') + rest;
}

function applyFollow_(op, v, F, member, total, label, at) {
  const status = str_(v[F.status]);
  const qty = num_(v[F.qty]) || 0;
  const memo = str_(v[F.memo]);
  const fs = followState_(memo);
  const remain = Math.max(0, (total || 0) - qty);
  const set = {}, notices = [];
  let logText = '', toRequesters = '';
  if (status !== '一部') throw new Error('フォローできるのは「一部」の行だけです（今は「' + (status || '未') + '」）: ' + label);
  switch (op.type) {
    case 'followopen':
      if (!remain) throw new Error('残りがありません: ' + label);
      set.memo = followMemo_(FOLLOW_OPEN, memo);
      logText = `フォロー募集（残り${remain}点）`;
      notices.push({ kind: 'channel', text: `🙋 フォロー募集 ${label} 残り${remain}点（${member}）\n限数などで買えなかった分です。行ける人はアプリの「フォロー募集」から「私が行く」` });
      break;
    case 'follow':
      if (!fs) throw new Error('フォロー募集が終わっています: ' + label);
      if (fs.by && fs.by !== member) throw new Error(`すでに ${fs.by} さんが向かっています: ${label}`);
      set.memo = followMemo_(`【フォロー中:${member}】`, memo);
      logText = `フォローに行く（残り${remain}点）`;
      notices.push({ kind: 'channel', text: `🏃 ${member} さんが ${label} の残り${remain}点を買いに行きます（フォロー）` });
      break;
    case 'unfollow':
      if (!fs || !fs.by) throw new Error('フォロー中ではありません: ' + label);
      set.memo = followMemo_(FOLLOW_OPEN, memo);
      logText = `フォローをやめる（${fs.by}）`;
      notices.push({ kind: 'channel', text: `↩️ ${label} のフォローに行けなくなりました（${member}）。残り${remain}点をまた募集します` });
      break;
    case 'followbuy': {
      const add = Math.floor(Number(op.add) || 0);
      if (add <= 0) throw new Error('買い足せた数を入れてください');
      if (add > remain) throw new Error(`残り（${remain}点）より多い数です`);
      const nq = qty + add;
      set.qty = nq;
      if (op.price != null && op.price !== '') set.actualPrice = Number(op.price);
      if (nq >= total) { set.status = '購入済'; set.alloc = ''; set.memo = followMemo_('', memo); }
      else set.memo = followMemo_(FOLLOW_OPEN, memo); // まだ残りがあれば、また募集
      logText = `フォローで買い足し +${add}点（計 ${nq}/${total}点）`;
      const tail = nq >= total ? '→ 全部そろいました' : `→ まだ残り${total - nq}点（引き続き募集）`;
      notices.push({ kind: 'channel', text: `🙋 フォロー ${label} を ${member} さんが ${add}点買い足し（計 ${nq}/${total}点）${tail}` });
      toRequesters = `🙋 依頼した ${label} を ${member} さんが ${add}点買い足しました（計 ${nq}/${total}点）${tail}`;
      break;
    }
    case 'followend':
      set.memo = followMemo_('', memo) + (op.memo ? `（フォロー終了：${op.memo}）` : '（フォロー終了）');
      logText = 'フォロー終了' + (op.memo ? `（${op.memo}）` : '');
      notices.push({ kind: 'channel', text: `🛑 ${label} のフォローを終了しました（${member}${op.memo ? '：' + op.memo : ''}）。残り${remain}点は買えません` });
      toRequesters = `🛑 依頼した ${label} は、これ以上買い足せませんでした（計 ${qty}/${total}点。${member}${op.memo ? '：' + op.memo : ''}）`;
      break;
  }
  return { set, notices, logText, toRequesters };
}
