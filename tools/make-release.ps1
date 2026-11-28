# 把电脑版 + 网页版 + 文档打成一个可以直接发人的 zip
param([string]$Version = "1.3", [string]$OutDir = "")

$root = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $root 'release' }
$name = "工作台-v$Version"
$stage = Join-Path $OutDir $name
$zip = Join-Path $OutDir "$name.zip"

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
if (Test-Path $zip) { Remove-Item $zip -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

# 0) 先重新打包网页版
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'tools\build-web.ps1') | Out-Null

# 1) 电脑版
$desktop = Join-Path $stage '电脑版'
New-Item -ItemType Directory -Path $desktop -Force | Out-Null
Copy-Item (Join-Path $root 'index.html') $desktop
Copy-Item (Join-Path $root 'serve.bat') $desktop
Copy-Item (Join-Path $root 'serve.ps1') $desktop
Copy-Item (Join-Path $root 'css') $desktop -Recurse
Copy-Item (Join-Path $root 'js') $desktop -Recurse
$assets = Join-Path $desktop 'assets'
New-Item -ItemType Directory -Path $assets -Force | Out-Null
Get-ChildItem (Join-Path $root 'assets') -File | Where-Object { $_.Name -like 'icon*' } | Copy-Item -Destination $assets
# 宠物素材（assets\pet\ 整个目录：立绘 + 大肥鱼五段动画 + 表情包），漏了电脑版会破图
$petAssets = Join-Path $root 'assets\pet'
if (Test-Path $petAssets) { Copy-Item $petAssets $assets -Recurse }
$tools = Join-Path $desktop 'tools'
New-Item -ItemType Directory -Path $tools -Force | Out-Null
Copy-Item (Join-Path $root 'tools\setup-shortcut.ps1') $tools

# 2) 网页版（dist 内容）
Copy-Item (Join-Path $root 'dist') (Join-Path $stage '网页版') -Recurse

# 3) 文档
$docs = Join-Path $stage '文档'
New-Item -ItemType Directory -Path $docs -Force | Out-Null
foreach ($d in 'README.md', '部署到网上.md', '验收结果.md', 'PRD.md', '设计稿-页面结构与交互.md', '开发计划.md') {
    if (Test-Path (Join-Path $root $d)) { Copy-Item (Join-Path $root $d) $docs }
}

# 4) 说明
$readme = @"
工作台 v$Version —— 个人工作生活 App
====================================

这个压缩包里有两种跑法，按需要选一个就行：

【一】电脑版（Windows，双击就能用）
  进「电脑版」文件夹，双击 serve.bat。
  浏览器会自动打开 http://127.0.0.1:8787/
  数据存在「电脑版」文件夹里的 data.json，关掉命令行窗口就退出。
  首次使用想要桌面图标：右键 tools\setup-shortcut.ps1 →「使用 PowerShell 运行」。

【二】网页版（手机 / Mac / 任何电脑，不用安装）
  把「网页版」文件夹里的内容传到任意静态托管（Netlify、GitHub Pages、自己的服务器），
  得到一个网址，手机浏览器打开即可；可以「添加到主屏幕」当 App 用。
  数据存在访问者自己的浏览器里，换设备请用「导出备份文件 / 从文件恢复」。
  详细步骤见「文档\部署到网上.md」。

【三】两个版本的关系
  同一套代码，启动时会自动判断：
  - 有本地服务 → 数据写 data.json（电脑版）
  - 没有（放网上）→ 数据写浏览器本地存储（网页版）

注意事项
--------
- 数据默认不在压缩包里（data.json 是你自己的，打包时没有带出）。
- 电脑版只支持 Windows（依赖系统自带的 PowerShell）。
- 浏览器建议用较新版本的 Chrome / Edge / Safari。

版本：v$Version
"@
[IO.File]::WriteAllText((Join-Path $stage '使用说明.txt'), ($readme -replace "`r?`n", "`r`n"), (New-Object Text.UTF8Encoding($true)))

# 5) 压缩
Compress-Archive -Path $stage -DestinationPath $zip -CompressionLevel Optimal

$size = (Get-Item $zip).Length
$count = (Get-ChildItem $stage -Recurse -File | Measure-Object).Count
""
"  打包完成: $zip"
"  共 $count 个文件，压缩后 {0:N0} KB" -f ($size / 1KB)
""