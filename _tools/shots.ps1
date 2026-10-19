# Capture current simulator screens for UI review (ASCII only)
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
  publish     = 'pages/publish/publish'
  verify      = 'pages/verify/verify'
  verifyform  = 'pages/verify-form/verify-form'
  schoolpicker= 'pages/school-picker/school-picker'
  profileedit = 'pages/profile-edit/profile-edit'
  messages    = 'pages/messages/messages'
  mylist      = 'pages/mylist/mylist'
  admin       = 'pages/admin/admin'
}

function Shoot($name) {
  $raw = & wechatide -c DSH simulator_screenshot --project $project 2>$null | Out-String
  try { $j = $raw | ConvertFrom-Json } catch { Write-Host ("[skip] " + $name); return }
  if ($j.result.path) {
    Copy-Item $j.result.path (Join-Path $outDir ($name + '.jpg')) -Force
    Write-Host ("[ok] " + $name)
  } else { Write-Host ("[fail] " + $name) }
}

foreach ($k in $tabs.Keys) {
  $p = $tabs[$k]
  $fn = 'function () { wx.switchTab({ url: `/' + $p + '` }) }'
  $null = & wechatide -c DSH automation_evaluate --project $project --fn-source $fn 2>$null
  Start-Sleep -Milliseconds 2600
  Shoot $k
}

foreach ($k in $pages.Keys) {
  $p = $pages[$k]
  $null = & wechatide -c DSH simulator_open_page --project $project --page $p 2>$null
  Start-Sleep -Milliseconds 2800
  Shoot $k
}

Write-Host ("DONE -> " + $outDir)
