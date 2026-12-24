# Dokumentation

Ausführliche Anleitung zum Streamer.bot Alert-Server. Kurzüberblick, Zielgruppe und Voraussetzungen stehen auf der
[Startseite](../README.md).

> [!CAUTION]
> Nur für das lokale Netzwerk – niemals öffentlich im Internet bereitstellen. Siehe [SECURITY.md](../SECURITY.md).

> [!TIP]
> `UNRAID-IP` steht in den Beispielen für die Adresse deines Servers – egal ob Unraid, anderer Docker-Host oder
> Windows-PC (z. B. `192.168.1.50`). Am selben PC geht auch `localhost`.

## Erste Schritte

1. **Installieren** – je nachdem, wo der Server laufen soll:
   - [Unraid](installation-unraid.md) (Template, empfohlen)
   - [Windows-PC](installation-windows.md) (Installer, ohne Docker)
   - [Anderer Docker-Host](installation-docker.md) (docker compose / docker run)
2. [OBS einrichten](obs.md) – eine Browserquelle für alles
3. [Streamer.bot verbinden und Alerts anlegen](alerts.md) – WebSocket oder C#-Skript, Text-Vorlagen, HTML-Alerts,
   Stream Deck, Freigaben

## Bedienung

| Seite | Inhalt |
|---|---|
| [Funktionen im Detail](funktionen.md) | alles, was der Server kann, in einer Liste |
| [Overlays, Widgets und Leinwand](overlays.md) | Overlays pro Szene, Medien im Overlay, Positionieren, Auflösung |
| [Streamer.bot im Detail](streamerbot.md) | Verbindung, Ereignisse, Ereignisspeicher und -bibliothek, Alerts per WebSocket mit Filtern, Konsole |
| [Chat-Overlay](chat.md) | Chat aus Streamer.bot mit Emotes, GIFs, Filtern und Chat-Ereignissen |
| [Webansichten](webansichten.md) | Monitoring-Seiten fürs Tablet: Chat, Ereignisse, Warteschlange, Knöpfe |
| [KI-Zugriff (MCP)](mcp.md) | Claude & Co. im Heimnetz: Stufen, Werkzeuge, Verbinden |

## Eigene Inhalte bauen

| Seite | Inhalt |
|---|---|
| [Widgets bauen](widgets.md) | `widget.json`, Einstellungsfelder, SDK, Ereignisse, Stream-Protokoll |
| [KI-Prompt für Widgets](ki-prompt-widget.md) | fertiger Prompt, um ein Widget mit einer KI zu bauen |
| [Anforderungen an Medien](overlay-typen.md) | Video, Audio, Bild, Text, HTML-Alert, Widget |
| [Beispiel-Widgets](../examples/widgets/) | zum Anschauen und Abwandeln |

## Betrieb

| Seite | Inhalt |
|---|---|
| [Updates und Kanäle](updates.md) | Tags `latest`/`beta`/`dev`, Updates je System, Update-Hinweis |
| [Sicherung und Daten](sicherung.md) | Sicherung in der Verwaltung, automatische Sicherungen, Inhalt des Datenordners |
| [Einstellungen](konfiguration.md) | Umgebungsvariablen für Docker/Unraid |
| [Fehlersuche](fehlersuche.md) | häufige Probleme und Lösungen |
| [Sicherheit](../SECURITY.md) | Empfehlungen, Netzwerkfilter, Windows-Firewall |

## Entwicklung

- [Bauen und Freigeben](entwicklung.md) – Versionen, Kanäle, lokal starten
- [CHANGELOG](../CHANGELOG.md) – alle Änderungen je Version
- [PLANUNG](../PLANUNG.md) – geplante Themen und Ablauf
