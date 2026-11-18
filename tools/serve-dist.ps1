param(
    [int]$Port = 8088,
    [string]$Root = ""
)

# 只读静态服务：给网页版用（没有 /api，不碰 data.json）
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = Join-Path (Split-Path -Parent $PSScriptRoot) 'dist' }
$Root = [System.IO.Path]::GetFullPath($Root)
if (-not (Test-Path $Root)) { Write-Host "No dist folder: $Root" -ForegroundColor Red; exit 1 }

function Get-Mime([string]$p) {
    switch ([System.IO.Path]::GetExtension($p).ToLower()) {
        ".html" { "text/html; charset=utf-8" }
        ".css"  { "text/css; charset=utf-8" }
        ".js"   { "text/javascript; charset=utf-8" }
        ".json" { "application/json; charset=utf-8" }
        ".webmanifest" { "application/manifest+json; charset=utf-8" }
        ".png"  { "image/png" }
        ".svg"  { "image/svg+xml" }
        ".ico"  { "image/x-icon" }
        default { "application/octet-stream" }
    }
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { Write-Host "Port $Port is busy." -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "  Static server ready: http://127.0.0.1:$Port/" -ForegroundColor Green
Write-Host "  Root: $Root"
Write-Host ""

while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
        $stream = $client.GetStream()
        $buf = New-Object byte[] 8192
        $n = $stream.Read($buf, 0, $buf.Length)
        if ($n -le 0) { $client.Close(); continue }
        $head = [System.Text.Encoding]::ASCII.GetString($buf, 0, $n)
        $path = ($head -split "`r`n")[0] -split " " | Select-Object -Index 1
        if (-not $path) { $path = "/" }
        $path = $path.Split("?")[0]
        if ($path -eq "/") { $path = "/index.html" }
        $rel = $path.TrimStart("/") -replace "/", "\"
        $full = [System.IO.Path]::GetFullPath((Join-Path $Root $rel))
        $status = "200 OK"
        $ct = "text/plain; charset=utf-8"
        $body = [byte[]]@()
        if (-not $full.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $full -PathType Leaf)) {
            $status = "404 Not Found"
            $body = [System.Text.Encoding]::UTF8.GetBytes("404")
        } else {
            $ct = Get-Mime $full
            $body = [System.IO.File]::ReadAllBytes($full)
        }
        $resp = "HTTP/1.1 $status`r`nContent-Type: $ct`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
        $hb = [System.Text.Encoding]::ASCII.GetBytes($resp)
        $stream.Write($hb, 0, $hb.Length)
        if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
        $stream.Flush()
    } catch { }
    finally { try { $client.Client.Shutdown([System.Net.Sockets.SocketShutdown]::Send) } catch { }; try { $client.Close() } catch { } }
}