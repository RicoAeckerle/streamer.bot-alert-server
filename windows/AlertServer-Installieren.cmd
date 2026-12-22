@echo off
setlocal
rem Alert-Server - Installation bzw. Reparatur/Aktualisierung unter Windows (ohne Docker).
rem Laedt das aktuelle Installationsskript von GitHub und fuehrt es mit Administratorrechten aus.
net session >nul 2>&1
if %errorlevel% neq 0 (
  echo Administratorrechte werden angefragt ...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
title Alert-Server Installation
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; $f=Join-Path $env:TEMP 'alertserver-install.ps1'; Invoke-WebRequest -UseBasicParsing 'https://raw.githubusercontent.com/RicoAeckerle/streamer.bot-alert-server/main/windows/install.ps1' -OutFile $f; & $f"
echo.
pause
