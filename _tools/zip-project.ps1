# =============================================================
# 打包交付：源码与文档 / 答辩素材
# 用法：pwsh -File _tools\zip-project.ps1
# 排除：.git、node_modules、_shots（另包）、_research 下的 apk/素材大目录、*.zip/*.apk/*.tar.gz
# =============================================================
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = Split-Path $PSScriptRoot -Parent
$dist = Join-Path $root '_dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

function New-Zip($outPath, $items, $excludeDirs, $excludeExt) {
  if (Test-Path $outPath) { Remove-Item $outPath -Force }
  $zip = [System.IO.Compression.ZipFile]::Open($outPath, 'Create')
  $count = 0
  foreach ($it in $items) {
    $full = Join-Path $root $it
    if (-not (Test-Path $full)) { continue }
    if (Test-Path $full -PathType Leaf) {
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $full, $it, 'Optimal')
      $count++
      continue
    }
    Get-ChildItem $full -Recurse -File -Force | ForEach-Object {
      $rel = $_.FullName.Substring($root.Length + 1)
      $relc = $rel.Replace('\', '/')
      $skip = $false
      foreach ($ex in $excludeDirs) { if ($relc.StartsWith($ex)) { $skip = $true; break } }
      if (-not $skip) { foreach ($ext in $excludeExt) { if ($relc.ToLower().EndsWith($ext)) { $skip = $true; break } } }
      if (-not $skip) {
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
        $count++
      }
    }
  }
  $zip.Dispose()
  Write-Host ('  {0}  ({1} 个文件, {2:N2} MB)' -f (Split-Path $outPath -Leaf), $count, ((Get-Item $outPath).Length / 1MB))
}

Write-Host '[1] 源码与文档'
New-Zip (Join-Path $dist '青春有局-项目源码与文档.zip') `
  @('miniprogram-1','docs','_tools','需求调研','_research','AGENTS.md','README.md','交付说明.md','.gitignore') `
  @('miniprogram-1/node_modules/','_tools/_mmd_tmp/','_research/apk/','_research/hypergryph/','_research/liquid-glass/','_research/m3x/','_research/mcu/') `
  @('.tar.gz','.apk','.zip')

Write-Host '[2] 答辩素材'
$out2 = Join-Path $dist '青春有局-答辩素材.zip'
if (Test-Path $out2) { Remove-Item $out2 -Force }
$zip = [System.IO.Compression.ZipFile]::Open($out2, 'Create')
$count = 0
Get-ChildItem (Join-Path $root 'docs\report') -Recurse -File -Force | ForEach-Object {
  $rel = $_.FullName.Substring($root.Length + 1)
  [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, 'Optimal')
  $count++
}
$patterns = @('home-*.png','nearby*.png','detail*.png','admin*.png','msg*.png','circles*.png','publish-place.jpg','picker5.jpg','drag-live.png','before-after.png','appicon-512.png')
foreach ($p in $patterns) {
  Get-ChildItem (Join-Path $root '_shots') -Filter $p -File -ErrorAction SilentlyContinue | ForEach-Object {
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, ('_shots/' + $_.Name), 'Optimal')
    $count++
  }
}
$zip.Dispose()
Write-Host ('  {0}  ({1} 个文件, {2:N2} MB)' -f '青春有局-答辩素材.zip', $count, ((Get-Item $out2).Length / 1MB))
Write-Host ('输出目录: ' + $dist)