$p = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$t = 'C:\Users\95959\WeChatProjects\_tools'
function Act($action, $flag, $file) {
  & wechatide -c DSH automation_element_action --project $p --action $action --selector '.nb-head' $flag $file 2>&1 | Out-String
}
Act 'touchstart' '--touches-file' (Join-Path $t 'ts.json')
Start-Sleep -Milliseconds 100
Act 'touchmove' '--touches-file' (Join-Path $t 'tm2.json')
Start-Sleep -Milliseconds 100
Act 'touchmove' '--touches-file' (Join-Path $t 'tm3.json')
Start-Sleep -Milliseconds 120
Act 'touchend' '--changed-touches-file' (Join-Path $t 'te.json')
Start-Sleep -Seconds 1
& wechatide -c DSH simulator_screenshot --project $p 2>&1 | Out-String