$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli upload --project $proj --version 1.15.8 --desc 'nearby sheet drag via WXS (view-layer, no setData)' 2>&1 | Out-String
if ($o -match '√ upload') { 'UPLOAD OK' } else { $o.Substring([Math]::Max(0,$o.Length-600)) }
$a = & $cli auto-preview --project $proj 2>&1 | Out-String
if ($a -match '√ auto-preview') { 'AUTO-PREVIEW OK' } else { 'AUTO-PREVIEW FAIL' }