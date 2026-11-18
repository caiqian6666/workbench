@echo off
setlocal
title Workbench - temporary public link
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo Building web bundle ...
  powershell -NoProfile -ExecutionPolicy Bypass -File "tools\build-web.ps1"
)

echo.
echo   Starting local static server on port 8088 ...
start "workbench-static" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Minimized -File "tools\serve-dist.ps1" -Port 8088
timeout /t 2 >nul

echo.
echo   Opening a temporary public link.
echo   Keep this window open; closing it stops sharing.
echo   The https://xxxx.app.lhr.life address is printed below.
echo.
ssh -T -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -R 80:localhost:8088 nokey@localhost.run
echo.
echo   Tunnel closed.
pause
