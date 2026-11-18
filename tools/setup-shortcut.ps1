param([switch]$NoStartMenu)

# 生成图标 + 桌面/开始菜单快捷方式。可重复运行。
$root = Split-Path -Parent $PSScriptRoot
$iconDir = Join-Path $root 'assets'
$icon = Join-Path $iconDir 'icon.ico'
if (-not (Test-Path $iconDir)) { New-Item -ItemType Directory -Path $iconDir -Force | Out-Null }
if (-not (Test-Path $icon)) {
    Add-Type -AssemblyName System.Drawing
    $bmp = New-Object System.Drawing.Bitmap 256, 256
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $r = 56; $m = 6
    $p.AddArc($m, $m, $r, $r, 180, 90)
    $p.AddArc(256 - $m - $r, $m, $r, $r, 270, 90)
    $p.AddArc(256 - $m - $r, 256 - $m - $r, $r, $r, 0, 90)
    $p.AddArc($m, 256 - $m - $r, $r, $r, 90, 90)
    $p.CloseFigure()
    $blue = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#2563eb'))
    $g.FillPath($blue, $p)

    $font = New-Object System.Drawing.Font('Microsoft YaHei', 118, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $fmt = New-Object System.Drawing.StringFormat
    $fmt.Alignment = [System.Drawing.StringAlignment]::Center
    $fmt.LineAlignment = [System.Drawing.StringAlignment]::Center
    $white = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::White)
    $g.DrawString([char]0x53F0, $font, $white, (New-Object System.Drawing.RectangleF(0, 0, 256, 256)), $fmt)
    $g.Dispose()

    $pngPath = Join-Path $iconDir 'icon-256.png'
    $bmp.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()

    $png = [System.IO.File]::ReadAllBytes($pngPath)
    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ms)
    $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]1)
    $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0); $bw.Write([Byte]0)
    $bw.Write([UInt16]1); $bw.Write([UInt16]32)
    $bw.Write([UInt32]$png.Length); $bw.Write([UInt32]22)
    $bw.Write($png); $bw.Flush()
    [System.IO.File]::WriteAllBytes($icon, $ms.ToArray())
    Write-Host "已生成图标: $icon"
}

$ws = New-Object -ComObject WScript.Shell
$target = Join-Path $root 'serve.bat'

function New-Lnk([string]$path) {
    $s = $ws.CreateShortcut($path)
    $s.TargetPath = $target
    $s.WorkingDirectory = $root
    $s.IconLocation = "$icon,0"
    $s.Description = '工作台 · 个人工作生活 App'
    $s.WindowStyle = 1
    $s.Save()
}

$desktop = [Environment]::GetFolderPath('Desktop')
$desktopLnk = Join-Path $desktop '工作台.lnk'
New-Lnk $desktopLnk
Write-Host "桌面快捷方式: $desktopLnk"

if (-not $NoStartMenu) {
    $startDir = Join-Path ([Environment]::GetFolderPath('Programs')) '工作台'
    if (-not (Test-Path $startDir)) { New-Item -ItemType Directory -Path $startDir -Force | Out-Null }
    $startLnk = Join-Path $startDir '工作台.lnk'
    New-Lnk $startLnk
    Write-Host "开始菜单快捷方式: $startLnk"
}