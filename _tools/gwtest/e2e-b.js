/* 真实链路 E2E · B 段：群聊（真实内容安全 API + chat 集合自动建）+ 取消
   参数：[ act, id ]   —— id 传空时用 mine 取最近一条自己发布的局
   ⚠ 块注释；**每行显式分号**（压单行后无换行，ASI 会炸）；全 ASCII。 */
async function (act, id) {
  var call = async function (a, d) {
    try {
      return (await wx.cloud.callFunction({ name: `gateway`, data: Object.assign({ action: a }, d || {}) })).result;
    } catch (e) {
      return { ok: false, code: `CALLFAIL`, msg: String(e && (e.errMsg || e.message)) };
    }
  };
  var out = [];
  if (!id) {
    var m = await call(`mine`, { kind: `publish` });
    var list = (m.data && m.data.list) || [];
    id = (list[0] && list[0]._id) || `NONE`;
    out.push(`mine -> list.length=` + list.length + ` newest=` + id);
  }
  out.push(`chatRoom -> ` + JSON.stringify(await call(`chatRoom`, { actId: id })).slice(0, 300));
  out.push(`chatSend -> ` + JSON.stringify(await call(`chatSend`, { actId: id, text: `E2E hello` })).slice(0, 300));
  out.push(`chatPull -> ` + JSON.stringify(await call(`chatPull`, { actId: id, since: 0 })).slice(0, 300));
  out.push(`cancel -> ` + JSON.stringify(await call(`cancel`, { id: id, reason: `E2E cleanup` })).slice(0, 200));
  out.push(`CANCELLED_ID=` + id);
  return out.join(`\n`);
}
