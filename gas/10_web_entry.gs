/* ========== Webアプリ：入口（アプリからの呼び出しを振り分ける） ========== */

function doGet() {
  return json_({ ok: true, msg: 'alive' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  try {
    if (req.action === 'login') return json_(Object.assign({ ok: true }, login_(req.token)));
    const user = auth_(req.token);
    if (!user.member) {
      // 未登録：幹部に登録をお願いできる（IDのコピーは不要）
      if (req.action === 'registerRequest') return json_(Object.assign({ ok: true }, registerRequest_(user, req)));
      // 未登録でも「全員」向けの案内は読める
      return json_({ ok: false, error: 'not_registered', discordId: user.id, discordName: user.username,
        guides: getGuides_(ss_(), 'guest'), requested: !!pendingRegs_()[user.id] });
    }
    switch (req.action) {
      case 'state':
        return json_(stateReply_(user.member, req));
      case 'ops':
        return json_(Object.assign({ ok: true, me: user.member }, applyOps_(user.member, req.ops || [])));
      case 'upload':
        return json_(Object.assign({ ok: true, me: user.member }, uploadOshi_(user.member, req)));
      case 'cleanOshi':
        return json_(Object.assign({ ok: true, me: user.member }, cleanGenericOshi_(user.member)));
      case 'fetchOshiDay':
        return json_(Object.assign({ ok: true, me: user.member }, fetchOshiDay_(user.member, req)));
      case 'fetchOshi':
        return json_(Object.assign({ ok: true, me: user.member }, fetchOshiAction_(user.member, req)));
      case 'wish':
        return json_(Object.assign({ ok: true, me: user.member }, addWish_(user.member, req)));
      case 'wishDecide':
        return json_(Object.assign({ ok: true, me: user.member }, decideWish_(user.member, req)));
      case 'bankTx':
        return json_(Object.assign({ ok: true, me: user.member }, bankTx_(user.member, req)));
      case 'bankTxConfirm':
        return json_(Object.assign({ ok: true, me: user.member }, bankTxConfirm_(user.member, req)));
      case 'bankImg':
        return json_(Object.assign({ ok: true, me: user.member }, bankImg_(user.member, req)));
      case 'bankCheck':
        return json_(Object.assign({ ok: true, me: user.member }, bankCheck_(user.member, req)));
      case 'post':
        return json_(Object.assign({ ok: true, me: user.member }, savePost_(user.member, req)));
      case 'saveGuide':
        return json_(Object.assign({ ok: true, me: user.member }, saveGuide_(user.member, req)));
      case 'approveReg':
        return json_(Object.assign({ ok: true, me: user.member }, approveReg_(user.member, req)));
      case 'reloadMembers':
        return json_(Object.assign({ ok: true, me: user.member }, reloadMembers_(user.member)));
      case 'importCircles':
        return json_(Object.assign({ ok: true, me: user.member }, importCircles_(user.member, req)));
      case 'deleteGuide':
        return json_(Object.assign({ ok: true, me: user.member }, deleteGuide_(user.member, req)));
      default:
        return json_({ ok: false, error: 'unknown_action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
