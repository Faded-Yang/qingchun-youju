# =============================================================
# _tools/unittest/run.ps1 —— 单元测试薄包装
#   .\run.ps1            跑全部 4 个 *.test.js（98 用例）
#   .\run.ps1 format     只跑文件名含 format 的
# 实际入口是同目录 run-tests.js；这里只为统一「pwsh -File 某 run.ps1」的验收方式。
# =============================================================
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
node (Join-Path $here 'run-tests.js') @args
exit $LASTEXITCODE
