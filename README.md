# Streamer.bot Alert-Server

Selbst gehosteter Alert- und Overlay-Server für **Streamer.bot** und **OBS**. Alle Alerts, eigenen Overlays und
der Chat laufen über **eine einzige OBS-Browserquelle**, die Verwaltung läuft im Browser. Der Server läuft bei dir
im Heimnetz, ohne Cloud-Dienst und ohne Konto.

> **English:** Self-hosted alert and overlay server for **Streamer.bot** and **OBS**, running in your local network
> (Docker/Unraid or Windows). Streamer.bot sends events; alerts (video, sound, text, HTML), custom HTML/JS widgets,
> chat overlay and monitoring pages are managed in a web UI and shown through a single OBS browser source.
> The UI and documentation are in **German**. Local network only – never expose it to the internet.

> [!CAUTION]
> **Nur für das lokale Netzwerk!** Den Server **niemals öffentlich im Internet bereitstellen** – keine Portfreigabe
> im Router, kein Reverse-Proxy oder Tunnel nach außen. Die Adressen für OBS und Streamer.bot sind absichtlich ohne
> Passwort erreichbar, die Verbindung ist unverschlüsselt (HTTP). **Du bist selbst dafür verantwortlich, den Server
> vor unbefugtem Zugriff zu schützen.** Details: [SECURITY.md](SECURITY.md)

> [!NOTE]
> Status: **Entwicklungsphase (0.x)**. Kostenlos, Open Source (MIT) und **mit KI entwickelt**. Unabhängiges Projekt, nicht
> mit Streamer.bot oder OBS verbunden. Das Windows-Setup ist nicht signiert – Windows warnt deshalb beim Start
> ([was dann hilft](docs/installation-windows.md#wenn-etwas-klemmt)).

![Verwaltung: Overlay mit Chat und Alert in der Vorschau](docs/img/verwaltung-overlay.png)

## Für wen?

- Du streamst mit **OBS** und nutzt **Streamer.bot** – Alerts gehen aus allen Streamer.bot-Ereignissen (Twitch,
  YouTube, Kick …); Chat-Overlay und Twitch-Infos sind auf **Twitch** ausgelegt
- Du möchtest Alerts, Overlays und Chat **selbst betreiben** statt über einen Cloud-Dienst, mit eigenen Videos,
  eigenen HTML-Animationen und voller Kontrolle
- Du hast einen Rechner im Heimnetz, auf dem der Server laufen kann: einen Unraid-Server, ein NAS oder einen
  anderen Docker-Host – oder einfach einen Windows-PC
- Eher nicht für dich, wenn du ohne jede Einrichtung loslegen willst oder kein Streamer.bot nutzt

## Systeme und Voraussetzungen

| | |
|---|---|
| **Server** | **Unraid** (Template), **jeder Docker-Host** mit Linux/amd64 (Synology, TrueNAS, Mini-PC, Docker Desktop) oder **Windows 10/11 direkt** (Setup, ohne Docker) |
| **Streamer.bot** | Windows, mit eingeschaltetem **WebSocket-Server** (für Ereignisse, Chat, Monitoring) – alternativ per C#-Skript oder Link |
| **OBS** | eine **Browserquelle** in Größe der Leinwand (Standard 1920 × 1080) |
| **Netzwerk** | alle Geräte im selben Heimnetz; Streaming-PC, Gaming-PC und Server dürfen auch ein und derselbe PC sein |
| **Verwaltung** | ein aktueller Browser (PC, Tablet, Handy) |

```
Gaming-PC                          Server (Unraid, Docker oder Windows)      Stream-PC
Streamer.bot ── Ereignisse ──────► Alert-Server :8787 ◄── eine Browserquelle ── OBS
                                      │
                         Verwaltung im Browser (Passwort)
```

## Schnellstart

| Wo läuft der Server? | So geht's |
|---|---|
| **Unraid** | Template laden, Container anlegen, Passwort setzen → [Installation auf Unraid](docs/installation-unraid.md) |
| **Windows-PC** | [`AlertServer-Setup.exe`](https://github.com/RicoAeckerle/streamer.bot-alert-server/releases) herunterladen und starten → [Installation unter Windows](docs/installation-windows.md) |
| **Anderer Docker-Host** | `docker compose up -d` mit [`docker-compose.yml`](docker-compose.yml) → [Installation mit Docker](docs/installation-docker.md) |

Danach: [OBS einrichten](docs/obs.md) → [Streamer.bot verbinden und Alerts anlegen](docs/alerts.md).

## Funktionen in Kürze

- **Alerts** mit Video, Bild, Ton, Text-Vorlagen (`Danke **{user}**!`) und eigenen **HTML-Animationen**, in einer
  Warteschlange; direkt aus Streamer.bot-Ereignissen mit Filtern (z. B. `bits ≥ 500`)
- **Positionieren per Maus** in der Vorschau: Ecken und Seiten ziehen, Pixelfelder, Einrasten, einstellbare Leinwand
- **Overlays:** mehrere Widgets, Medien und Alerts als eine Browserquelle pro Szene; **Alert-Ziele** bestimmen,
  welches Overlay welche Alerts zeigt
- **Widgets:** eigene HTML/JS-Overlays (Intro, Abspann, Rahmen, Zähler …) mit Einstellungsformular – auch per
  KI-Prompt baubar
- **Chat-Overlay** mit Emotes, Abzeichen, GIFs und Filtern
- **Webansichten** fürs Tablet am Tisch: Chat, Ereignisliste, Warteschlange, Knöpfe für Streamer.bot-Aktionen
- **Neue Ereignisse erkennen**, Verlauf und Archiv nach jedem Stream, Stream-Protokoll
- **KI-Zugriff (MCP):** Claude & Co. im Heimnetz können Alerts und Widgets anlegen – in freigeschalteten Stufen
- **Sicherung** aller Einstellungen und Inhalte als ZIP, automatisch nach Zeitplan; Updates ohne Datenverlust

![Verwaltung: Alert-Editor mit Vorschau](docs/img/verwaltung-alerts.png)

Alle Funktionen im Detail: [docs/funktionen.md](docs/funktionen.md)

## Dokumentation

Die ausführliche Anleitung liegt im Ordner [`docs/`](docs/README.md):

- **Installation:** [Unraid](docs/installation-unraid.md) · [Windows](docs/installation-windows.md) · [Docker](docs/installation-docker.md)
- **Einrichtung:** [OBS](docs/obs.md) · [Streamer.bot und Alerts](docs/alerts.md) · [Streamer.bot im Detail](docs/streamerbot.md)
- **Bedienung:** [Overlays und Leinwand](docs/overlays.md) · [Chat](docs/chat.md) · [Webansichten](docs/webansichten.md) · [KI-Zugriff](docs/mcp.md)
- **Eigene Inhalte:** [Widgets bauen](docs/widgets.md) · [KI-Prompt für Widgets](docs/ki-prompt-widget.md) · [Anforderungen an Medien](docs/overlay-typen.md)
- **Betrieb:** [Updates und Kanäle](docs/updates.md) · [Sicherung und Daten](docs/sicherung.md) · [Einstellungen (Umgebungsvariablen)](docs/konfiguration.md) · [Fehlersuche](docs/fehlersuche.md)
- **Entwicklung:** [Bauen und Freigeben](docs/entwicklung.md) · [CHANGELOG](CHANGELOG.md)

## Versionen

Image: `ghcr.io/ricoaeckerle/streamer.bot-alert-server` (öffentlich, ohne Anmeldung). Kanäle: **`latest`**
(freigegeben, Standard), **`beta`** (bestätigt), **`dev`** (neuester Build). Solange es noch keine latest-Freigabe
gibt, `:beta` verwenden – mehr unter [Updates und Kanäle](docs/updates.md).

## Lizenz

[MIT](LICENSE), ausgenommen die zwei mitgelieferten Lieder ([Nutzungsrechte](examples/LIZENZ-MUSIK.md)). Nutzung auf eigene Verantwortung, siehe [SECURITY.md](SECURITY.md).
