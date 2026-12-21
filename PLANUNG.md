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

## Nächste Version: 0.6.1

## Geplant (noch nicht umgesetzt)

### Fehler: Ereignisliste (Verwaltung → Streamer.bot) klappt sich von selbst wieder auf

- Ursache: Die Seite lädt alle 4 s den Stand vom Server und baut die Ereignisliste dabei komplett neu; geöffnet wird
  dann nach festen Regeln (Twitch immer offen) statt nach dem, was du auf- oder zugeklappt hast
- Lösung: Liste nur neu aufbauen, wenn sich wirklich etwas geändert hat; auf-/zugeklappte Gruppen merken
  (wie bei den Einstellungs-Gruppen, bleibt auch nach Neuladen); gleiches für Ereignisspeicher und Bibliothek prüfen

### Quellen vorab auswählen (Verwaltung → Streamer.bot)

- Neuer Bereich **„Quellen“** über der Ereignisliste: alle Hauptkategorien, die Streamer.bot anbietet (Twitch,
  YouTube, Kick, OBS, Allgemein, Custom, Integrationen wie VTube Studio, Elgato …), je mit Haken und Anzahl Ereignisse
- **Nicht angehakte Quellen werden vollständig ignoriert:** nicht abonniert, nicht gespeichert, nicht in die
  Bibliothek, keine Ereignis-Infos (auch nicht aus der Doku), nicht in der Ereignisliste und nicht im Alert-Editor
- **Start:** nach dem Update nur, was gerade benutzt wird (ausgewählt oder benötigt – bei Rico Twitch, ggf.
  Allgemein); bei Neuinstallation nur Twitch
- **Benötigte Quellen** (Chat → Twitch, ein Alert auf ein Ereignis dieser Quelle, Webansichten → Twitch) lassen sich
  nicht abwählen: Haken grau mit Angabe, wer sie braucht
- **Neue Quelle** (z. B. nach einem Streamer.bot-Update): **eine** Ereignis-Info „Neue Quelle verfügbar: X
  (n Ereignisse)“, die Quelle bleibt aus, bis sie angehakt wird
- **Abgewählte Quelle:** gespeicherte Ereignisse und Bibliothekseinträge bleiben erhalten, werden aber ausgeblendet;
  beim erneuten Anhaken wieder sichtbar

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
