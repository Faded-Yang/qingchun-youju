$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
function Fn($s) { $s -replace "''", [char]96 }
'=== ping ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { return ''alive'' }') 2>&1 | Out-String
'=== nav ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source (Fn 'function () { wx.switchTab({ url: ''/pages/nearby/nearby'' }); return ''nav'' }') 2>&1 | Out-String