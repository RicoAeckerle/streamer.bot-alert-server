@echo off
setlocal
rem Alert-Server Befehle (Windows):
rem   start, stop, neustart, status, update, kanal latest/beta/dev, passwort, passwort-zuruecksetzen, daten, log
title Alert-Server %*
if not exist "%~dp0mit-windows.txt" goto los
if /i "%~1"=="status" goto los
if /i "%~1"=="log" goto los
rem "Mit Windows" eingerichtet: Die uebrigen Befehle brauchen Administratorrechte
net session >nul 2>&1 && goto los
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%*' -Verb RunAs"
exit /b
:los
"%~dp0node\node.exe" "%~dp0starter.js" %*
if /i "%~1"=="start" exit /b
if /i "%~1"=="neustart" exit /b
if /i "%~1"=="log" exit /b
if /i "%~1"=="daten" exit /b
echo.
pause
