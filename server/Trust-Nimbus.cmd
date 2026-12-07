@echo off
rem Run once per server, before Setup: right-click, Run as administrator.
rem Makes Windows trust the Nimbus release certificate (see Trust-NimbusRelease.ps1).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Trust-NimbusRelease.ps1"
echo.
pause
