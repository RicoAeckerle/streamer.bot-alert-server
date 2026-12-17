# Changelog

## 0.1.2 – noch nicht gebaut

- Vorschau: Knöpfe **Pause/Weiter** und **Ton an/Stumm** (Alerts und Widgets)
- „Vorschau (nur hier)“ spielt einmal mit Ton; „In der Vorschau anzeigen & positionieren“ läuft endlos und stumm
  und hält beim ersten Durchgang zur Hälfte an (Video, Sound und HTML-Alerts)
- Widget-Vorschau zum Positionieren startet stumm
- Verwaltung: Kopfleiste und Reiter bleiben beim Scrollen oben fixiert; die große Vorschau liegt darunter
- Streamer.bot: Hinweis auf die nötige Referenz `System.dll` (Fehler CS0234) in `SendAlert.cs`, `SendEvent.cs`, Einrichtung und README
- **Behoben:** Nach einem Update lief in OBS weiter das alte Overlay-Script (die Verbindung stellt sich automatisch
  wieder her, die Seite lädt aber nicht neu) – dadurch wurden z. B. Position und Größe ignoriert. Overlay und
  Verwaltung laden sich jetzt bei einer neuen Server-Version selbst neu.

## 0.1.1 – 2026-12-17 (dev)

- **Position und Größe per Maus:** Medium und Text jedes Alerts sowie jedes Widget lassen sich in der Vorschau
  auf der 1920 × 1080-Leinwand verschieben und skalieren (vier Eckgriffe, Mausrad, Einrasten in der Mitte,
  Zahlenfelder, große Vorschau)
- **HTML-Alerts:** HTML-Dateien unter *Medien* hochladen und im Alert wie ein Video anhaken; Werte über
  „HTML-Parameter“ (z. B. `name={user}&count={count}`) oder das SDK (`AlertServer.vars`); Ende automatisch am
  Video-Ende oder per `AlertServer.done()`; Warnung bei großen HTML-Dateien mit eingebettetem Video
- **Alle Zeitangaben in Sekunden:** Alert-Dauer, `fadeOut` in `widget.json` (statt `stopDelay`) und die
  Umgebungsvariablen `DEFAULT_DURATION_S`, `GAP_S`, `MAX_ALERT_S`, `QUEUE_MAX_AGE_S`; bestehende Alerts werden
  automatisch umgerechnet (alerts.json Format 2)
- Standard-Layout: Medien dürfen die volle Leinwand nutzen, Text standardmäßig unten (eine unveränderte
  `custom.css`-Vorlage wird automatisch auf die neue Version gebracht)

## 0.1.0 – 2026-12-17 (dev)

Erste Version als Docker-Image.

**Alerts**
- Alert-Server mit Warteschlange, OBS-Overlay (eine Browserquelle) und Server-Sent Events
- Verwaltung mit Passwortschutz: Alerts, Medien-Upload, Warteschlange und Verlauf, CSS-Editor, Einrichtungshilfe
- Text-Vorlagen mit Variablen aus Streamer.bot, Anzeige der zuletzt empfangenen Variablen
- Unbekannte Alert-Namen werden zum Anlegen angeboten
- Test als Vorschau oder live an OBS
- Zufällige Medienauswahl, Pause-Schalter, Alerts einzeln aktivierbar
- Streamer.bot-Code (`SendAlert.cs`), der alle Trigger-Variablen überträgt

**Widgets und Ereignisse**
- Widgets: eigene HTML/JS-Overlays in den Ebenen *Hintergrund* und *Dauerhaft*, unter den Alerts, parallel laufend
- Steuerung per URL (`/widget/<id>/start|stop|toggle`, Startdaten als Parameter), eigene Ansicht `/widget/<id>/view`
- Einstellungsfelder aus `widget.json`, die sofort wirken; ZIP-Upload, Vorschau und Test-Ereignisse in der Verwaltung
- Widget-SDK (`/widget-sdk.js`): Startdaten, Ereignisse, Alerts, Speicher, Stream-Protokoll, `done()`
- Ereignisse ohne Anzeige über `/event` und `SendEvent.cs` (z. B. *First Words* für alle Chatter)
- Stream-Protokoll aller Alerts und Ereignisse, Abfrage über `/session/events`, Zurücksetzen über `/session/reset`
- Drei Beispiel-Widgets (Countdown, Rahmen, Ereignis-Monitor)
- Dokumentation: Anforderungen je Overlay-Typ, Widget-Anleitung und KI-Prompt zum Bauen eigener Widgets

**Betrieb**
- Alle Benutzerdaten unter `/data` (persistent), PUID/PGID, Datenformat mit Versionsnummer
- Netzwerkfilter `ALLOWED_NETWORKS` (Standard: nur private Netze)
- Öffentliches Image mit den Tags `dev`, `beta`, `latest` und fester Version; Build nur bei Versions-Tags,
  Freigabe als `beta`/`latest` ohne neuen Build
- Unraid-Template, Lizenz MIT
