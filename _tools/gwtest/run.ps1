# 网关差分测试入口
#   .\run.ps1            全量比对
#   .\run.ps1 --case 12  只打印第 12 个用例的结果
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$env:NODE_PATH = Join-Path $here 'node_modules'
node (Join-Path $here 'diff.js') @args
exit $LASTEXITCODE
