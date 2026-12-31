# Alert-Server – früheres Installationsskript. Seit 0.8.2 gibt es stattdessen AlertServer-Setup.exe.
# Diese Datei bleibt, damit ältere »AlertServer-Installieren.cmd« nicht ins Leere laufen.
$url = 'https://github.com/RicoAeckerle/streamer.bot-alert-server/releases'
Write-Host 'Das Installationsskript wurde durch ein Setup ersetzt.' -ForegroundColor Cyan
Write-Host "Bitte AlertServer-Setup.exe herunterladen und ausführen: $url"
Write-Host 'Eine vorhandene Installation wird übernommen, Daten und Einstellungen bleiben.' -ForegroundColor Green
Start-Process $url
