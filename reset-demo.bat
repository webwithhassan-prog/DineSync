@echo off
title Reset DineSync demo
cd /d "%~dp0"
rem Puts the demo restaurant back to a fresh, busy state and starts DineSync. Sign-ins are kept.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0reset-demo.ps1" %*
echo.
if errorlevel 1 (
  echo The demo was not reset. Read the message above.
) else (
  echo You can close this window. DineSync keeps running until you double-click stop.bat.
)
pause
