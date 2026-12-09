/* ========== Discord 通知 ========== */

function mergeNotices_(notices) {
  const out = [], tr = {}, dm = {};
  notices.forEach(n => {
    if (n.kind === 'transfer') {
      const key = n.from + '→' + n.to;
      if (!tr[key]) { tr[key] = { kind: 'transfer', to: n.to, from: n.from, by: n.by, labels: [] }; out.push(tr[key]); }
      tr[key].labels.push(n.label);
    } else if (n.kind === 'dm') {
      if (!dm[n.to]) { dm[n.to] = { kind: 'dm', to: n.to, lines: [] }; out.push(dm[n.to]); }
      dm[n.to].lines.push(n.text);
    } else {
      out.push(n);
    }
  });
  return out.map(n => {
    if (n.kind === 'transfer') {
      return { kind: 'channel', mention: [n.to],
        text: `🔁 分担を移行 ${n.from} → ${n.to}（操作：${n.by}）\n` + n.labels.map(l => '・' + l).join('\n') };
    }
    if (n.kind === 'dm') return { kind: 'dm', to: n.to, text: n.lines.join('\n') };
    return n;
  });
}

function sendNotice_(n) {
  if (n.kind === 'dm') {
    if (sendDM_(n.to, n.text)) return;
    // Botが使えないときはチャンネルでメンション
    return sendChannel_({ text: n.text, mention: [n.to] });
  }
  sendChannel_(n);
}

function sendChannel_(n) {
  const url = PROP.getProperty('DISCORD_WEBHOOK_URL');
  if (!url) return;
  const ids = (n.mention || []).map(m => memberMap_().byName[m]).filter(Boolean);
  const payload = {
    content: (ids.length ? ids.map(id => `<@${id}>`).join(' ') + ' ' : '') + n.text,
    allowed_mentions: { parse: [], users: ids },
  };
  try {
    UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
  } catch (e) { /* 通知の失敗で記録は止めない */ }
}

function sendDM_(memberName, text) {
  const token = PROP.getProperty('DISCORD_BOT_TOKEN');
  const id = memberMap_().byName[memberName];
  if (!token || !id) return false;
  const headers = { Authorization: 'Bot ' + token };
  try {
    const cache = CacheService.getScriptCache();
    let ch = cache.get('dm_' + id);
    if (!ch) {
      const r = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me/channels', {
        method: 'post', contentType: 'application/json', headers, payload: JSON.stringify({ recipient_id: id }), muteHttpExceptions: true,
      });
      if (r.getResponseCode() !== 200) return false;
      ch = JSON.parse(r.getContentText()).id;
      cache.put('dm_' + id, ch, 21600);
    }
    const r2 = UrlFetchApp.fetch(`https://discord.com/api/v10/channels/${ch}/messages`, {
      method: 'post', contentType: 'application/json', headers, payload: JSON.stringify({ content: text }), muteHttpExceptions: true,
    });
    return r2.getResponseCode() === 200;
  } catch (e) {
    return false;
  }
}

/* ========== 案内・投稿 ========== */

// 案内シート: A=順番 B=アイコン C=タイトル D=対象（全員/メンバー/幹部） E=本文（Markdown）
function getGuides_(ss, role) {
  const sh = ss.getSheetByName(GUIDE_SHEET);
  if (!sh) return [];
  const allow = { guest: ['全員'], member: ['全員', 'メンバー'], admin: ['全員', 'メンバー', '幹部'] }[role] || ['全員'];
  return sh.getDataRange().getValues().slice(1)
    .filter(r => str_(r[2]) && (str_(r[4]) || role === 'admin') && allow.indexOf(str_(r[3]) || '全員') >= 0)
    .sort((a, b) => (Number(a[0]) || 999) - (Number(b[0]) || 999))
    .map(r => ({ order: Number(r[0]) || '', icon: str_(r[1]), title: str_(r[2]), audience: str_(r[3]) || '全員',
      body: String(r[4] || ''), updatedBy: str_(r[5]), updatedAt: iso_(r[6]) }));
}

function guideSheet_(ss) {
  let sh = ss.getSheetByName(GUIDE_SHEET);
  if (!sh) { upgradeSheet(); sh = ss.getSheetByName(GUIDE_SHEET); }
  sh.getRange(1, 6, 1, 2).setValues([['更新者', '更新時刻']]);
  return sh;
}

// 幹部がアプリから案内を保存（origTitle が既存ならそのページを更新、なければ追加）
function saveGuide_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('案内の編集は幹部のみできます');
  const title = String(req.title || '').trim();
  if (!title) throw new Error('タイトルを入れてください');
  const audience = ['全員', 'メンバー', '幹部'].indexOf(req.audience) >= 0 ? req.audience : '全員';
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = ss_();
    const sh = guideSheet_(ss);
    const vals = sh.getDataRange().getValues();
    const titles = vals.map(r => str_(r[2]));
    const orig = String(req.origTitle || '').trim();
    let row = orig ? titles.indexOf(orig) + 1 : 0;
    if (title !== orig && titles.indexOf(title) > 0) throw new Error('同じタイトルのページがすでにあります');
    // 他の幹部が先に保存していたら上書きしない
    if (row > 0 && req.baseUpdatedAt && iso_(vals[row - 1][6]) && iso_(vals[row - 1][6]) !== req.baseUpdatedAt) {
      throw new Error(`${str_(vals[row - 1][5])} さんが先に更新しています。一度閉じて開き直してください`);
    }
    let order = Number(req.order) || '';
    if (!order) order = row > 0 ? (Number(vals[row - 1][0]) || '') : Math.max(0, ...vals.slice(1).map(r => Number(r[0]) || 0)) + 1;
    const now = new Date();
    const out = [order, String(req.icon || '📄'), title, audience, String(req.body || ''), member, now];
    if (row > 0) sh.getRange(row, 1, 1, 7).setValues([out]);
    else sh.appendRow(out);
    return { savedAt: now.toISOString() };
  } finally {
    lock.releaseLock();
  }
}

function deleteGuide_(member, req) {
  if (!memberMap_().admin[member]) throw new Error('案内の編集は幹部のみできます');
  const ss = ss_();
  const sh = guideSheet_(ss);
  const titles = sh.getDataRange().getValues().map(r => str_(r[2]));
  const row = titles.indexOf(String(req.title || '').trim()) + 1;
  if (row > 1) sh.deleteRow(row);
  return { deleted: row > 1 };
}

// 反省点・トラブル報告（「投稿」シートに追記。トラブルはDiscordにも流す）
function savePost_(member, req) {
  const kind = ['反省点', 'トラブル'].indexOf(req.kind) >= 0 ? req.kind : '反省点';
  const text = String(req.text || '').trim();
  if (!text) throw new Error('内容が空です');
  const ss = ss_();
  let sh = ss.getSheetByName(POST_SHEET);
  if (!sh) { sh = newSheet_(ss, POST_SHEET); sh.getRange(1, 1, 1, 4).setValues([['日時', '名前', '種類', '内容']]); }
  sh.appendRow([new Date(), member, kind, text]);
  if (kind === 'トラブル') sendChannel_({ text: `🚨 トラブル報告（${member}）\n${text}` });
  return { saved: true };
}

/* ========== 振り返り ========== */

function buildReview() {
  const ss = ss_();
  const rows = ss.getSheetByName(LOG_SHEET).getDataRange().getValues().slice(1)
    .filter(r => ['done', 'partial', 'soldout', 'skip'].indexOf(r[3]) >= 0);
  let sh = ss.getSheetByName('振り返り');
  if (!sh) sh = newSheet_(ss, '振り返り');
  sh.clear();
  const out = [['完了時刻', '日', '実行者', 'ホール', '対象', '結果', '前の完了からの分', '並び時間(分)']]
    .concat(rows.map(r => [r[0], r[1], r[5], r[10], r[4], r[6], r[7], r[8]]));
  sh.getRange(1, 1, out.length, out[0].length).setValues(out);
  sh.setFrozenRows(1);
}

