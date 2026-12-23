# Alert-Server – Deinstallation (Windows). Aufruf: Startmenü → Alert-Server → Deinstallieren
#Requires -Version 5.1
$ErrorActionPreference = 'Continue'
$HomeDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$TaskName = 'Alert-Server'
$conf = $null
if (Test-Path "$HomeDir\alertserver.json") { $conf = Get-Content "$HomeDir\alertserver.json" -Raw | ConvertFrom-Json }
$dataDir = if ($conf) { $conf.dataDir } else { "$HomeDir\daten" }

Write-Host 'Alert-Server deinstallieren' -ForegroundColor Cyan
$a = Read-Host 'Wirklich deinstallieren? (j/N)'
if (-not ($a -and $a.Trim().ToLower().StartsWith('j'))) { Write-Host 'Abgebrochen.'; return }
$delData = Read-Host "Auch die Daten löschen (Videos, Alerts, Einstellungen in $dataDir)? (j/N)"
$delData = $delData -and $delData.Trim().ToLower().StartsWith('j')

Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if (Test-Path "$HomeDir\server.pid") { $p = (Get-Content "$HomeDir\server.pid" -Raw).Trim(); if ($p -and (Get-Process -Id $p -ErrorAction SilentlyContinue)) { cmd /c "taskkill /PID $p /T /F >nul 2>&1" } }
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
Get-NetFirewallRule -DisplayName 'Alert-Server*' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
Remove-Item (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs\Alert-Server') -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item (Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Alert-Server Verwaltung.url') -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 1
foreach ($item in 'app', 'node', 'logs', 'starter.js', 'alertserver.json', 'server.pid', 'update-request.json', 'update-result.json', 'AlertServer.cmd') {
  Remove-Item (Join-Path $HomeDir $item) -Recurse -Force -ErrorAction SilentlyContinue
}
if ($delData) { Remove-Item $dataDir -Recurse -Force -ErrorAction SilentlyContinue; Write-Host 'Daten gelöscht.' }
else { Write-Host "Daten bleiben erhalten: $dataDir (bei einer neuen Installation wieder verwendbar)." -ForegroundColor Green }
Remove-Item (Join-Path $HomeDir 'uninstall.ps1') -Force -ErrorAction SilentlyContinue
if (-not (Get-ChildItem $HomeDir -Force -ErrorAction SilentlyContinue)) { Remove-Item $HomeDir -Force -ErrorAction SilentlyContinue }
Write-Host 'Alert-Server wurde deinstalliert.' -ForegroundColor Green
