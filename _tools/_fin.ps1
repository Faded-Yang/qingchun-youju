Set-Location 'C:\Users\95959\WeChatProjects'
git add -A 2>&1 | Out-Null
git rm --cached -q _tools/_m10.txt,_tools/_pv.ps1,_tools/_up3.ps1 2>$null
git commit -q -F _tools/_m10.txt
Remove-Item 'C:\Users\95959\WeChatProjects\_tools\_m10.txt','C:\Users\95959\WeChatProjects\_tools\_pv.ps1','C:\Users\95959\WeChatProjects\_tools\_up3.ps1' -Force -ErrorAction SilentlyContinue
git log --oneline | Select-Object -First 1
'git: ' + (git status --porcelain | Measure-Object).Count
$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
'=== auto-preview ==='
$o = & $cli auto-preview --project $proj 2>&1 | Out-String
if ($o -match '√ auto-preview') { 'AUTO-PREVIEW OK' } else { 'AUTO-PREVIEW FAILED'; $o.Substring([Math]::Max(0,$o.Length-500)) }
'=== preview qr ==='
$qr = 'C:\Users\95959\WeChatProjects\_shots\qr3.bin'
$q = & $cli preview --project $proj --qr-format image --qr-output $qr 2>&1 | Out-String
if (Test-Path $qr) { Copy-Item $qr 'C:\Users\95959\WeChatProjects\_shots\qr3.jpg' -Force; 'QR ok' } else { 'QR failed' }