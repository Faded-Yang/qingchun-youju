# =============================================================
# check-all.ps1 —— 一次跑完全部静态检查（有失败就非 0 退出）
#
# 为什么有它：
#   以前每个检查各跑各的，新人 / CI 只跑 node --check 就以为「没问题」，
#   于是「编译能过、运行才炸」的错（未定义 class、缺失绑定方法、图标丢了 mask、
#   require 漏 /index）继续漏到真机上、只能靠截图发现。
#   把门禁收成一条命令，任何一项红了就是不让过。
#
# 跑什么（顺序从小到大，先便宜的、后慢的）：
#   1. check-classes.js           wxml 静态 class 是否有样式定义（全部 24 个 wxml）
#   2. check-wxif.js              wx:elif/wx:else 邻接 + 标签闭合
#   3. check-wxml.js              事件绑定 / usingComponents 路径 / 图标 mask / --md- 残留
#   4. miniprogram-1/_tools/check-services.js  services↔actions、错误码表对账
#      miniprogram-1/_tools/check-studentno.js 学号校验单测（纯函数，误伤成本高）
#   5. node --check               全部 .js 的语法（含 cloudfunctions，排除 node_modules）
#
# ⚠ 编码坑（本项目踩过）：
#   本文件含中文，必须存成 **UTF-8 with BOM**。PowerShell 5.1 在没有 BOM 时按 GBK 读，
#   中文注释会被当成乱码、引号被吃掉，直接语法报错。改完请确认首 3 字节是 EF BB BF。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File _tools\check-all.ps1
#   powershell ... -File _tools\check-all.ps1 -SkipSyntax      # 只跑静态检查，跳过 node --check
#   powershell ... -File _tools\check-all.ps1 -NodePath "C:\Program Files\nodejs\node.exe"
#
# 退出码：0 全部通过；1 有检查失败；2 工具本身跑不起来（找不到 node / 目录不对）
# =============================================================
[CmdletBinding()]
param(
  [string]$NodePath = '',
  [switch]$SkipSyntax
)

$ErrorActionPreference = 'Continue'

$ToolsDir = $PSScriptRoot
$RootDir = Split-Path -Parent $ToolsDir
$Mp1Dir = Join-Path $RootDir 'miniprogram-1'

# ---------- 找 node ----------
# 环境里有两个可用的 node：系统装的和 dsh 运行时自带的。都试一遍，优先系统装的那个。
if ([string]::IsNullOrWhiteSpace($NodePath)) {
  $candidates = @(
    'C:\Program Files\nodejs\node.exe',
    (Join-Path $env:USERPROFILE '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe')
  )
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c) { $NodePath = $c; break }
  }
}

if ([string]::IsNullOrWhiteSpace($NodePath) -or (-not (Test-Path -LiteralPath $NodePath))) {
  Write-Host '[FATAL] 找不到 node.exe。用 -NodePath 指定，或把 node 装到默认位置。'
  exit 2
}
if (-not (Test-Path -LiteralPath $Mp1Dir)) {
  Write-Host ('[FATAL] 找不到小程序目录：' + $Mp1Dir)
  exit 2
}

Write-Host '============================================================='
Write-Host ' 静态检查总入口 · check-all.ps1'
Write-Host (' node    : ' + $NodePath)
$nodeVersion = & $NodePath --version
Write-Host (' version : ' + $nodeVersion)
Write-Host (' 小程序  : ' + $Mp1Dir)
Write-Host '============================================================='

$results = New-Object System.Collections.ArrayList
$fatal = $false

# ---------- 1~4：逐个 node 检查脚本 ----------
$checks = @(
  @{ Name = 'check-classes.js'; File = (Join-Path $ToolsDir 'check-classes.js'); Note = '静态 class 是否有样式定义' },
  @{ Name = 'check-wxif.js';    File = (Join-Path $ToolsDir 'check-wxif.js');    Note = 'wx:if 邻接 + 标签闭合' },
  @{ Name = 'check-wxml.js';    File = (Join-Path $ToolsDir 'check-wxml.js');    Note = '事件绑定 / 组件路径 / 图标 mask / --md- 残留' },
  @{ Name = 'check-services.js';File = (Join-Path $Mp1Dir '_tools\check-services.js'); Note = 'services↔actions / 错误码对账' },
  @{ Name = 'check-studentno.js'; File = (Join-Path $Mp1Dir '_tools\check-studentno.js'); Note = '学号校验纯函数单测（误伤成本最高的一段逻辑）' }
)

foreach ($c in $checks) {
  Write-Host ''
  Write-Host ('===== ' + $c.Name + '（' + $c.Note + '）=====')
  if (-not (Test-Path -LiteralPath $c.File)) {
    Write-Host ('  [FAIL] 脚本不存在：' + $c.File)
    [void]$results.Add([pscustomobject]@{ Name = $c.Name; Ok = $false; Detail = '脚本不存在' })
    continue
  }
  & $NodePath $c.File
  $code = $LASTEXITCODE
  $ok = ($code -eq 0)
  [void]$results.Add([pscustomobject]@{ Name = $c.Name; Ok = $ok; Detail = ('exit=' + $code) })
  if ($ok) {
    Write-Host ('  --> PASS（exit=' + $code + '）')
  } else {
    Write-Host ('  --> FAIL（exit=' + $code + '）')
  }
}

# ---------- 5：node --check 全部 js ----------
Write-Host ''
Write-Host '===== node --check：全部 .js 语法 ====='
if ($SkipSyntax) {
  Write-Host '  （-SkipSyntax：已跳过）'
  [void]$results.Add([pscustomobject]@{ Name = 'node --check'; Ok = $true; Detail = 'skipped' })
} else {
  $jsFiles = @(Get-ChildItem -Path $Mp1Dir -Recurse -File -Filter '*.js' |
    Where-Object { $_.FullName -notmatch '\\node_modules\\' } |
    Sort-Object FullName)
  Write-Host ('  待检查 ' + $jsFiles.Count + ' 个 .js 文件（已排除 node_modules）')

  $bad = 0
  $idx = 0
  foreach ($f in $jsFiles) {
    $idx++
    $out = & $NodePath --check $f.FullName 2>&1
    if ($LASTEXITCODE -ne 0) {
      $bad++
      $rel = $f.FullName.Replace($Mp1Dir + '\', '')
      Write-Host ('  [FAIL] ' + $rel)
      foreach ($line in $out) { Write-Host ('    ' + $line) }
    }
    if (($idx % 20) -eq 0) {
      Write-Host ('  ... ' + $idx + '/' + $jsFiles.Count)
    }
  }

  if ($bad -eq 0) {
    Write-Host ('  --> PASS（' + $jsFiles.Count + ' 个文件语法都对）')
    [void]$results.Add([pscustomobject]@{ Name = 'node --check'; Ok = $true; Detail = ($jsFiles.Count.ToString() + ' files') })
  } else {
    Write-Host ('  --> FAIL（' + $bad + ' 个文件语法错误）')
    [void]$results.Add([pscustomobject]@{ Name = 'node --check'; Ok = $false; Detail = ($bad.ToString() + ' bad') })
  }
}

# ---------- 汇总 ----------
Write-Host ''
Write-Host '============================================================='
Write-Host ' 汇总'
Write-Host '============================================================='
$failedCount = 0
foreach ($r in $results) {
  if ($r.Ok) {
    Write-Host ('  PASS  ' + $r.Name.PadRight(20) + ' ' + $r.Detail)
  } else {
    $failedCount++
    Write-Host ('  FAIL  ' + $r.Name.PadRight(20) + ' ' + $r.Detail)
  }
}
Write-Host ''

if ($fatal -or $failedCount -gt 0) {
  Write-Host ('结果：FAIL —— ' + $failedCount + ' 项失败（修完再提交；不要只看 node --check）')
  exit 1
}
Write-Host '结果：PASS —— 全部检查通过'
exit 0
