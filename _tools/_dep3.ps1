$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$e = 'cloud1-d6gsbkl7h65486073'
function Dep($f) {
  for ($i = 1; $i -le 3; $i++) {
    $o = & $cli cloud functions inc-deploy --env $e --name gateway --file $f --project $proj 2>&1 | Out-String
    if ($o -match 'filesCount' -or $o -match 'packSize') { Write-Host ('OK ' + $f); return }
    Write-Host ('retry ' + $i + ' ' + $f)
    Start-Sleep -Seconds 2
  }
  Write-Host ('FAIL ' + $f)
  $o.Substring(0, [Math]::Min(600, $o.Length))
}
Dep 'actions'
Dep 'errors.js'