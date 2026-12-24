# Fehlersuche

| Problem | Lösung |
|---|---|
| Unraid: `manifest unknown` / `not found` beim Installieren | Den Tag gibt es (noch) nicht, z. B. `latest` vor der ersten Freigabe. `:dev` oder `:beta` verwenden, siehe [Updates und Kanäle](updates.md) |
| Streamer.bot-Log: `[Alert] … fehlgeschlagen` | `AlertUrl` prüfen. Ist `http://UNRAID-IP:8787/health` vom Gaming-PC aus erreichbar? |
| `Zugriff verweigert` (403) | Die IP liegt nicht in `ALLOWED_NETWORKS`. Container-Log prüfen, dort steht die abgelehnte IP. |
| `Alert „xyz“ ist nicht angelegt` | In der Verwaltung unter „Empfangen, aber nicht angelegt“ anlegen |
| „OBS nicht verbunden“ | URL der Browserquelle prüfen, Quelle aktualisieren |
| Nach einem Update fehlen neue Funktionen in OBS (z. B. Position) | Ab 0.1.2 lädt das Overlay automatisch neu. Bei älteren Versionen einmal in der Browserquelle *Eigenschaften → „Cache der aktuellen Seite aktualisieren“* klicken |
| Kein Ton | Browserquelle im OBS-Mixer stumm? „Audio über OBS steuern“ aktiv? |
| Ton doppelt | Browserquelle dupliziert: nur eine Instanz verwenden und per Szene einbinden |
| Widget bleibt leer | Im Browser `http://UNRAID-IP:8787/widgets/<id>/index.html` öffnen und die Konsole (F12) prüfen |
| Upload/Speichern schlägt fehl | Rechte in `/data` prüfen (PUID/PGID), Container-Log ansehen |

Schritte zur Windows-Installation (Protokolle, Status): [Installation unter Windows](installation-windows.md)

---
[← Zur Doku-Übersicht](README.md)
