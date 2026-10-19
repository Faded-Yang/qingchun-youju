# 串行截图复核：12 个页面 + 路由双查 + 丢弃重拍
#
#   用法: pwsh -File _tools\shots.ps1 [输出目录]
#
# 为什么每张图前后各查一次 currentPage：
#   simulator_open_page 之后页面往往还在编译/首屏渲染，抢到的帧可能整张是空白。
#   旧脚本靠「前后 route 一致 + 最多重拍 4 次」解决，这里保留该守卫。
# 为什么必须串行：
#   多个进程驱动同一个模拟器窗口时守卫命中率会掉到 0（拍到别人的页面）。
$project = 'C:\Users\95959\WeChatProjects\miniprogram-1'
$outDir  = $args[0]
if (-not $outDir) { $outDir = 'C:\Users\95959\WeChatProjects\_shots\now' }
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$tabs = [ordered]@{
  home    = 'pages/home/home'
  circles = 'pages/circles/circles'
  me      = 'pages/me/me'
  nearby  = 'pages/nearby/nearby'
}
$pages = [ordered]@{
  publish      = 'pages/publish/publish'
  verify       = 'pages/verify/verify'
  verifyform   = 'pages/verify-form/verify-form'
  schoolpicker = 'pages/school-picker/school-picker'
  profileedit  = 'pages/profile-edit/profile-edit'
  messages     = 'pages/messages/messages'
  mylist       = 'pages/mylist/mylist'
  admin        = 'pages/admin/admin'
}

function Get-Route {
  $raw = & wechatide -c DSH automation_runtime_info --project $project --action currentPage 2>$null | Out-String
  try {
    $j = $raw | ConvertFrom-Json
    $r = $j.result.route
    if (-not $r) { $r = $j.result.path }
    if ($r) { return ($r -split '\?')[0] }
  } catch { }
  return ''
}

function Shoot($name, $expectPath) {
  for ($try = 1; $try -le 4; $try++) {
    $before = Get-Route
    if ($before -and $before -ne $expectPath) {
      Write-Host ('  [' + $name + '] route mismatch (' + $before + '), retry ' + $try + '/4')
      Start-Sleep -Milliseconds 1500
      continue
    }
    Start-Sleep -Milliseconds 2200
    $raw = & wechatide -c DSH simulator_screenshot --project $project 2>$null | Out-String
    $after = Get-Route
    if ($after -and $after -ne $expectPath) { continue }
    try { $j = $raw | ConvertFrom-Json } catch { continue }
    if (-not $j.result.path) { continue }
    Copy-Item $j.result.path (Join-Path $outDir ($name + '.jpg')) -Force
    Write-Host ('  [' + $name + '] OK ' + $j.result.imageWidth + 'x' + $j.result.imageHeight)
    return
  }
  Write-Host ('  [' + $name + '] !! 4 次都没拍到干净的一帧')
}

foreach ($k in $tabs.Keys) {
  $p = $tabs[$k]
  $fn = 'function () { wx.switchTab({ url: `/' + $p + '` }) }'
  $null = & wechatide -c DSH automation_evaluate --project $project --fn-source $fn 2>$null
  Start-Sleep -Milliseconds 2600
  Shoot $k $p
}

foreach ($k in $pages.Keys) {
  $p = $pages[$k]
  $null = & wechatide -c DSH simulator_open_page --project $project --page $p 2>$null
  Start-Sleep -Milliseconds 2600
  Shoot $k $p
}

Write-Host ('DONE -> ' + $outDir)