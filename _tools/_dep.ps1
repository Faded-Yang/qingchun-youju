$cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$proj = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$env = 'cloud1-d6gsbkl7h65486073'
function Deploy($f) {
  Write-Host ('===== ' + $f + ' =====')
  & $cli cloud functions inc-deploy --env $env --name gateway --file $f --project $proj 2>&1 | Select-Object -Last 4 | Out-String
}
Deploy 'config.local.js'
Deploy 'lib'
Deploy 'actions'
Deploy 'errors.js'
Deploy 'config.js'