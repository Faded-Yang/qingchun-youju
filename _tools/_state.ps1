Get-NetTCPConnection -LocalPort 9420 -ErrorAction SilentlyContinue | Select-Object State,OwningProcess | Format-Table -AutoSize | Out-String
$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
'=== console ==='
& wechatide -c DSH get_simulator_console --project $p --command 'grep -i -e error -e sheet' 2>&1 | Out-String
'=== screenshot ==='
& wechatide -c DSH simulator_screenshot --project $p 2>&1 | Out-String