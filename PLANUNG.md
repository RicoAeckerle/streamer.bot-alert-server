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

## Nächste Version: 0.6.4

## Geplant (noch nicht umgesetzt)

### Vorschau: Pause und Ton aus auch für Widgets mit JavaScript-Animation und eigener Musik

Problem (gemeldet mit dem Credits-Widget): „Pause“ und „Ton aus“ der Vorschau erfassen heute nur Video- und
Audio-Elemente im Dokument und CSS-Animationen (`overlay.js`). Ein Widget, das per `requestAnimationFrame` bzw.
Zeitrechnung scrollt oder Musik mit `new Audio()` / Web Audio abspielt, läuft weiter und bleibt hörbar.

Lösung, nur in den Vorschauen der Verwaltung, nie in OBS:
1. **Automatisch im SDK** (`widget-sdk.js`), ohne Änderung am Widget:
   - Alle Medien werden gemerkt, auch aus `new Audio()`, und alle `AudioContext`. Pause und Ton aus greifen auch dort; `AudioContext` über `suspend`/`resume`.
   - Bei Pause wird die Zeit des Widgets angehalten: `requestAnimationFrame` wartet, `performance.now()` und `Date.now()` stehen still. Danach geht es an derselben Stelle weiter.
   - `setTimeout`/`setInterval`, die während der Pause fällig werden, laufen erst nach „Weiter“.
   - CSS-Animationen und Medien im Dokument funktionieren wie bisher.
   - Aktiv erst, wenn die Vorschau „Pause“ oder „Ton aus“ schickt. In OBS ändert sich nichts.
2. **Ereignis für Widgets:** `AlertServer.on('preview', ({ paused, muted }) => …)`, dazu `AlertServer.paused` und `AlertServer.muted`. Optional.
- Grenze: Kopiert ein Widget `performance.now` vorher in eine eigene Variable, greift das Anhalten der Zeit dort nicht. In der Doku erwähnen.
- Test:
  - mit der Credits-ZIP, falls Rico sie hochlädt
  - sonst mit einem Nachbau: Scrollen per rAF und Zeitrechnung, Musik per `new Audio()`, ein `AudioContext`, ein Timer
  - jeweils im Widget-Editor und im Overlay-Editor
- Doku: `docs/widgets.md` (SDK, Ereignis `preview`) und KI-Prompt.

### Medien direkt in Overlays (Bild, Video, Ton)

Im Overlay-Editor gibt es neben „+ Hinzufügen“ (Widget) einen Knopf **„+ Medium“**: eine Datei aus *Medien*.
- **Umsetzung:** eigener Elementtyp im Overlay, kein Widget. Direkt als `<img>`, `<video>` oder `<audio>`, ohne iframe.
- **Position und Größe:** per Maus in der Vorschau mit Einrasten, wie bei Widget-Instanzen. Mittelpunkt x/y und Größe in % der Originalgröße.
- **Ebene und Reihenfolge:** „Hintergrund“ oder „Dauerhaft“ plus Reihenfolge, gemeinsam mit den Widgets. Alerts liegen immer obenauf.
- **Start, je Medium wählbar:**
  - „Immer“ (Standard): startet, sobald das Overlay geladen ist
  - „Per Link“: eigene Adressen Start/Stopp/Umschalten wie bei Widgets, z. B. aus Streamer.bot; geschützt über die Freigaben
- **Abspiel-Modi für Video und Ton:**
  - Wiederholen (endlos)
  - Wiederholen mit Pause: abspielen → ausblenden → Pause → einblenden → abspielen …
  - X-mal ohne Pause
  - X-mal mit Pause (Aus- und Einblenden dazwischen)
  - Einstellbar: Einblenden (s), Ausblenden (s), Pause (s), Anzahl
  - Nach dem letzten Durchlauf wählbar: ausblenden (Standard) oder letztes Bild stehen lassen
- **Bilder:**
  - Standardmäßig dauerhaft sichtbar.
  - Optional dieselben Modi mit „Anzeigedauer“ statt Videolänge, z. B. 10 s zeigen, ausblenden, 30 s Pause, einblenden.
  - GIF und animiertes WebP laufen wie Bilder mit Anzeigedauer, weil sich ihre eigene Animation nicht steuern lässt.
- **Ton und Aussehen:**
  - Video standardmäßig stumm, mit Schalter „Ton an“ und Lautstärke.
  - Ton: Lautstärke, ohne Rahmen in der Vorschau, nur in der Liste.
  - Alle Medien: Deckkraft (%).
- **Wie bei Widgets:**
  - Pause und Ton aus der Vorschau gelten auch hier.
  - In Webansichten mit eingebettetem Overlay erscheinen die Medien mit, `ton=0` macht sie stumm.
- **Mediennutzung:**
  - Medien im Overlay gelten als benutzt (Medien-Tab, `list_media`) und ziehen beim Umbenennen mit.
  - Beim Löschen nennt der Dialog die Fundstellen, die Datei verschwindet aus dem Overlay.
- **KI-Schnittstelle:** Medien im Overlay anlegen und ändern; die Overlay-Werkzeuge nennen das Format.
- **Doku:** README/Overlays und `docs/overlays` bzw. der Abschnitt in `docs/widgets.md` (Overlays).
- **Test:**
  - Rahmen-Video (immer, endlos), Video X-mal mit Pause per Link, Bild mit Anzeigedauer, Musik
  - Vorschau-Pause und Ton aus, Webansicht mit `ton=0`, Umbenennen und Löschen einer Datei
  - Vorhandene Overlays bleiben unverändert.

### Alerts: neue Ereignisse erkennen, Trigger/Filter vorbelegen, Vorlage

**1. Trigger automatisch wählen** beim Umstellen der Quelle von „Link / C#“ auf „WebSocket“
- Ermittelt aus den empfangenen Variablen: `__source` `TwitchFollow` → `Twitch.Follow`, sonst `triggerName` plus Kategorie.
- Ohne Variablen über den Alert-Namen (`follow` → `Twitch.Follow`), nur wenn das unter den erlaubten Quellen eindeutig ist.
- Hinweis „automatisch gewählt – bitte prüfen“. Ohne eindeutigen Treffer bleibt das Feld leer.
- Ein schon eingetragenes Ereignis wird nie überschrieben.

**2. Wert der Bedingung vorbelegen**
- Nach der Wahl der Variable wird der Wert eingetragen, nur wenn das Wertfeld leer ist.
- Herkunft: letztes gespeichertes Ereignis dieser Art, sonst Beispielwert der Bibliothek, also dieselben Werte, die der Editor anzeigt.

**3. Anderen Alert als Vorlage** – beim Anlegen über „+ Neu“, „Anlegen“ (Link/C#) und „Alert anlegen“ (WebSocket)
- Auswahl „Vorlage: (keine) / Alert …“.
- Aus der Vorlage: Medien, Sound, Text, Stil, Position, Dauer, Lautstärke, Ende-Regel.
- Aus dem Ereignis, mit Vorrang: Name, Variablen (Testwerte), Quelle, Trigger. Platzhalter, die das Ereignis nicht liefert, werden wie bisher markiert.
- Nicht übernommen: Zähler, Verlauf, „zuletzt ausgelöst“.

**4. Neue Ereignisse über den WebSocket** („Neu von Streamer.bot“)
- Neu ist ein Ereignis, das über den WebSocket ankommt und von nichts verwendet wird: kein Alert, Widget, Overlay, Chat, keine Webansicht.
- Beobachtet wird alles, was unter Streamer.bot → Ereignisse angehakt oder benötigt ist.
  - Dazu ein Knopf „Typische Alert-Ereignisse anhaken“: Follow, Cheer, Sub, ReSub, GiftSub, GiftBomb, Raid, Belohnung, Hype-Train, Shoutout … der erlaubten Quellen.
  - Nie als neu gemeldet und nicht in der Vorauswahl: Chatnachrichten, Zuschauerzahl, anwesende Zuschauer, Stream-Updates, **Commands**.
- Liste im Alerts-Tab „Neu von Streamer.bot“ (über „Empfangen, aber nicht angelegt“): letzte Daten, Anzahl, Zeitpunkt.
- „Alert anlegen“:
  - Quelle WebSocket, Trigger gewählt, Variablen als Testwerte, Vorlage wählbar
  - Name aus dem Ereignis (`follow`, bei Belegung `twitch-follow`)
- „Bestätigen“:
  - Sicherheitsabfrage mit Hinweis „Kommt nicht wieder. Zu finden unter Verwaltung → Streamer.bot → Bestätigte Ereignisse – dort kannst du später doch noch einen Alert anlegen.“
  - Wird dauerhaft gespeichert, der Server schlägt das Ereignis nicht mehr vor.
- Bestätigte Ereignisse:
  - Daten werden bei neuem Empfang höchstens alle 24 Stunden aktualisiert.
  - „Entfernen“ → beim nächsten Empfang wieder neu.
- Dasselbe Verhalten auch für „Empfangen, aber nicht angelegt“ (Link/C#): Bestätigen wird dauerhaft gespeichert, mit 24-Stunden-Regel und Entfernen (heute wirkt ✕ nur bis zum Neustart).
- **Doppelte Meldungen über C# und WebSocket abgleichen:**
  - Kommt dasselbe Ereignis über beide Wege, erscheint eine Info. Beispiel: Link/C# `follow` mit `__source` `TwitchFollow` und WebSocket `Twitch.Follow` innerhalb weniger Sekunden.
  - Die Info nennt beide Möglichkeiten: den Trigger in Streamer.bot entfernen (Aktion „Alert senden“) oder das Abo im WebSocket-Setup abwählen. Letzteres ist sinnvoll, wenn in Streamer.bot noch gefiltert wird (If/Else, eigene Namen).
  - Gilt für neue wie für schon angelegte Alerts (ergänzt die bestehende Warnung „doppelt“).
- Ereignis-Infos (Knopf oben):
  - bleiben nur noch für benutzte Ereignisse (Variablen geändert) und neue Quellen
  - „Neue Ereignisart“ entfällt dort, das deckt jetzt die neue Liste ab

**5. Anzeige neuer/unbekannter Ereignisse** (beide Listen)
- Webansichten:
  - gut sichtbare Meldung oben für 5 Sekunden, z. B. „ℹ️ Neues Ereignis Twitch.Follow – noch nicht verwendet“
  - danach ein kleines Warnsymbol mit Anzahl, bis alles erledigt ist (angelegt, bestätigt oder entfernt)
  - die 5-Sekunden-Meldung nur beim ersten Empfang pro Ereignis
- Verwaltung: oben der Knopf „ℹ️ 2 neue Ereignisse“, springt zur Liste.

**6. Einrichtung und Doku:** WebSocket als empfohlener Weg zuerst, C#-Skript/Link als Alternative (z. B. für Auslöser ohne WebSocket-Ereignis wie zeitgesteuerte Aktionen). README, Einrichtungsseite, `docs/streamerbot.md`.

### Verlauf und Archiv (unbegrenzte Listen, Archiv nach dem Stream)

**Listen und Obergrenzen**
- Archiviert und danach geleert werden:
  - Ereignisspeicher (Streamer.bot, heute 2000)
  - Stream-Protokoll (heute 5000)
  - Alert-Verlauf der Warteschlange (heute 50)
  - Ereignisliste und Zähler der Webansichten (heute 200)
- Chat-Verlauf (150): wird **nicht** archiviert, beim Archivieren aber geleert.
- Nicht geleert: neue und bestätigte Ereignisse, Ereignisbibliothek („Positivliste“), Einstellungen.
- Obergrenzen je Liste einstellbar, inklusive „unbegrenzt“. Standard sind die heutigen Werte.
- Die Umgebungsvariablen `SESSION_MAX_EVENTS` und `HISTORY_MAX` bleiben Startwerte.
- Technik: Speicherung auf fortlaufendes Anhängen umstellen (kein Neuschreiben der ganzen Liste).
- Die Verwaltung zeigt die letzten 500 Einträge plus „mehr laden“.

**Wann archiviert wird**
- **Stream beendet:** Streamer.bot meldet „Stream offline“ (Twitch, YouTube …). Archiviert wird **30 Minuten** danach. Geht der Stream vorher wieder online, wird nichts archiviert.
- Streamer.bot seit 1 Stunde nicht verbunden.
- Seit 1 Stunde keine Ereignisse, aber nur, wenn der Stream nicht als online gemeldet ist.
- Nur wenn seit dem letzten Archiv etwas dazugekommen ist, also keine leeren Dateien.
- Knopf „Jetzt archivieren“.

**Ablage**
- **Eine ZIP für alle Listen:** `/data/verlauf/verlauf-JJJJ-MM-TT-HHMM.zip`.
- Inhalt: je Liste JSON (zum Laden) und CSV (für Excel).
- Standard 7 Dateien, einstellbar bis 21. Ältere werden automatisch gelöscht.
- Archivliste mit Herunterladen, Laden, Löschen.
- Der Ordner gehört nicht zur Sicherung, Appdata Backup erfasst ihn über `/data` mit.

**Archiv laden**
- Beim Laden wird ausgewählt, welche Listen aus der ZIP temporär angezeigt werden.
- Ereignisspeicher, Stream-Protokoll und Alert-Verlauf bekommen den Umschalter „Aktuell | Geladen: Datum“, mit denselben Filtern und derselben Darstellung.
- Getrennte Liste: bleibt bis zum nächsten automatischen Archiv oder bis „Leeren“.
- Nur zum Ansehen: Widgets, Alerts und Webansichten bekommen davon nichts. Die KI kann sie lesen.

**Einstellungen:** Verwaltung → Einrichtung, unter „Sicherung“ der Bereich „Verlauf und Archiv“: Obergrenzen, Anzahl der Archive, Archivliste.

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
