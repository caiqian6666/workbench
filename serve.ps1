param(
    [int]$Port = 8787,
    [string]$Root = "",
    [string]$DataDir = "",
    [switch]$NoBrowser,
    [switch]$NoExistingCheck
)

$ErrorActionPreference = "Stop"

# ---------- 路径与编码 ----------
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = $PSScriptRoot }
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = (Get-Location).Path }
$Root = [System.IO.Path]::GetFullPath($Root)
if ([string]::IsNullOrWhiteSpace($DataDir)) { $DataDir = $Root }
if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
$DataDir = [System.IO.Path]::GetFullPath($DataDir)

$script:Root       = $Root
$script:DataDir    = $DataDir
$script:DataFile   = Join-Path $DataDir "data.json"
$script:BackupDir  = Join-Path $DataDir "backups"
$script:Utf8       = New-Object System.Text.UTF8Encoding($false)

if (-not (Test-Path $script:BackupDir)) { New-Item -ItemType Directory -Path $script:BackupDir -Force | Out-Null }

# ---------- 小工具 ----------
function Read-Text([string]$path) {
    [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
}

function Write-Text([string]$path, [string]$text) {
    [System.IO.File]::WriteAllText($path, $text, $script:Utf8)
}

function Find-HeaderEnd([byte[]]$b) {
    for ($i = 3; $i -lt $b.Length; $i++) {
        if ($b[$i - 3] -eq 13 -and $b[$i - 2] -eq 10 -and $b[$i - 1] -eq 13 -and $b[$i] -eq 10) { return $i - 3 }
    }
    return -1
}

function Get-Mime([string]$path) {
    switch ([System.IO.Path]::GetExtension($path).ToLower()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css"  { return "text/css; charset=utf-8" }
        ".js"   { return "text/javascript; charset=utf-8" }
        ".mjs"  { return "text/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".svg"  { return "image/svg+xml" }
        ".png"  { return "image/png" }
        ".webm" { return "video/webm" }
        ".mp4"  { return "video/mp4" }
        ".ico"  { return "image/x-icon" }
        ".txt"  { return "text/plain; charset=utf-8" }
        ".md"   { return "text/plain; charset=utf-8" }
        default { return "application/octet-stream" }
    }
}

function Send-Bytes($stream, [byte[]]$bytes) {
    if ($bytes.Length -gt 0) { $stream.Write($bytes, 0, $bytes.Length) }
    $stream.Flush()
}

function Send-Response($stream, [int]$status, [string]$contentType, [byte[]]$body) {
    $reason = switch ($status) {
        200 { "OK" }
        400 { "Bad Request" }
        404 { "Not Found" }
        405 { "Method Not Allowed" }
        500 { "Internal Server Error" }
        default { "OK" }
    }
    $head = "HTTP/1.1 $status $reason`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
    Send-Bytes $stream ([System.Text.Encoding]::ASCII.GetBytes($head))
    Send-Bytes $stream $body
}

function Send-Text($stream, [int]$status, [string]$contentType, [string]$text) {
    Send-Response $stream $status $contentType $script:Utf8.GetBytes($text)
}

function Send-Json($stream, [int]$status, $obj) {
    $json = $obj | ConvertTo-Json -Depth 50 -Compress
    if ($null -eq $json) { $json = "{}" }
    Send-Text $stream $status "application/json; charset=utf-8" $json
}

function Read-Request($stream) {
    $ms = New-Object System.IO.MemoryStream
    $buf = New-Object byte[] 8192
    $headerEnd = -1
    while ($headerEnd -lt 0) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { return $null }
        $ms.Write($buf, 0, $n)
        if ($ms.Length -gt 1048576) { return $null }
        $headerEnd = Find-HeaderEnd $ms.ToArray()
    }
    $all = $ms.ToArray()
    $headerText = [System.Text.Encoding]::UTF8.GetString($all, 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    if ($lines.Count -lt 1) { return $null }
    $parts = $lines[0] -split " "
    if ($parts.Count -lt 2) { return $null }
    $method = $parts[0].ToUpper()
    $target = $parts[1]

    $contentLength = 0
    for ($i = 1; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match '^(?i)Content-Length:\s*(\d+)') { $contentLength = [int]$Matches[1] }
    }

    $bodyStart = $headerEnd + 4
    $body = New-Object System.Collections.Generic.List[byte]
    if ($all.Length -gt $bodyStart) {
        for ($i = $bodyStart; $i -lt $all.Length; $i++) { $body.Add($all[$i]) }
    }
    while ($body.Count -lt $contentLength) {
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { break }
        for ($i = 0; $i -lt $n; $i++) { $body.Add($buf[$i]) }
    }

    return @{
        Method = $method
        Target = $target
        Body   = $body.ToArray()
    }
}

# ---------- 业务处理 ----------
function Get-StatePayload {
    if (-not (Test-Path $script:DataFile)) { return @{ ok = $true; data = $null; brokenBackup = $null } }

    $raw = Read-Text $script:DataFile
    $parsed = $null
    $bad = $false
    if ([string]::IsNullOrWhiteSpace($raw)) {
        $bad = $true
    }
    else {
        try { $parsed = ConvertFrom-Json $raw } catch { $bad = $true }
    }

    if ($bad -or ($null -eq $parsed)) {
        $name = "data.broken-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".json"
        $dest = Join-Path $script:DataDir $name
        $i = 2
        while (Test-Path $dest) {
            $name = "data.broken-" + (Get-Date -Format "yyyyMMdd-HHmmss") + "-$i.json"
            $dest = Join-Path $script:DataDir $name
            $i++
        }
        Move-Item -Force $script:DataFile $dest
        return @{ ok = $true; data = $null; brokenBackup = $name }
    }

    return @{ ok = $true; data = $parsed; brokenBackup = $null }
}

function Save-State($stream, [byte[]]$bodyBytes) {
    $text = $script:Utf8.GetString($bodyBytes)
    $valid = $false
    try {
        $null = ConvertFrom-Json $text
        $valid = $true
    }
    catch { $valid = $false }

    if (-not $valid -or [string]::IsNullOrWhiteSpace($text)) {
        Send-Json $stream 400 @{ ok = $false; error = "JSON 不合法，数据未写入" }
        return
    }

    $tmp = $script:DataFile + ".tmp"
    try {
        # 用户把数据文件设成只读时明确拒绝，而不是绕过（保护数据不被意外覆盖）
        if (Test-Path $script:DataFile) {
            $item = Get-Item $script:DataFile
            if ($item.IsReadOnly) {
                Send-Json $stream 500 @{ ok = $false; error = "数据文件是只读的：请在文件属性里取消「只读」后重试" }
                return
            }
        }
        Write-Text $tmp $text
        Move-Item -Force $tmp $script:DataFile
    }
    catch {
        try { if (Test-Path $tmp) { Remove-Item -Force $tmp } } catch { }
        Send-Json $stream 500 @{ ok = $false; error = ("写入文件失败：" + $_.Exception.Message) }
        return
    }
    Send-Json $stream 200 @{ ok = $true; savedAt = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ss") }
}

function Do-Backup($stream) {
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $name = "data-$stamp.json"
    $dest = Join-Path $script:BackupDir $name
    $i = 2
    while (Test-Path $dest) {
        $name = "data-$stamp-$i.json"
        $dest = Join-Path $script:BackupDir $name
        $i++
    }
    if (Test-Path $script:DataFile) {
        Copy-Item -Force $script:DataFile $dest
    }
    else {
        Write-Text $dest '{ "version": 1 }'
    }
    Send-Json $stream 200 @{ ok = $true; file = $name; path = $dest }
}

function List-Backups($stream) {
    $parts = New-Object System.Collections.Generic.List[string]
    if (Test-Path $script:BackupDir) {
        $files = Get-ChildItem $script:BackupDir -Filter "*.json" -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 300
        foreach ($f in $files) {
            $n = $f.Name.Replace('\', '\\').Replace('"', '\"')
            $parts.Add('{"name":"' + $n + '","size":' + $f.Length + ',"time":"' + $f.LastWriteTime.ToString("yyyy-MM-ddTHH:mm:ss") + '"}')
        }
    }
    $json = '{"ok":true,"files":[' + ($parts -join ',') + ']}'
    Send-Text $stream 200 "application/json; charset=utf-8" $json
}

function Get-Meta($stream) {
    $size = 0
    $mtime = $null
    $exists = Test-Path $script:DataFile
    if ($exists) {
        $f = Get-Item $script:DataFile
        $size = $f.Length
        $mtime = $f.LastWriteTime.ToString("yyyy-MM-ddTHH:mm:ss")
    }
    Send-Json $stream 200 @{
        ok        = $true
        dataFile  = $script:DataFile
        exists    = $exists
        size      = $size
        mtime     = $mtime
        backupDir = $script:BackupDir
        version   = "1.0"
    }
}

function Restore-Backup($stream, [byte[]]$bodyBytes) {
    $name = $null
    try {
        $obj = ConvertFrom-Json $script:Utf8.GetString($bodyBytes)
        $name = $obj.name
    }
    catch { }

    if (-not $name -or $name -notmatch '^data-[0-9]{8}-[0-9]{6}(-[0-9]+)?\.json$') {
        Send-Json $stream 400 @{ ok = $false; error = "备份文件名不合法" }
        return
    }
    $src = Join-Path $script:BackupDir $name
    if (-not (Test-Path $src)) {
        Send-Json $stream 404 @{ ok = $false; error = "找不到这份备份" }
        return
    }
    $content = Read-Text $src
    $valid = $true
    try { $null = ConvertFrom-Json $content } catch { $valid = $false }
    if (-not $valid) {
        Send-Json $stream 400 @{ ok = $false; error = "备份内容不是合法 JSON" }
        return
    }

    # 恢复前先把当前数据另存一份，防手滑
    $guard = "data-" + (Get-Date -Format "yyyyMMdd-HHmmss") + "-pre-restore.json"
    $guardPath = Join-Path $script:BackupDir $guard
    $i = 2
    while (Test-Path $guardPath) {
        $guard = "data-" + (Get-Date -Format "yyyyMMdd-HHmmss") + "-pre-restore-$i.json"
        $guardPath = Join-Path $script:BackupDir $guard
        $i++
    }
    if (Test-Path $script:DataFile) { Copy-Item -Force $script:DataFile $guardPath }

    $tmp = $script:DataFile + ".tmp"
    Write-Text $tmp $content
    Move-Item -Force $tmp $script:DataFile

    Send-Json $stream 200 @{ ok = $true; restored = $name; guard = $guard }
}

function Serve-Static($stream, [string]$urlPath) {
    $rel = $urlPath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($rel)) { $rel = "index.html" }
    $rel = $rel -replace '/', '\'
    $full = [System.IO.Path]::GetFullPath((Join-Path $script:Root $rel))
    if (-not $full.StartsWith($script:Root, [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-Text $stream 404 "text/plain; charset=utf-8" "404"
        return
    }
    if (-not (Test-Path $full -PathType Leaf)) {
        Send-Text $stream 404 "text/plain; charset=utf-8" "404 Not Found: $urlPath"
        return
    }
    $bytes = [System.IO.File]::ReadAllBytes($full)
    Send-Response $stream 200 (Get-Mime $full) $bytes
}

function Handle-Request($stream, $req) {
    $method = $req.Method
    $target = $req.Target
    $urlPath = $target
    $qi = $urlPath.IndexOf('?')
    if ($qi -ge 0) { $urlPath = $urlPath.Substring(0, $qi) }
    try { $urlPath = [System.Uri]::UnescapeDataString($urlPath) } catch { }

    if ($method -eq "GET" -and $urlPath -eq "/api/state") {
        Send-Json $stream 200 (Get-StatePayload)
        return
    }
    if ($method -eq "POST" -and $urlPath -eq "/api/state") {
        Save-State $stream $req.Body
        return
    }
    if ($method -eq "POST" -and $urlPath -eq "/api/backup") {
        Do-Backup $stream
        return
    }
    if ($method -eq "GET" -and $urlPath -eq "/api/backups") {
        List-Backups $stream
        return
    }
    if ($method -eq "GET" -and $urlPath -eq "/api/meta") {
        Get-Meta $stream
        return
    }
    if ($method -eq "POST" -and $urlPath -eq "/api/restore") {
        Restore-Backup $stream $req.Body
        return
    }
    if ($method -eq "POST" -and $urlPath -eq "/api/open-folder") {
        Start-Process explorer.exe $script:DataDir
        Send-Json $stream 200 @{ ok = $true; path = $script:DataDir }
        return
    }
    if ($method -eq "GET") {
        Serve-Static $stream $urlPath
        return
    }
    Send-Json $stream 405 @{ ok = $false; error = "不支持的方法" }
}

# ---------- 启动 ----------

# 已经有一个工作台在跑？直接打开浏览器，不再起第二个（桌面快捷方式会点很多次）
function Test-ExistingServer([int]$port) {
    try {
        $req = [System.Net.WebRequest]::Create("http://127.0.0.1:$port/api/meta")
        $req.Timeout = 800
        $resp = $req.GetResponse()
        $sr = New-Object System.IO.StreamReader($resp.GetResponseStream(), [System.Text.Encoding]::UTF8)
        $body = $sr.ReadToEnd()
        $sr.Close()
        $resp.Close()
        return ($body -match '"ok"\s*:\s*true' -and $body -match 'dataFile')
    }
    catch { return $false }
}

if (-not $NoExistingCheck -and (Test-ExistingServer $Port)) {
    Write-Host ""
    Write-Host "  工作台已经在运行：" -ForegroundColor Green
    Write-Host "  http://127.0.0.1:$Port/" -ForegroundColor Green
    Write-Host "  不用重复启动，直接给你打开页面。" -ForegroundColor DarkGray
    Write-Host ""
    if (-not $NoBrowser) { Start-Process ("http://127.0.0.1:$Port/") | Out-Null }
    Start-Sleep -Milliseconds 800
    exit 0
}

$listener = $null
$usedPort = 0
foreach ($p in @($Port, ($Port + 1), ($Port + 2), ($Port + 3))) {
    try {
        $l = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $p)
        $l.Server.SetSocketOption([System.Net.Sockets.SocketOptionLevel]::Socket, [System.Net.Sockets.SocketOptionName]::ReuseAddress, $true)
        $l.Start()
        $listener = $l
        $usedPort = $p
        break
    }
    catch { }
}

if ($null -eq $listener) {
    Write-Host "端口 $Port-$($Port+3) 都被占用，无法启动。" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "  工作台已启动" -ForegroundColor Green
Write-Host "  地址:  http://127.0.0.1:$usedPort/"
Write-Host "  数据:  $($script:DataFile)"
Write-Host "  备份:  $($script:BackupDir)"
Write-Host "  关闭这个窗口即停止服务。" -ForegroundColor DarkGray
Write-Host ""

if (-not $NoBrowser) { Start-Process ("http://127.0.0.1:$usedPort/") | Out-Null }

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.NoDelay = $true
            $client.ReceiveTimeout = 10000
            $client.SendTimeout = 10000
            $stream = $client.GetStream()
            $req = Read-Request $stream
            if ($null -ne $req) { Handle-Request $stream $req }
        }
        catch {
            # 单个请求出错不影响服务继续运行
        }
        finally {
            # 先优雅关闭发送方向，避免直接 Close 时客户端收到 RST
            try { $client.Client.Shutdown([System.Net.Sockets.SocketShutdown]::Send) } catch { }
            try { $client.Close() } catch { }
        }
    }
}
finally {
    try { $listener.Stop() } catch { }
}
