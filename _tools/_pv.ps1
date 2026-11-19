$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli auto-preview --project $proj 2>&1 | Out-String
$o.Substring(0, [Math]::Min(2000, $o.Length))