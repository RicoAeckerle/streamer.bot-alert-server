# Changelog

## 0.1.0 – noch nicht veröffentlicht

Erste Version als Docker-Image.

- Alert-Server mit Warteschlange, OBS-Overlay (eine Browserquelle) und Server-Sent Events
- Verwaltung mit Passwortschutz: Alerts, Medien-Upload, Warteschlange und Verlauf, CSS-Editor, Einrichtungshilfe
- Text-Vorlagen mit Variablen aus Streamer.bot, Anzeige der zuletzt empfangenen Variablen
- Unbekannte Alert-Namen werden zum Anlegen angeboten
- Test als Vorschau oder live an OBS
- Zufällige Medienauswahl, Pause-Schalter, Alerts einzeln aktivierbar
- Alle Benutzerdaten unter `/data` (persistent), PUID/PGID, Datenformat mit Versionsnummer
- Netzwerkfilter `ALLOWED_NETWORKS` (Standard: nur private Netze)
- Streamer.bot-Code (`SendAlert.cs`), der alle Trigger-Variablen überträgt
- Unraid-Template, Build-Workflow (nur bei Versions-Tags)
