$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
function Fn($s) { $s -replace "''", [char]96 }
& wechatide -c DSH simulator_refresh --project $p 2>&1 | Out-Null
Start-Sleep -Seconds 6
'=== nav nearby ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { wx.switchTab({ url: ''/pages/nearby/nearby'' }); return ''nav'' }') 2>&1 | Out-String
Start-Sleep -Seconds 3
'=== fire ping ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length - 1]; cur.setData({ wxsPing: cur.data.wxsPing + 1 }); return JSON.stringify({ route: cur.route, ping: cur.data.wxsPing, alive: cur.data.wxsAlive }) }') 2>&1 | Out-String
Start-Sleep -Seconds 2
'=== read alive ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length - 1]; return JSON.stringify({ route: cur.route, ping: cur.data.wxsPing, alive: cur.data.wxsAlive }) }') 2>&1 | Out-String