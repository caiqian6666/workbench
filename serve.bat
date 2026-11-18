@echo off
setlocal
chcp 65001 >nul
title Workbench
cd /d "%~dp0"
echo.
echo   Workbench  -  starting local server ...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
if errorlevel 1 (
    echo.
    echo   Failed to start. Please send the red text above to the developer.
    pause
)
endlocal
