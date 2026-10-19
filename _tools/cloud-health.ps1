# =============================================================
# 云开发体检：把「小程序侧云开发是否可用」一次查清
#
# 为什么要分开查：小程序端和 IDE 端用的是两套凭证，
#   IDE 侧（本脚本前半段）读的是元数据，即使环境停服也能读到；
#   小程序侧（后半段）才是真正决定 App 能不能用的那条链路。
# 两边结果不一致 = 环境状态问题，不是代码问题。
#
# 用法:  pwsh -File _tools/cloud-health.ps1
# =============================================================
param(
  [string]$Project = (Resolve-Path (Join-Path $PSScriptRoot '..\miniprogram-1')).Path,
  [string]$Cli = 'C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat'
)

$ErrorActionPreference = 'Continue'
$ok = 0
$bad = 0

function Line($t) { Write-Output $t }
function Pass($t) { $script:ok++;  Write-Output ('  [OK]   ' + $t) }
function Fail($t) { $script:bad++; Write-Output ('  [FAIL] ' + $t) }
function Info($t) { Write-Output ('  [--]   ' + $t) }

$appid = 'unknown'
$envId = 'unknown'
try {
  $pc = Get-Content (Join-Path $Project 'project.config.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $appid = $pc.appid
} catch {}
try {
  $cfg = [System.IO.File]::ReadAllText((Join-Path $Project 'config.js'), [System.Text.Encoding]::UTF8)
  if ($cfg -match "CLOUD_ENV:\s*'([^']*)'") { $envId = $Matches[1] }
} catch {}

Line '============================================================'
Line ' 云开发体检'
Line '============================================================'
Info ('项目      : ' + $Project)
Info ('AppID     : ' + $appid)
Info ('云环境    : ' + $envId)
Line ''

# ---------- 1. IDE 侧：环境是否存在 ----------
Line '[1/4] IDE 侧 · 云环境列表'
$r = & $Cli cloud env list --project $Project 2>&1 | Out-String
if ($r -match [regex]::Escape($envId)) { Pass ('环境 ' + $envId + ' 存在（管理侧可见）') }
else { Fail '环境列表里找不到配置的环境，检查 config.js 的 CLOUD_ENV' }

# ---------- 2. IDE 侧：云函数是否存在 ----------
Line ''
Line '[2/4] IDE 侧 · 云函数状态'
$r2 = & $Cli cloud functions list --env $envId --project $Project 2>&1 | Out-String
if ($r2 -match 'gateway') { Pass '云函数 gateway 已部署' } else { Fail '云函数 gateway 不存在，需要重新部署' }
$r3 = & $Cli cloud functions info --env $envId --names gateway --project $Project 2>&1 | Out-String
if ($r3 -match 'Active') { Pass '云函数状态 Active' } elseif ($r3 -match 'gateway') { Fail '云函数状态异常（见上方输出）' }

# ---------- 3. 小程序侧：callFunction ----------
Line ''
Line '[3/4] 小程序侧 · wx.cloud.callFunction'
$fn = 'function () { return wx.cloud.callFunction({ name: ''gateway'', data: { action: ''login'' } }).then(function (r) { return ''OK|'' + (r.result && r.result.ok === false ? ''biz-fail'' : ''ok''); }).catch(function (e) { var m = String(e.errMsg || e.message); var mm = m.match(/errCode: (-?[0-9]+)/); return ''ERR|'' + (mm ? mm[1] : m.slice(0, 80)); }); }'
$r4 = & wechatide -c DSH automation_evaluate --project $Project --fn-source $fn 2>&1 | Out-String
if ($r4 -match '"success"\s*:\s*true') {
  $i = $r4.IndexOf('{'); $j = $r4.Substring($i) | ConvertFrom-Json
  $val = [string]$j.result.result
  $code = ([regex]::Match($val, '-?[0-9]{5,}')).Value
  if ($val -match 'OK\|') {
    Pass ('小程序侧调用成功（' + ([regex]::Match($val, 'OK\|([A-Za-z0-9_-]+)')).Groups[1].Value + '）')
  } else {
    Fail ('小程序侧调用失败，错误码 ' + $code)
    Line '         ↑ 这一条才是决定 App 能不能用的。IDE 侧全 OK 而这里失败 = 环境状态问题。'
  }
} else { Info '自动化桥接不可用（开发者工具没开或需 cli auto），跳过' }

# ---------- 4. 小程序侧：database ----------
Line ''
Line '[4/4] 小程序侧 · wx.cloud.database'
$fn2 = 'function () { return wx.cloud.database().collection(''activities'').count().then(function (r) { return ''OK|total='' + r.total; }).catch(function (e) { var m = String(e.errMsg || e.message); var mm = m.match(/errCode: (-?[0-9]+)/); return ''ERR|'' + (mm ? mm[1] : m.slice(0, 80)); }); }'
$r5 = & wechatide -c DSH automation_evaluate --project $Project --fn-source $fn2 2>&1 | Out-String
if ($r5 -match '"success"\s*:\s*true') {
  $i2 = $r5.IndexOf('{'); $j2 = $r5.Substring($i2) | ConvertFrom-Json
  $val2 = [string]$j2.result.result
  $code2 = ([regex]::Match($val2, '-?[0-9]{5,}')).Value
  if ($val2 -match 'OK\|') {
    Pass ('小程序侧数据库可用（' + ([regex]::Match($val2, 'OK\|([A-Za-z0-9_=]+)')).Groups[1].Value + '）')
  } else { Fail ('小程序侧数据库不可用，错误码 ' + $code2) }
} else { Info '自动化桥接不可用，跳过' }

# ---------- 结论 ----------
Line ''
Line '============================================================'
if ($bad -eq 0 -and $ok -gt 0) {
  Line (' 结论：云开发正常（' + $ok + ' 项通过）')
} elseif ($bad -eq 0) {
  Line ' 结论：无法判定（自动化桥接不可用，请在开发者工具里重跑）'
} else {
  Line (' 结论：有 ' + $bad + ' 项失败（' + $ok + ' 项通过）')
  Line ''
  Line ' 如果 IDE 侧通过、小程序侧失败 → 环境状态问题，去控制台检查：'
  Line '   mp.weixin.qq.com → 云开发 → 环境列表 → 看是否提示「已停服 / 超出套餐 / 已隔离」'
  Line '   常见错误码语义：ENV_SUSPENDED（环境已停服，用量超套餐）'
}
Line '============================================================'
exit $bad
