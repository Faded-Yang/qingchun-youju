Set-Location 'C:\Users\95959\WeChatProjects'
git add -A 2>&1 | Out-Null
git rm --cached -q _tools/_m11.txt 2>$null
git commit -q -F _tools/_m11.txt
Remove-Item 'C:\Users\95959\WeChatProjects\_tools\_m11.txt' -Force -ErrorAction SilentlyContinue
git log --oneline | Select-Object -First 1
$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli upload --project $proj --version 1.15.4 --desc 'nearby sheet drag fixed; messages sheet; verify sheet' 2>&1 | Out-String
if ($o -match '√ upload') { 'UPLOAD OK' } else { 'UPLOAD FAIL'; $o.Substring([Math]::Max(0,$o.Length-700)) }
$a = & $cli auto-preview --project $proj 2>&1 | Out-String
if ($a -match '√ auto-preview') { 'AUTO-PREVIEW OK' } else { 'AUTO-PREVIEW FAIL'; $a.Substring([Math]::Max(0,$a.Length-500)) }
$q = & $cli preview --project $proj --qr-format image --qr-output 'C:\Users\95959\WeChatProjects\_shots\qr4.bin' 2>&1 | Out-String
if (Test-Path 'C:\Users\95959\WeChatProjects\_shots\qr4.bin') { Copy-Item 'C:\Users\95959\WeChatProjects\_shots\qr4.bin' 'C:\Users\95959\WeChatProjects\_shots\qr4.jpg' -Force; 'QR OK' } else { 'QR FAIL' }