/* 真实链路回归驱动（**刻意保持短**）。

   为什么要把用例挪到 --args-file：--fn-source 走 .cmd，长源码会被 cmd 的引号
   重解析搞坏（实测 2.8KB 就会报 `Invalid or unexpected token`）。
   短驱动 + JSON 参数文件就没有这个链路问题。

   用法：
     node _tools/gwtest/mkargs.js 0 9 > %TEMP%\gwargs.json
     $fn = ((Get-Content -Raw _tools\gwtest\real-check.js) -replace '\s*\r?\n\s*', ' ')
     wechatide -c DSH automation_evaluate --project <p> --fn-source $fn --args-file %TEMP%\gwargs.json

   参数顺序：([ [action, data], ... ], from, to)
   只调只读接口 + 错误分支；写接口的真实写入已由差分测试在内存库上覆盖。 */
async function (cases, from, to) {
  var out = [];
  var i;
  var lo = from || 0;
  var hi = (typeof to === `number`) ? to : cases.length;
  for (i = lo; i < hi && i < cases.length; i++) {
    var r;
    try {
      var res = await wx.cloud.callFunction({ name: `gateway`, data: Object.assign({ action: cases[i][0] }, cases[i][1] || {}) });
      r = res.result;
    } catch (e) {
      r = { ok: false, code: `__CALL_FAIL__`, msg: String(e && (e.errMsg || e.message)) };
    }
    var label = cases[i][0] === `` ? `(empty)` : cases[i][0];
    out.push(`#` + i + ` ` + label + ` -> ` + JSON.stringify(r).slice(0, 170));
  }
  return out.join(`\n`);
}
