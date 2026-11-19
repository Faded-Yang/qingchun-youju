$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$t = 'C:\Users\95959\WeChatProjects\_tools'
function Act($action, $flag, $file) {
  & wechatide -c DSH automation_element_action --project $p --action $action --selector '.nb-head' $flag $file 2>&1 | Out-String
}
Write-Host '=== touchstart ==='
Act 'touchstart' '--touches-file' (Join-Path $t 'ts.json')
Write-Host '=== move1 ==='
Act 'touchmove' '--touches-file' (Join-Path $t 'tm1.json')
Write-Host '=== move2 ==='
Act 'touchmove' '--touches-file' (Join-Path $t 'tm2.json')
Write-Host '=== move3 ==='
Act 'touchmove' '--touches-file' (Join-Path $t 'tm3.json')
Write-Host '=== touchend ==='
Act 'touchend' '--changed-touches-file' (Join-Path $t 'te.json')