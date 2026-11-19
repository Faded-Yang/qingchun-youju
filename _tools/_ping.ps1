$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
Start-Sleep -Seconds 5
$fn = 'function () { return ''alive'' }'
$fn = $fn -replace "''", [char]96
& wechatide -c DSH automation_evaluate --project $p --fn-source $fn 2>&1 | Out-String