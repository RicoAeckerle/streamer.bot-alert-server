# Sicherung und Daten

## Sicherung in der Verwaltung

**Am einfachsten:** *Verwaltung → Einrichtung → Sicherung*.
- **Herunterladen:** eine ZIP-Datei mit allem, was du auswählst – Einstellungen (Alerts, Overlays, Widgets-Konfiguration,
  Chat/Streamer.bot, Aussehen, Webansichten, Freigaben, Ereignisbibliothek, Einrichtung), Medien, eigene Widgets und
  optional der Ereignisspeicher. Mit „Ohne Zugangsdaten“ fehlen Streamer.bot-Passwort, KI-Schlüssel, Absender-Schlüssel,
  Webansicht-Passwörter und freigegebene Geräte (beim Zurückspielen bleiben dann die aktuellen erhalten).
  **Mit Zugangsdaten gehört die Datei an einen sicheren Ort.** Das Admin-Passwort ist nie enthalten (Docker-Variable).
- **Zurückspielen:** ZIP hochladen → der Server zeigt Version, Datum und Inhalt → Teile wählen → **Ersetzen**
  (danach genau wie in der Sicherung) oder **Ergänzen** (Fehlendes kommt dazu, Gleichnamiges wird überschrieben, der
  Rest bleibt). Vorher wird der komplette aktuelle Stand gesichert, **„Rückgängig machen“** holt ihn zurück. Danach
  startet der Server kurz neu; OBS-Overlays verbinden sich von selbst wieder. Sicherungen älterer Versionen werden
  automatisch übernommen, Sicherungen einer **neueren** Version abgelehnt (erst den Server aktualisieren).
- **Automatisch:** standardmäßig täglich um 04:00 (Einstellungen + Widgets, ohne Medien), die letzten 7 bleiben
  liegen – einstellbar (täglich/wöchentlich, Uhrzeit, Anzahl, mit Medien). Ablage: `/data/sicherungen`.

## Der Datenordner

Alles liegt in **einem** Ordner, im Container `/data`, auf Unraid z. B. `/mnt/user/appdata/streamerbot-alert-server`,
unter Windows der im Setup gewählte Ordner (Vorgabe `%LocalAppData%\AlertServer\daten`, Startmenü → *Datenordner öffnen*). Auf Unraid sichert das Plugin **Appdata Backup** ihn (inkl. `sicherungen/`)
automatisch mit.
```
media/                 Videos, Sounds, Bilder
config/alerts.json     deine Alerts
config/custom.css      dein Aussehen
config/state.json      Pause-Status und Verlauf
config/.secret         Schlüssel für die Anmeldung (wird automatisch erzeugt)
config/assets/         eigene Schriften/Bilder für das CSS (optional)
config/widgets.json    Widgets: Einstellungen, Ebene, läuft/gestoppt
config/widget-data/    Speicher der Widgets
config/session.json    Stream-Protokoll
config/mcp.json        KI-Zugriff: Stufe und Zugangsschlüssel
config/chat.json       Chat: Verbindung zu Streamer.bot
config/sicherung.json  Zeitplan der automatischen Sicherung
config/unknown.json    neue und bestätigte Ereignisse
config/verlauf.json    Obergrenzen der Verlaufslisten, Archiv-Status
config/sbevents.jsonl  Ereignisspeicher (Streamer.bot), config/session.jsonl Stream-Protokoll
verlauf/               Archive der Verlaufslisten nach jedem Stream (ZIP)
config/update.json     Update-Einstellungen (Kanal, Modus bzw. Hinweis)
config/canvas.json     Leinwand (Auflösung), ob pro Overlay einstellbar
config/ziele.json      Alert-Ziele
config/admin.json      Admin-Passwort als Hash (nur Windows-Installation; ADMIN_PASSWORD hat Vorrang)
config/backups/        Sicherungen vor KI-Änderungen (die letzten 20)
sicherungen/           automatische und eigene Sicherungen (ZIP)
widgets/               installierte Widgets (je ein Ordner)
```

---
[← Zur Doku-Übersicht](README.md)
