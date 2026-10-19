/* 真实链路 E2E · A 段：真实写入 —— publish / detail / list / join(自己的局)
   参数：[ publishPayload ]
   ⚠ 注释必须用块注释（--fn-source 会被压成单行）。
   ⚠ **每行必须显式分号**：压单行后没有换行，靠 ASI 自动补分号会直接语法错误。
   ⚠ 全 ASCII：中文只走 --args-file。 */
async function (act) {
  var call = async function (a, d) {
    try {
      return (await wx.cloud.callFunction({ name: `gateway`, data: Object.assign({ action: a }, d || {}) })).result;
    } catch (e) {
      return { ok: false, code: `CALLFAIL`, msg: String(e && (e.errMsg || e.message)) };
    }
  };
  var out = [];
  var p = await call(`publish`, act);
  out.push(`publish -> ` + JSON.stringify(p).slice(0, 320));
  var id = (p.data && p.data.id) || `NONE`;
  out.push(`detail -> ` + JSON.stringify(await call(`detail`, { id: id })).slice(0, 320));
  out.push(`list(keyword) -> ` + JSON.stringify(await call(`list`, { keyword: act.title })).slice(0, 320));
  out.push(`joinOwnAct -> ` + JSON.stringify(await call(`join`, { id: id })).slice(0, 200));
  out.push(`PUBLISHED_ID=` + id);
  return out.join(`\n`);
}
