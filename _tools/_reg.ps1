$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
& wechatide -c DSH open_project_window --project $p 2>&1 | Out-String
Start-Sleep -Seconds 8
$fn = 'function () { return ''alive'' }'
$fn = $fn -replace "''", [char]96
'=== ping ==='
& wechatide -c DSH automation_evaluate --project $p --fn-source $fn 2>&1 | Out-String