$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
function Fn($s) { $s -replace "''", [char]96 }
function Eval($fn) { & wechatide -c DSH automation_evaluate --project $p --fn-source $fn 2>&1 | Out-String }
& wechatide -c DSH simulator_refresh --project $p 2>&1 | Out-Null
Start-Sleep -Seconds 8
Eval (Fn 'function () { wx.switchTab({ url: ''/pages/me/me'' }); return ''me'' }') | Out-Null
Start-Sleep -Seconds 4
'=== 模拟非管理员（adminGate=true）==='
Eval (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length-1]; cur.setData({ isAdmin: false, adminGate: true }); return JSON.stringify({ route: cur.route, adminGate: cur.data.adminGate }) }')
Start-Sleep -Seconds 1
& wechatide -c DSH simulator_screenshot --project $p 2>&1 | Out-String