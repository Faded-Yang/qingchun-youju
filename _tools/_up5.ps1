$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli upload --project $proj --version 1.15.5 --desc 'nearby sheet drag via WXS (view-layer gesture)' 2>&1 | Out-String
if ($o -match 'wxml 编译错误') { 'COMPILE FAIL'; $o.Substring([Math]::Max(0,$o.Length-700)) }
elseif ($o -match '√ upload') { 'UPLOAD OK' } else { $o.Substring([Math]::Max(0,$o.Length-700)) }