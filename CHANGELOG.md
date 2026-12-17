# Changelog

## 0.1.0 – noch nicht veröffentlicht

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
