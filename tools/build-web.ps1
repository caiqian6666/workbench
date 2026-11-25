# 把网页版需要的文件打包到 dist\，直接把这个文件夹拖到静态托管即可
param([string]$Out = "")

$root = Split-Path -Parent $PSScriptRoot
if (-not $Out) { $Out = Join-Path $root 'dist' }
if (Test-Path $Out) { Remove-Item $Out -Recurse -Force }
New-Item -ItemType Directory -Path $Out | Out-Null

Copy-Item (Join-Path $root 'index.html') $Out
Copy-Item (Join-Path $root 'manifest.webmanifest') $Out
Copy-Item (Join-Path $root 'sw.js') $Out
Copy-Item (Join-Path $root 'css') $Out -Recurse
Copy-Item (Join-Path $root 'js') $Out -Recurse

$assetsOut = Join-Path $Out 'assets'
New-Item -ItemType Directory -Path $assetsOut | Out-Null
foreach ($i in 'icon-192.png', 'icon-512.png') {
    Copy-Item (Join-Path $root "assets\$i") $assetsOut
}

# 宠物立绘（assets\pet\）——网页版也要带上，否则桌宠是破图
$petDir = Join-Path $root 'assets\pet'
if (Test-Path $petDir) {
    Copy-Item $petDir $assetsOut -Recurse
}

$files = Get-ChildItem $Out -Recurse -File
Write-Host ""
Write-Host "  网页版已打包到: $Out" -ForegroundColor Green
Write-Host ("  共 {0} 个文件，{1:N0} KB" -f $files.Count, (($files | Measure-Object Length -Sum).Sum / 1KB))
Write-Host "  下一步：把这个文件夹拖到 Netlify Drop，或者推到 GitHub 开 Pages。" -ForegroundColor DarkGray
Write-Host ""