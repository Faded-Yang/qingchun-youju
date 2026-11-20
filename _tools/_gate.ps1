$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
function Fn($s) { $s -replace "''", [char]96 }
function Eval($fn) { & wechatide -c DSH automation_evaluate --project $p --fn-source $fn 2>&1 | Out-String }
& wechatide -c DSH simulator_refresh --project $p 2>&1 | Out-Null
Start-Sleep -Seconds 8
Eval (Fn 'function () { wx.switchTab({ url: ''/pages/me/me'' }); return ''me'' }') | Out-Null
Start-Sleep -Seconds 4
Eval (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length-1]; return JSON.stringify({ route: cur.route, version: cur.data.version, isAdmin: cur.data.isAdmin }) }')
'=== 模拟长按版本号 ==='
Eval (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length-1]; cur.onAdminGate(); return ''gate'' }') | Out-Null
Start-Sleep -Seconds 3
Eval (Fn 'function () { var c = getCurrentPages(); return JSON.stringify({ route: c[c.length-1].route }) }')