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

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
