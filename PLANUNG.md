# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
   Vor jedem Build: Streamer.bot-Doku abgleichen (`tools/update-sb-docs.js`, siehe Kopf der Datei) – Änderungen ins CHANGELOG.
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.6.2

## Geplant (noch nicht umgesetzt)

### Sicherung: Herunterladen / Hochladen (Backup)

Ort: *Verwaltung → Einrichtung → Sicherung*. Nur für den Admin, also nicht per MCP und nicht in Webansichten.

- **Herunterladen:**
  - ZIP-Datei, z. B. `alert-server-backup-2026-12-21-1430.zip`. Selbst geschrieben, ohne Abhängigkeiten.
  - In der ZIP liegt ein `backup.json` mit Version, Datum, enthaltenen Teilen und Anzahlen.
- **Häkchen beim Herunterladen:**
  - **Einstellungen**, standardmäßig an: Alerts, Overlays, Widget-Konfiguration, Chat, Aussehen/CSS, Webansichten, Freigaben, Streamer.bot-Auswahl und -Bibliothek, Einrichtung (`server.json`), Meldungen
  - **Medien**, standardmäßig an: Videos, Sounds, HTML
  - **Eigene Widgets**, standardmäßig an: Widget-Ordner und Widget-Daten
  - **Ereignisspeicher**, standardmäßig aus: die letzten 2000 Streamer.bot-Ereignisse
  - **Ohne Zugangsdaten**, standardmäßig aus: entfernt Streamer.bot-Passwort, MCP-Tokens, Absender-Schlüssel, Webansicht-Passwörter, freigegebene Geräte und `.secret`.
- **Hinweis beim Herunterladen:** „Datei enthält Zugangsdaten – sicher aufbewahren“, sofern die Zugangsdaten enthalten sind.
- **Nie enthalten:**
  - das Admin-Passwort, weil es aus der Docker-Variable kommt
  - Flüchtiges: Warteschlange, Sitzungsstand (`session.json`/`state.json`), MCP-Protokoll, interne KI-Sicherungen (`config/backups`)
- **Hochladen:**
  1. Der Server zeigt zuerst den Inhalt: Version, Datum und Anzahl der Alerts, Medien und Widgets.
  2. Du wählst die Teile aus, die zurückgespielt werden sollen.
  3. Du wählst den Modus:
     - **Ersetzen** (Standard): Der Stand ist danach genau wie in der Sicherung.
     - **Ergänzen:** Fehlendes kommt dazu, Gleichnamiges wird überschrieben, der Rest bleibt.
- **Sicherheitsnetz:**
  - Vor jedem Zurückspielen sichert der Server automatisch den aktuellen Stand, als vollständige ZIP unter `/data/sicherungen`.
  - Der Knopf „Zurückspielen rückgängig machen“ holt diesen Stand zurück.
- **Versionen:**
  - Ältere Sicherungen werden beim Einspielen wie bei einem Update auf das aktuelle Format gebracht.
  - Sicherungen aus einer neueren Version werden mit Hinweis abgelehnt.
- **Große Dateien:** Das Hochladen schreibt direkt auf die Platte (Streaming), damit auch Sicherungen mit vielen Medien funktionieren.
- **Automatische Sicherung nach Zeitplan:**
  - Sie landet in `/data/sicherungen`, damit Unraid den Ordner mitsichern kann.
  - Einstellbar: an/aus, Intervall (täglich oder wöchentlich), Uhrzeit, Anzahl der behaltenen Sicherungen, Medien ja/nein.
  - Standard: an, täglich um 04:00 Uhr, die letzten 7 behalten, Medien aus (Platz).
  - Liste der vorhandenen Sicherungen mit Knöpfen zum Herunterladen, Zurückspielen und Löschen.
- **Doku:** Abschnitt in README/Doku. Der Hinweis „Sicherung enthält Zugangsdaten“ kommt zu den Sicherheitsempfehlungen.

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
