@echo off
setlocal
rem Alert-Server Befehle (Windows):
rem   start, stop, neustart, status, update, kanal latest/beta/dev, passwort, passwort-zuruecksetzen, log, deinstallieren
net session >nul 2>&1
if %errorlevel% neq 0 (
  if "%~1"=="" (
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  ) else (
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%*' -Verb RunAs"
  )
  exit /b
)
title Alert-Server %*
if /i "%~1"=="deinstallieren" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1"
  goto :ende
)
"%~dp0node\node.exe" "%~dp0starter.js" %*
:ende
echo.
pause
