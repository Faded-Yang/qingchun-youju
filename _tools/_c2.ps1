$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
& wechatide -c DSH get_simulator_console --project $p --command 'grep -n .' 2>&1 | Out-String