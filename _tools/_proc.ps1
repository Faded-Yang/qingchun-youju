Get-Process | Where-Object { $_.ProcessName -match 'wechat-devtools-mcp|node' } | Select-Object Id,ProcessName,StartTime | Format-Table -AutoSize | Out-String
'--- port 9420 ---'
Get-NetTCPConnection -LocalPort 9420 -ErrorAction SilentlyContinue | Select-Object State,OwningProcess | Format-Table -AutoSize | Out-String