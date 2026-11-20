Set-Location 'C:\Users\95959\WeChatProjects'
git add -A 2>&1 | Out-Null
git rm --cached -q _tools/_m27.txt 2>$null
git commit -q -F _tools/_m27.txt
Remove-Item 'C:\Users\95959\WeChatProjects\_tools\_m27.txt' -Force -ErrorAction SilentlyContinue
git log --oneline | Select-Object -First 1
$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$o = & $cli upload --project $proj --version 1.15.15 --desc 'hidden admin gate (long-press version) + single version source' 2>&1 | Out-String
if ($o -match '√ upload') { 'UPLOAD OK' } else { $o.Substring([Math]::Max(0,$o.Length-600)) }
$a = & $cli auto-preview --project $proj 2>&1 | Out-String
if ($a -match '√ auto-preview') { 'AUTO-PREVIEW OK' } else { 'AUTO-PREVIEW FAIL' }