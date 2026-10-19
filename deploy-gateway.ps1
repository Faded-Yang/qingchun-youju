# =============================================================
# deploy-gateway.ps1 —— 一键部署 gateway 云函数
#
# 为什么用开发者工具自带的 cli.bat，而不是 wechatide 的 cloud_fn_deploy：
#   1. cli.bat 全程无 GUI 确认弹窗，不需要手点"确定"
#   2. 快：增量部署实测 2 秒，完整部署 16 秒
#   3. 完整部署会正确保留 actions/ 和 lib/ 子目录结构
#      （这一点已用 cloud functions download 拉回云端包核对过）
#
# 末尾仍会补一次增量部署，属于冗余保险：幂等操作，坏不了。
#
# 用法（在本机 Windows PowerShell 5.1 下直接跑）：
#   & .\deploy-gateway.ps1            # 完整部署 + 补结构（改了依赖用这个）
#   & .\deploy-gateway.ps1 -FixOnly   # 只补结构（只改了代码用这个，最快）
# =============================================================
param(
  [string]$Project = "C:\Users\95959\WeChatProjects\miniprogram-1",
  [string]$EnvId   = "cloud1-d6gsbkl7h65486073",
  [string]$FnName  = "gateway",
  [switch]$FixOnly
)

$ErrorActionPreference = 'Continue'
$cli    = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
$fnPath = Join-Path $Project ("cloudfunctions\" + $FnName)

if (-not (Test-Path $cli))    { Write-Host "找不到 cli.bat：$cli" -ForegroundColor Red; exit 1 }
if (-not (Test-Path $fnPath)) { Write-Host "找不到云函数目录：$fnPath" -ForegroundColor Red; exit 1 }

if (-not $FixOnly) {
  Write-Host "[1/2] 完整部署（含云端 npm 安装）..." -ForegroundColor Cyan
  $t0 = Get-Date
  $r = & $cli cloud functions deploy --env $EnvId --paths $fnPath --project $Project --remote-npm-install 2>&1 | Out-String
  $dt = [Math]::Round(((Get-Date) - $t0).TotalSeconds, 1)
  if ($r -match 'success|filesCount|√ deploy') {
    Write-Host ("      完成，耗时 " + $dt + " 秒") -ForegroundColor Green
  } else {
    Write-Host "      输出异常：" -ForegroundColor Yellow
    Write-Host $r
  }
}

Write-Host "[2/2] 补子目录结构（冗余保险，幂等）..." -ForegroundColor Cyan
$files = @('actions', 'lib', 'index.js', 'config.js', 'config.json', 'package.json')
$fail = 0
# 注意：连续快速调用会撞上"函数正在更新中"，所以每次之间留 8 秒间隔
foreach ($f in $files) {
  $r = & $cli cloud functions inc-deploy --env $EnvId --name $FnName --file $f --project $Project 2>&1 | Out-String
  if ($r -match 'filesCount') {
    Write-Host ("      OK   " + $f) -ForegroundColor Green
  } else {
    $fail++
    Write-Host ("      失败 " + $f) -ForegroundColor Red
    ($r -split "`n" | Where-Object { $_ -match '×|error|Error|Updating|失败|code' } | Select-Object -First 2) |
      ForEach-Object { Write-Host ("        " + $_.Trim()) -ForegroundColor DarkGray }
  }
  Start-Sleep -Seconds 8
}

if ($fail -eq 0) { Write-Host "`n部署完成。" -ForegroundColor Green } else { Write-Host "`n有 $fail 项失败。" -ForegroundColor Red }

