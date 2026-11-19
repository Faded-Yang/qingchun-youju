$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
Get-Process -Name 'wechat-devtools-mcp' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
'=== quit ==='
& $cli quit 2>&1 | Out-String
Start-Sleep -Seconds 6
'=== open ==='
& $cli open --project $p 2>&1 | Out-String
Start-Sleep -Seconds 12
'=== auto ==='
& $cli auto --project $p --trust-project 2>&1 | Out-String
Start-Sleep -Seconds 5
'=== ping ==='
$fn = 'function () { return ''alive'' }'
$fn = $fn -replace "''", [char]96
& wechatide -c DSH automation_evaluate --project $p --fn-source $fn 2>&1 | Out-String