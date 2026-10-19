# =============================================================
# 一键切换云开发环境
#
# 场景：旧环境停服/不可用，在 mp.weixin.qq.com 新建了一个环境，
#       用这个脚本把项目切过去 —— 改配置 + 部署云函数 + 验证，一条命令。
#
# 为什么切换成本很低：
#   · openid 由 AppID 决定，与环境无关 → 用户身份、管理员白名单全部保留
#   · cloudfunctions/gateway/lib/common.js 里的 withColl() 会在首次写入时
#     自动创建缺失的集合 → 新环境不需要手动建表
#   · 目前库里只有测试数据，无迁移负担
#
# 用法:
#   pwsh -File _tools/switch-cloud-env.ps1 -EnvId cloud1-xxxxxxxx -DryRun    # 先试运行
#   pwsh -File _tools/switch-cloud-env.ps1 -EnvId cloud1-xxxxxxxx           # 正式切换
#   pwsh -File _tools/switch-cloud-env.ps1 -EnvId cloud1-xxxxxxxx -Version 2.0.0 -Desc '切换云环境'
# =============================================================
param(
  [Parameter(Mandatory = $true)][string]$EnvId,
  [string]$Project = (Resolve-Path (Join-Path $PSScriptRoot '..\miniprogram-1')).Path,
  [string]$Cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat',
  [switch]$DryRun,
  [string]$Version = '',
  [string]$Desc = '切换云开发环境'
)

$ErrorActionPreference = 'Continue'
$cfgPath = Join-Path $Project 'config.js'

function Step($t) { Write-Output ('>>> ' + $t) }
function Ok($t) { Write-Output ('    [OK] ' + $t) }
function Warn($t) { Write-Output ('    [!]  ' + $t) }
function Die($t) { Write-Output ('    [X]  ' + $t); exit 1 }

Write-Output '============================================================'
Write-Output ' 切换云开发环境'
Write-Output '============================================================'
Write-Output ('  目标环境 : ' + $EnvId)
Write-Output ('  项目     : ' + $Project)
if ($DryRun) { Write-Output '  模式     : 试运行（不修改任何文件）' }
Write-Output ''

# ---------- 1. 参数与前置检查 ----------
Step '检查入参'
if ($EnvId -notmatch '^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$') { Die '环境 ID 格式看起来不对（应形如 cloud1-xxxxxxxx）' }
if (-not (Test-Path $cfgPath)) { Die ('找不到 config.js: ' + $cfgPath) }
$cfgText = [System.IO.File]::ReadAllText($cfgPath, [System.Text.Encoding]::UTF8)
if ($cfgText -notmatch "CLOUD_ENV:\s*'([^']*)'") { Die 'config.js 里没找到 CLOUD_ENV 字段' }
$oldEnv = $Matches[1]
Ok ('当前环境: ' + $oldEnv)
if ($oldEnv -eq $EnvId) { Warn '目标环境和当前环境相同，脚本会重新部署一次' }

# ---------- 2. 确认新环境在管理侧可见 ----------
Step '确认新环境可访问（IDE 侧）'
$envList = & $Cli cloud env list --project $Project 2>&1 | Out-String
if ($envList -match [regex]::Escape($EnvId)) { Ok '环境在列表中' }
else {
  Warn '环境列表里没找到它'
  Write-Output '       请确认：环境 ID 拼写正确，且该环境属于当前 AppID 的账号'
  if (-not $DryRun) { Die '目标环境不可见，已中止（未修改任何文件）' }
}

if ($DryRun) {
  Write-Output ''
  Write-Output '>>> 试运行结束。以上步骤正式执行时会依次做：'
  Write-Output ('    1. 备份 config.js -> config.js.bak')
  Write-Output ('    2. 把 CLOUD_ENV 从 ' + $oldEnv + ' 改为 ' + $EnvId)
  Write-Output ('    3. 部署 gateway 云函数到新环境')
  Write-Output ('    4. 从小程序侧验证 login 调用')
  Write-Output ('    5. 上传体验版（若指定 -Version）')
  exit 0
}

# ---------- 3. 备份并改写 config.js ----------
Step '备份并改写 config.js'
$bak = $cfgPath + '.bak-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
[System.IO.File]::WriteAllText($bak, $cfgText, [System.Text.UTF8Encoding]::new($true))
Ok ('已备份 -> ' + (Split-Path $bak -Leaf))
$newText = [regex]::Replace($cfgText, "CLOUD_ENV:\s*'[^']*'", ("CLOUD_ENV: '" + $EnvId + "'"))
[System.IO.File]::WriteAllText($cfgPath, $newText, [System.Text.UTF8Encoding]::new($true))
Ok ('CLOUD_ENV 已改为 ' + $EnvId)

# ---------- 4. 部署云函数 ----------
Step '部署 gateway 云函数到新环境'
Write-Output '    （首次部署到新环境可能要 1-2 分钟）'
$dep = & $Cli cloud functions deploy --env $EnvId --name gateway --project $Project --remote-npm-install 2>&1 | Out-String
if ($dep -match '(?i)success|√|成功') { Ok '部署完成' }
else {
  Warn '完整部署输出如下，若失败可改用手动上传：'
  Write-Output $dep
}

# ---------- 5. 从小程序侧验证 ----------
Step '从小程序侧验证（这一步才是真正决定 App 能不能用的）'
$fn = 'function () { return wx.cloud.callFunction({ name: ''gateway'', data: { action: ''login'' } }).then(function (r) { return ''OK''; }).catch(function (e) { var m = String(e.errMsg || e.message); var mm = m.match(/errCode: (-?[0-9]+)/); return ''ERR '' + (mm ? mm[1] : m.slice(0, 80)); }); }'
$r = & wechatide -c DSH automation_evaluate --project $Project --fn-source $fn 2>&1 | Out-String
if ($r -match '"success"\s*:\s*true') {
  $i = $r.IndexOf('{'); $j = $r.Substring($i) | ConvertFrom-Json
  $v = [string]$j.result.result
  if ($v -match 'OK') { Ok '小程序侧调用成功，环境已可用' }
  else { Warn ('小程序侧仍然失败: ' + $v + '  —— 新环境本身也可能不可用，检查控制台') }
} else { Warn '自动化桥接不可用，请在开发者工具里手动验证' }

# ---------- 6. 上传体验版 ----------
if ($Version) {
  Step ('上传体验版 ' + $Version)
  $up = & $Cli upload --project $Project --version $Version --desc $Desc 2>&1 | Out-String
  if ($up -match '(?i)success|√ upload') { Ok '上传成功' } else { Warn $up }
}

Write-Output ''
Write-Output '============================================================'
Write-Output ' 完成。回滚方式：把 config.js.bak-* 覆盖回 config.js 即可'
Write-Output ' 全量体检：pwsh -File _tools/cloud-health.ps1'
Write-Output '============================================================'
