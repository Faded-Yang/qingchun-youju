$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$env = 'C:\Users\95959\WeChatProjects' ; $e = 'cloud1-d6gsbkl7h65486073'
Write-Host '===== lib retry ====='
$o = & $cli cloud functions inc-deploy --env $e --name gateway --file lib --project $proj 2>&1 | Out-String
$o.Substring(0, [Math]::Min(2500, $o.Length))