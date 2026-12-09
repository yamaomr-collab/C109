/* ========== 銀行（朝の所持金確認） ========== */

// 銀行シート: 日 / 名前 / 必要額 / 上乗せ / 合計 / 確認時刻
function getBank_(ss, day) {
  const sh = ss.getSheetByName(BANK_SHEET);
  const out = {};
  if (!sh) return out;
  sh.getDataRange().getValues().slice(1).forEach(r => {
    if (r[0] === day) out[str_(r[1])] = { need: Number(r[2]) || 0, total: Number(r[4]) || 0, at: iso_(r[5]) };
  });
  return out;
}

function bankCheck_(member, req) {
  const ss = ss_();
  let sh = ss.getSheetByName(BANK_SHEET);
  if (!sh) {
    sh = newSheet_(ss, BANK_SHEET);
    sh.getRange(1, 1, 1, 6).setValues([['日', '名前', '必要額', '上乗せ', '合計', '確認時刻']]).setFontWeight('bold');
  }
  const day = String(req.day || '');
  if (daySheets_(ss).indexOf(day) < 0) throw new Error('日付が不正です');
  const need = Math.max(0, Math.round(Number(req.need) || 0));
  const total = need + BANK_BUFFER;
  const now = new Date();
  const vals = sh.getDataRange().getValues();
  let idx = -1;
  for (let i = 1; i < vals.length; i++) if (vals[i][0] === day && vals[i][1] === member) { idx = i; break; }
  const row = [day, member, need, BANK_BUFFER, total, now];
  if (idx > 0) sh.getRange(idx + 1, 1, 1, 6).setValues([row]); else sh.appendRow(row);
  // 幹部に通知（BotがあればDM、なければチャンネルで幹部をメンション）
  const mm = memberMap_();
  const admins = Object.keys(mm.admin).filter(a => a !== member);
  const text = `💰 ${member} さんが朝の所持金を確認しました（${day}）\n必要額 ¥${need.toLocaleString()} ＋ ¥${BANK_BUFFER.toLocaleString()} ＝ ¥${total.toLocaleString()}`;
  const viaDM = admins.filter(a => sendDM_(a, text));
  const rest = admins.filter(a => viaDM.indexOf(a) < 0);
  if (rest.length || !admins.length) sendChannel_({ text, mention: rest });
  return { at: now.toISOString(), total };
}

/* ========== 個人の並び順 ========== */

function getOrder_(ss, me, day) {
  const sh = ss.getSheetByName(ORDER_SHEET);
  if (!sh) return [];
  const vals = sh.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === me && vals[i][1] === day) {
      try { return JSON.parse(vals[i][2] || '[]'); } catch (e) { return []; }
    }
  }
  return [];
}

function saveOrder_(ss, me, day, keys) {
  let sh = ss.getSheetByName(ORDER_SHEET);
  if (!sh) { sh = newSheet_(ss, ORDER_SHEET); sh.getRange(1, 1, 1, 4).setValues([['名前', '日', '並び順(JSON)', '更新時刻']]); }
  const vals = sh.getDataRange().getValues();
  const rowVals = [me, day, JSON.stringify(keys || []), new Date()];
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === me && vals[i][1] === day) { sh.getRange(i + 1, 1, 1, 4).setValues([rowVals]); return; }
  }
  sh.appendRow(rowVals);
}

