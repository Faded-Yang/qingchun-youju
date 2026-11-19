$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$t = 'C:\Users\95959\WeChatProjects\_tools'
function Fn($s) { $s -replace "''", [char]96 }
& wechatide -c DSH simulator_refresh --project $p 2>&1 | Out-Null
Start-Sleep -Seconds 6
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { wx.switchTab({ url: ''/pages/nearby/nearby'' }); return ''nav'' }') 2>&1 | Out-Null
Start-Sleep -Seconds 3
& wechatide -c DSH automation_element_action --project $p --action touchstart --selector '.nb-head' --touches-file (Join-Path $t 'ts.json') 2>&1 | Out-Null
Start-Sleep -Seconds 1
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { var c = getCurrentPages(); var cur = c[c.length - 1]; return JSON.stringify({ wxsEvent: cur.data.wxsEvent }) }') 2>&1 | Out-String