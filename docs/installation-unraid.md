# Installation auf Unraid

Getestet und empfohlen. Das Template stellt alle Einstellungen bereit, die Daten liegen in einem Ordner unter
`appdata` und bleiben bei Updates erhalten.

## 1. Template einrichten (einmalig)
Unraid → oben rechts **Terminal** öffnen und einfügen:
```bash
wget -O /boot/config/plugins/dockerMan/templates-user/my-streamerbot-alert-server.xml https://raw.githubusercontent.com/RicoAeckerle/streamer.bot-alert-server/main/unraid/streamerbot-alert-server.xml
```
Alternativ die Datei [`unraid/streamerbot-alert-server.xml`](../unraid/streamerbot-alert-server.xml) herunterladen und
über die Freigabe `flash` nach `config/plugins/dockerMan/templates-user/` kopieren.

## 2. Container anlegen
*Docker* → **Add Container** → oben bei *Template* **`streamerbot-alert-server`** auswählen:

| Feld | Wert | |
|---|---|---|
| Repository | `ghcr.io/ricoaeckerle/streamer.bot-alert-server:latest` | Tag nach Wunsch, siehe [Updates und Kanäle](updates.md) |
| WebUI-Port | `8787` | frei wählbar |
| **Daten (persistent)** | `/mnt/user/appdata/streamerbot-alert-server` | **alle** Benutzerdaten, diesen Ordner sichern |
| **Admin-Passwort** | *dein Passwort* | Pflicht |
| PUID / PGID | `99` / `100` | Unraid-Standard (nobody:users) |
| Zeitzone | `Europe/Berlin` | |
| *Erweitert:* Max. Upload (MB) | `500` | |
| *Erweitert:* Erlaubte Netze | leer | leer = nur private Netze |

**Apply**, dann im Docker-Tab auf das Icon → **WebUI** klicken (oder `http://UNRAID-IP:8787` öffnen) und anmelden.
Beim ersten Start werden ein **Beispiel-Alert** mit Beispielvideo und sechs **Beispiel-Widgets** angelegt.
Du kannst sie löschen, sie kommen nicht wieder.

> [!NOTE]
> Solange es noch keine freigegebene Version gibt, existiert `:latest` noch nicht – dann im Feld *Repository*
> `:beta` eintragen (siehe [Updates und Kanäle](updates.md)).

## Updates
*Docker* → **Check for Updates** → **Update**. Dein Datenordner bleibt dabei **vollständig erhalten**.
Gespeicherte Daten aus älteren Versionen werden beim Start automatisch in das neue Format übernommen.
Mehr: [Updates und Kanäle](updates.md)

## Datensicherung
Das Plugin **Appdata Backup** sichert den Ordner `/mnt/user/appdata/streamerbot-alert-server` automatisch mit.
Zusätzlich gibt es die Sicherung in der Verwaltung – siehe [Sicherung und Daten](sicherung.md).

## Weiter
[OBS einrichten](obs.md) → [Streamer.bot verbinden und Alerts anlegen](alerts.md)

---
[← Zur Doku-Übersicht](README.md)
