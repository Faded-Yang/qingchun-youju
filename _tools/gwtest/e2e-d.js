/* 真实链路 E2E · D 段：确认取消状态 + **线上实测频控生效**
   参数：[ id ]
   频控用 sendEduCode 来验（max 3/分钟，按 openid）：
     它的限流在 auth 之前跑，且邮箱格式错会在任何写库之前抛出 ——
     所以既不会污染数据，也只会影响我这一个测试号。
   预期：前 3 次 BAD_PARAM（邮箱格式不正确），第 4 次 TOO_FAST。
   ⚠ 块注释；**每行显式分号**；全 ASCII。 */
async function (id) {
  var call = async function (a, d) {
    try {
      return (await wx.cloud.callFunction({ name: `gateway`, data: Object.assign({ action: a }, d || {}) })).result;
    } catch (e) {
      return { ok: false, code: `CALLFAIL`, msg: String(e && (e.errMsg || e.message)) };
    }
  };
  var out = [];
  var d = await call(`detail`, { id: id });
  var act = (d.data && d.data.activity) || {};
  out.push(`detail.status=` + act.status + ` cancelledReason=` + act.cancelledReason);
  for (var i = 1; i <= 4; i++) {
    var r = await call(`sendEduCode`, { email: `x` });
    out.push(`sendEduCode#` + i + ` -> ` + (r.ok ? `ok` : r.code + ` | ` + r.msg + (r.hint ? ` | ` + r.hint : ``)));
  }
  return out.join(`\n`);
}
