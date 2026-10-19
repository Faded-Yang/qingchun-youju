/* 真实链路 E2E · C 段：确认取消已生效（状态落库 + 不再出现在列表）
   参数：[ act, id ]
   ⚠ 块注释；**每行显式分号**；全 ASCII。 */
async function (act, id) {
  var call = async function (a, d) {
    try {
      return (await wx.cloud.callFunction({ name: `gateway`, data: Object.assign({ action: a }, d || {}) })).result;
    } catch (e) {
      return { ok: false, code: `CALLFAIL`, msg: String(e && (e.errMsg || e.message)) };
    }
  };
  var out = [];
  out.push(`detailAfterCancel -> ` + JSON.stringify(await call(`detail`, { id: id })).slice(0, 320));
  out.push(`listAfterCancel -> ` + JSON.stringify(await call(`list`, { keyword: act.title })).slice(0, 220));
  out.push(`mineAfterCancel -> ` + JSON.stringify(await call(`mine`, { kind: `publish` })).slice(0, 220));
  return out.join(`\n`);
}
