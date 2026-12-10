@echo off
title DineSync
cd /d "%~dp0"
rem Starts DineSync for phones and tablets on the same Wi-Fi. Use "run.bat -Local" for this computer only.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" %*
echo.
if errorlevel 1 (
  echo DineSync could not start. Read the message above.
) else (
  echo You can close this window. DineSync keeps running until you double-click stop.bat.
)
pause
