# Einstellungen (Umgebungsvariablen)

Gilt für Docker und Unraid (im Template teils unter *Erweitert*). Die Windows-Installation braucht keine davon.

| Variable | Standard | Bedeutung |
|---|---|---|
| `ADMIN_PASSWORD` | – | **Pflicht** für die Verwaltung. Wenn du es änderst, werden alle bestehenden Anmeldungen ungültig. |
| `PUID` / `PGID` | `99` / `100` | Besitzer der Dateien in `/data` |
| `TZ` | `Europe/Berlin` | Zeitzone |
| `ALLOWED_NETWORKS` | private Netze¹ | Erlaubte Quell-Netze (kommagetrennt, CIDR). `all` = Filter aus (nicht empfohlen) |
| `MAX_UPLOAD_MB` | `500` | Maximale Dateigröße beim Upload |
| `MAX_WIDGET_MB` | `100` | Maximale entpackte Größe eines Widget-ZIPs |
| `SESSION_MAX_EVENTS` | `5000` | Maximale Einträge im Stream-Protokoll |
| `MCP_MAX_UPLOAD_MB` | `20` | Maximale Dateigröße für Uploads über die KI-Schnittstelle |
| `BACKUPS_MAX` | `20` | Anzahl Sicherungen vor KI-Änderungen |
| `BACKUP_FILE_MAX_MB` | `50` | Größere Dateien werden vor dem Löschen durch die KI nicht mitgesichert |
| `BACKUP_UPLOAD_MAX_MB` | `20480` | Maximale Größe einer hochgeladenen Sicherung (Verwaltung → Einrichtung → Sicherung) |
| `SESSION_DAYS` | `30` | So lange bleibst du angemeldet |
| `PORT` | `8787` | Port im Container |
| `DEFAULT_DURATION_S` | `6` | Standard-Anzeigedauer in Sekunden (Text, Bild, HTML ohne Video) |
| `DEFAULT_VOLUME` | `100` | Standardlautstärke |
| `GAP_S` | `0.5` | Pause zwischen zwei Alerts in Sekunden |
| `MAX_ALERT_S` | `60` | Sicherheitslimit pro Alert in Sekunden |
| `QUEUE_MAX_AGE_S` | `300` | Wartende Alerts verfallen nach so vielen Sekunden, z. B. wenn OBS aus ist (nicht während einer Pause) |
| `QUEUE_MAX` | `100` | Maximale Länge der Warteschlange |
| `HISTORY_MAX` | `50` | Einträge im Verlauf |

¹ `127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, 100.64.0.0/10 (Tailscale), ::1, fc00::/7, fe80::/10`

---
[← Zur Doku-Übersicht](README.md)
