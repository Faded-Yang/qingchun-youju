$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli upload --project $proj --version 1.15.3 --desc 'nearby sheet drag via WXS; messages sheet; verify sheet' 2>&1 | Out-String
if ($o -match 'wxml 编译错误') { Write-Host 'WXS/WXML STILL FAILING'; $o.Substring([Math]::Max(0,$o.Length-900)) }
elseif ($o -match '√ upload') { Write-Host 'UPLOAD OK' }
else { $o.Substring([Math]::Max(0,$o.Length-900)) }