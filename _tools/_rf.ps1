$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
& wechatide -c DSH simulator_refresh --project $p 2>&1 | Out-String
Start-Sleep -Seconds 6
& wechatide -c DSH simulator_screenshot --project $p 2>&1 | Out-String