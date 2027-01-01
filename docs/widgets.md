# Widgets – eigene HTML/JS-Overlays

Widgets sind kleine Webseiten (HTML/CSS/JS), die **neben** den Alerts in derselben OBS-Browserquelle laufen:
Intro-Countdown, Abspann mit allen Chattern, Rahmen, Ziel-Balken, Uhr …
Sie stehen **nicht** in der Warteschlange und blockieren keine Alerts. Alerts liegen immer obenauf.

> ⚠️ Ein Widget führt **beliebigen JavaScript-Code** aus. Installiere nur Widgets aus Quellen, denen du vertraust.

Inhalt: [Ebenen](#ebenen) · [Aufbau](#aufbau-eines-widgets) · [widget.json](#widgetjson) ·
[Installieren](#installieren) · [Starten und Stoppen](#starten-und-stoppen) · [SDK](#das-sdk-windowalertserver) ·
[Ereignisse](#ereignisse-aus-streamerbot) · [Stream-Protokoll](#stream-protokoll) · [Lebenszyklus](#lebenszyklus) ·
[Entwickeln und testen](#entwickeln-und-testen) · [Beispiel: Abspann](#beispiel-abspann-skizze)

Einen fertigen Prompt, um ein Widget mit einer KI (ChatGPT, Claude …) bauen zu lassen, gibt es in
**[ki-prompt-widget.md](ki-prompt-widget.md)**.

---

## Ebenen

| Ebene | `layer` | Typisch | |
|---|---|---|---|
| Alerts | – | Follow, Sub, Raid … | immer oben, Warteschlange |
| **Dauerhaft** | `persistent` | Rahmen, Info-Leiste, Logo | über dem Hintergrund |
| **Hintergrund** | `background` | Intro-Timer, Abspann, „Pause“-Bildschirm | ganz unten |

Innerhalb einer Ebene entscheidet `order` (höher = weiter oben). Ebene, Reihenfolge, Position und Einstellungen
legst du pro Instanz in einem [Overlay](#overlays) fest.

Mehrere Widgets können gleichzeitig laufen. Jedes Widget läuft in einem eigenen, randlosen `<iframe>` über
die ganze Fläche der Browserquelle.

## Aufbau eines Widgets

```
mein-widget/
├── index.html      Pflicht
├── widget.json     empfohlen (Name, Ebene, Einstellungen)
├── style.css       beliebig viele weitere Dateien …
├── script.js
└── bilder/logo.png
```

Mindestanforderungen an `index.html`:

```html
<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="style.css">            <!-- relativ einbinden! -->
  <style>html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }</style>
</head>
<body>
  <div id="app"></div>
  <script src="/widget-sdk.js"></script>             <!-- SDK vom Server -->
  <script>
    AlertServer.ready((ctx) => {
      document.getElementById('app').textContent = ctx.settings.text || 'Hallo';
    });
  </script>
</body>
</html>
```

- **Transparenter Hintergrund**, volle Fläche (z. B. 1920 × 1080), skalierbar.
- Eigene Dateien **relativ** einbinden (`style.css`), nicht mit führendem `/`.
- Keine externen Abhängigkeiten nötig; CDNs funktionieren nur, wenn der Stream-PC Internet hat.
- Der Ordnername ist die **ID** des Widgets (Kleinbuchstaben, Ziffern, `-`, `_`).

## widget.json

```json
{
  "name": "Intro-Countdown",
  "description": "Zählt bis zum Streamstart herunter.",
  "version": "1.0.0",
  "author": "Du",
  "layer": "background",
  "order": 0,
  "fadeOut": 0.8,
  "startData": { "minuten": 5 },
  "fields": {
    "titel":    { "type": "text",     "label": "Titel", "default": "Gleich geht's los" },
    "farbe":    { "type": "color",    "label": "Textfarbe", "default": "#ffffff" },
    "groesse":  { "type": "range",    "label": "Schriftgröße", "min": 40, "max": 240, "step": 4, "default": 140 },
    "position": { "type": "select",   "label": "Position", "default": "center",
                  "options": [ { "value": "center", "label": "Mitte" }, { "value": "bottom", "label": "Unten" } ] },
    "musik":    { "type": "media",    "label": "Musik (aus Medien)" },
    "auto":     { "type": "checkbox", "label": "Am Ende automatisch beenden", "default": true }
  }
}
```

| Feld | Bedeutung | Standard |
|---|---|---|
| `name`, `description`, `version`, `author` | Anzeige in der Verwaltung | Ordnername |
| `id` | gewünschte ID beim ZIP-Upload | Name des Hauptordners im ZIP |
| `layer` | `background` oder `persistent` | `background` |
| `order` | Reihenfolge innerhalb der Ebene (−1000 … 1000) | `0` |
| `fadeOut` | Sekunden zwischen `stop`-Ereignis und Entfernen (Zeit fürs Ausblenden) | `0.5` |
| `startData` | Startdaten, wenn beim Start keine mitgegeben werden | `{}` |
| `alwaysOn` | läuft immer (kein Starten/Stoppen), z. B. Chat | `false` |
| `showInMain` | beim Update von 0.3 ins Overlay „standard“ übernehmen | `true` |
| `layout` | Standard-Position `{ "x": 960, "y": 540, "scale": 100 }` (Mittelpunkt in Pixeln auf der Leinwand, Standard 1920 × 1080) für Einzelansicht und neue Instanzen | Mitte |
| `size` | Größenfelder eines **dynamischen** Widgets, z. B. `{ "w": "breite", "h": "hoehe" }` (Felder vom Typ `number`/`range`): Ziehen am Rahmen ändert dann diese Felder (im Overlay als Überschreibung der Instanz) statt zu zoomen – für Inhalte wie Chat, Listen, Text. Ohne `size` wird das Widget beim Ziehen proportional gezoomt. Ab Server 0.7.1 | – |
| `fields` | Einstellungen, die in der Verwaltung als Formular erscheinen | `{}` |
| `streamerbot` | Streamer.bot-Ereignisse, die das Widget live bekommt, z. B. `["Twitch.Follow"]` | `[]` |
| `help` | Anleitung im Widget-Ordner (z. B. `"info.html"`): Knopf „ℹ️ Anleitung“ in der Verwaltung | – |
| `minServer` | Mindestversion des Servers, z. B. `"0.6.3"`: ist der Server älter, erscheint ein Hinweis | – |

**Feldtypen** (`fields.<schlüssel>.type`):

| Typ | Ergebnis in `settings` | Zusatz |
|---|---|---|
| `text` | String | |
| `textarea` | String (mehrzeilig) | |
| `number` | Zahl | `min`, `max`, `step` |
| `range` | Zahl (Schieberegler) | `min`, `max`, `step` |
| `color` | `"#rrggbb"` | |
| `checkbox` | `true` / `false` | |
| `select` | String | `options`: `["a","b"]` oder `[{ "value": "a", "label": "A" }]` |
| `media` | Dateiname aus *Medien*, mit Ordner (`Raids/raid.webm`) | URL mit `AlertServer.media(name)`; `accept` filtert die Auswahl |
| `event` | String: Ereignis, z. B. `"Twitch.Cheer"` oder `"follow"` | Auswahl mit Suche + freie Eingabe |
| `list` | Array von Einträgen (siehe unten) | `layout`, `itemTypes`, `items`, `sortable`, `max` |

Alle Felder können `label`, `description` und `default` haben. Einstellungen werden gespeichert und wirken
**sofort**, auch in einem laufenden Widget (Ereignis `settings`).

**Streamer.bot-Ereignisse:** in `widget.json` `"streamerbot": ["Twitch.Follow", …]` anmelden, dann live per
`AlertServer.on('streamerbot', e => …)` (`e.type`, `e.data`, `e.vars`) und rückblickend per
`await AlertServer.streamerbot.events({ type, limit })`. Siehe [streamerbot.md](streamerbot.md#ereignisse-in-widgets).

**Credits von Streamer.bot** (z. B. für einen Abspann): `await AlertServer.credits()` →
`{ at, credits: { events: { follows, subs, resubs, giftsubs, cheers, raided … }, users: { users, moderators, vips … }, hypeTrain, top } }`
(Listen von Namen). Siehe [streamerbot.md](streamerbot.md#credits-in-widgets).

Viele Einstellungen? Mit `"group": "Schrift"` landen Felder in einem **ausklappbaren Abschnitt** der Verwaltung
(Felder einer Gruppe direkt hintereinander anlegen; Felder ohne Gruppe stehen oben). Bis zu 120 Felder pro Widget.

> **Wann was?** Einfache Felder sind der Normalfall. `list` nur, wenn der Nutzer **sortieren**, **Einträge
> hinzufügen** oder **mehrere gleich aufgebaute Dinge** (z. B. Rollen) einstellen soll. Durchnummerierte Felder
> wie `pos_1`, `pos_2`, `pos_3` vermeiden – dafür ist `list` da. Die erweiterten Angaben unten brauchen
> Server **0.6.3** (`"minServer": "0.6.3"` angeben).

### Listen (`list`)

Eine verschiebbare Liste (`"layout": "rows"`) oder gleich aufgebaute Kästen (`"layout": "cards"`):

```json
"ablauf": {
  "type": "list", "label": "Reihenfolge", "group": "Inhalt", "layout": "rows", "sortable": true, "max": 60,
  "itemTypes": {
    "kategorie": { "label": "Kategorie", "toggle": true,
      "fields": { "titel": { "type": "text", "label": "Überschrift", "default": "" } } },
    "bild": { "label": "Bild / Video", "add": true, "toggle": true, "titleField": "datei",
      "fields": {
        "datei":  { "type": "media", "label": "Datei", "accept": ["image", "video"] },
        "breite": { "type": "range", "label": "Breite (px)", "min": 50, "max": 3840, "default": 600 } } }
  },
  "items": [
    { "id": "raids", "type": "kategorie", "label": "Raids", "enabled": true, "values": { "titel": "Raids" } },
    { "id": "bits",  "type": "kategorie", "label": "Bits",  "enabled": true, "values": { "titel": "Bits" } }
  ]
}
```

```json
"rollen": {
  "type": "list", "label": "Rollen", "layout": "cards",
  "itemTypes": { "rolle": { "label": "Rolle", "fields": {
    "farbe":  { "type": "color",    "label": "Farbe", "default": "#ffffff" },
    "effekt": { "type": "select",   "label": "Effekt", "options": ["keiner", "leuchten"], "default": "keiner" },
    "badge":  { "type": "checkbox", "label": "Badge anzeigen", "default": true } } } },
  "items": [
    { "id": "mod", "type": "rolle", "label": "Moderatoren", "values": { "farbe": "#00ad03" } },
    { "id": "vip", "type": "rolle", "label": "VIPs", "values": { "farbe": "#e005b9" } }
  ]
}
```

| Angabe | Wirkung | Standard |
|---|---|---|
| `items` | feste Einträge des Widgets (nicht löschbar), je `id`, `type`, `label`, `enabled`, `values` | `[]` |
| `itemTypes.<typ>.fields` | Felder eines Eintrags (alle einfachen Typen inkl. `event`, `showIf`, `accept`; keine Liste in einer Liste) | – |
| `itemTypes.<typ>.add` | Nutzer darf Einträge dieses Typs hinzufügen, verdoppeln und löschen | `false` |
| `itemTypes.<typ>.toggle` | Ein/Aus-Schalter in der Kopfzeile des Eintrags | `false` |
| `itemTypes.<typ>.titleField` | Wert dieses Feldes steht in der Kopfzeile, sonst `label` | – |
| `sortable` | Einträge lassen sich verschieben (Griff mit Maus/Touch, ▲/▼) | `true` |
| `max` | Höchstzahl aller Einträge (höchstens 200) | `60` |
| `layout` | `rows` (zuklappbare Zeilen) oder `cards` (Kästen, immer offen) | `rows` |

**Wert in `AlertServer.settings`:** ein Array in der eingestellten Reihenfolge, immer vollständig und geprüft:

```json
[ { "id": "bits", "type": "kategorie", "enabled": true, "values": { "titel": "Bits" } },
  { "id": "x7k2m9", "type": "bild", "enabled": true, "values": { "datei": "logo.png", "breite": 600 } } ]
```

- Fehlende Werte bekommen ihren Standard (erst aus dem festen Eintrag, dann aus dem Feld).
- Kommt nach einem Widget-Update ein fester Eintrag dazu, wird er hinter seinem Vorgänger aus `items` eingefügt;
  die Reihenfolge des Nutzers bleibt sonst erhalten. Nicht mehr vorhandene feste Einträge, unbekannte Typen und
  doppelte IDs fallen weg.
- `sortable: false`: Reihenfolge aus `items`, hinzugefügte Einträge folgen danach. Ohne `toggle` ist `enabled` immer `true`.
- Grenzen: 20 Eintragstypen, 30 Felder pro Typ, 256 KB pro Liste.
- In Overlays wird eine Liste als Ganzes geerbt oder überschrieben.

### Felder nur bei Bedarf (`showIf`)

```json
"trenner":      { "type": "select", "label": "Trenner", "options": ["keiner", "linie", "datei"], "default": "keiner" },
"trennerDatei": { "type": "media",  "label": "Trenner-Datei", "showIf": { "field": "trenner", "is": ["datei"] } }
```

`is` ist ein Wert oder eine Liste (Checkbox: `true`/`false`). Oben bezieht sich `field` auf ein oberstes Feld, in
einem Listeneintrag auf ein Feld desselben Eintrags. Ausgeblendete Felder **behalten ihren Wert**, das Widget
bekommt ihn weiterhin. Eine Gruppe ohne sichtbares Feld verschwindet. Im Overlay zählt der wirksame Wert.

### Medien-Feld: `accept`

`"accept": ["image", "video", "audio", "html", "css"]` filtert die Auswahl nach Art. Ohne `accept` bleibt alles
wie bisher (ohne CSS). **CSS-Dateien** lassen sich in die Medien hochladen, z. B. für ein eigenes Stylesheet:

```js
const css = AlertServer.settings.stil;               // Feld { "type": "media", "accept": ["css"] }
if (css) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${AlertServer.media(css)}">`);
```

Ein gewählter Wert, der nicht (mehr) passt oder fehlt, bleibt stehen und wird markiert. Medien in
Widget-Einstellungen gelten als benutzt und ziehen beim Umbenennen mit.

### Ereignis-Feld (`event`)

```json
"ereignis": { "type": "event", "label": "Ereignis", "default": "Twitch.Cheer" }
```

Auswahl mit Suche plus freie Eingabe: Ereignisse der Ereignisbibliothek (erlaubte Quellen), Typen aus dem
Stream-Protokoll und Alert-Namen. Der Wert ist ein String – **mit Punkt** ein Streamer.bot-Ereignis, sonst ein Typ
aus dem Stream-Protokoll (`AlertServer.on('event')`). Ein gewähltes Streamer.bot-Ereignis wird behandelt, als stünde
es unter `"streamerbot"` (abonniert, live per `on('streamerbot')`, Rückblick per `streamerbot.events()`), auch in
Listeneinträgen und Overlay-Überschreibungen – nach dem Speichern, ohne Neustart. Unbekannte Namen werden nicht
abonniert (das Feld zeigt „Ereignis unbekannt“).

### Anleitung (`help`) und Mindestversion (`minServer`)

`"help": "info.html"` zeigt beim Widget den Knopf **„ℹ️ Anleitung“**; er öffnet `/widgets/<id>/info.html` in einem
neuen Tab (nur Dateien im eigenen Ordner). `"minServer": "0.6.3"`: ist der Server älter, wird das Widget trotzdem
installiert, beim Hochladen und beim Widget erscheint aber ein Hinweis.

## Installieren

- **Verwaltung → Widgets → „ZIP“** (oder ZIP auf die Fläche ziehen). `index.html` muss im Hauptordner des ZIPs
  liegen; ein einzelner gemeinsamer Ordner (`mein-widget/index.html`) wird automatisch entfernt.
  Gibt es das Widget schon, fragt die Verwaltung, ob es ersetzt werden soll; Einstellungen und Speicher bleiben dabei erhalten.
- **Oder direkt als Ordner** nach `/data/widgets/<id>/` kopieren (z. B. per SMB-Freigabe auf Unraid).
- Mitgeliefert werden sechs Beispiele: `intro`, `credits`, `rahmen-studio`, `countdown`, `rahmen`, `ereignis-monitor`
  (Quellcode unter [`examples/widgets/`](../examples/widgets/)). Die Lieder von Intro und Credits (Ordner `musik`) liegen auch in
  den Medien ([Nutzungsrechte](../examples/LIZENZ-MUSIK.md)).
- **Bei einem Update des Servers:** Neue Beispiele kommen dazu, aber in kein Overlay. Beispiele, deren Dateien du nicht geändert
  hast, werden aktualisiert; deine Einstellungen bleiben. Geänderte oder selbst hochgeladene mit gleichem Namen bleiben, wie sie
  sind – im Widget und im Fenster „Aktualisiert auf …“ steht dann „Neue Fassung übernehmen“ (der alte Stand wird gesichert).
  Gelöschte Beispiele kommen nicht wieder.

## Starten und Stoppen

Ohne Passwort aufrufbar (z. B. aus Streamer.bot mit *Fetch URL*, vom Stream Deck oder aus dem Browser):

| Adresse | Wirkung |
|---|---|
| `/widget/<id>/start` | startet das Widget (läuft es schon: Neustart mit neuen Startdaten) |
| `/widget/<id>/stop` | stoppt es |
| `/widget/<id>/toggle` | an/aus |
| `/widget/<id>/view` | eigene Browserquelle nur mit diesem Widget (Standard-Einstellungen, ohne Alerts) – mehrere Widgets zusammen: [Overlays](#overlays) |

**Startdaten** als URL-Parameter oder als JSON-Body (POST):

```
http://UNRAID-IP:8787/widget/countdown/start?minuten=10&titel=Gleich%20geht's%20los
```

URL-Parameter kommen als **Strings** an (`"10"`), im JSON-Body bleiben Zahlen Zahlen.
Ohne Startdaten gilt `startData` aus der `widget.json`. In der Verwaltung gibt es dafür ein JSON-Feld.

Der Status (läuft / gestoppt) wird gespeichert: Nach einem Neustart des Containers oder von OBS läuft ein
gestartetes Widget weiter.

**Browserquellen:** Standardmäßig erscheinen alle Widgets in der Haupt-Quelle `/overlay`. Weitere Möglichkeiten:

| URL | Zeigt |
|---|---|
| `/overlay` | alle Ebenen (Standard) |
| `/overlay?widget=<id>` bzw. `/widget/<id>/view` | nur dieses Widget |
| `/overlay?layers=background` | nur bestimmte Ebenen (`background`, `persistent`, `alerts`, kommagetrennt) |

Soll ein Widget **nur** in seiner eigenen Quelle laufen, in der Verwaltung „im Haupt-Overlay anzeigen“ abschalten.

## Das SDK (`window.AlertServer`)

Einbinden mit `<script src="/widget-sdk.js"></script>`.

| | |
|---|---|
| `AlertServer.ready(fn)` | `fn(ctx)` sobald Startdaten und Einstellungen da sind (sofort, falls schon da) |
| `AlertServer.on(ereignis, fn)` | Ereignis abonnieren, liefert eine Funktion zum Abmelden |
| `AlertServer.done()` | Widget ist fertig (z. B. Abspann durchgelaufen), der Server stoppt es |
| `AlertServer.settings` | aktuelle Einstellungen (`fields`) |
| `AlertServer.startData` | Startdaten dieses Laufs |
| `AlertServer.context` | `{ id, runId, startData, settings, preview, layer }` |
| `AlertServer.preview` | `true` in der Vorschau der Verwaltung |
| `AlertServer.paused` / `AlertServer.muted` | Vorschau der Verwaltung angehalten bzw. stumm (Ereignis `preview`) |
| `AlertServer.id` | ID des Widgets |
| `AlertServer.media(name)` | URL einer Datei aus *Medien* (z. B. aus einem `media`-Feld) |
| `AlertServer.asset(pfad)` | URL einer Datei im eigenen Widget-Ordner |
| `AlertServer.storage.get(key?)` | Promise; ohne `key` alles |
| `AlertServer.storage.set(key, wert)` | Promise; dauerhaft gespeichert (max. 1 MB JSON pro Widget) |
| `AlertServer.storage.setAll(obj)` / `.clear()` | Promise |
| `AlertServer.session.events(filter)` | Promise → Liste aus dem [Stream-Protokoll](#stream-protokoll) |
| `AlertServer.chat.history(limit)` | Promise → letzte Chatnachrichten (siehe [Chat](#chat-in-eigenen-widgets)) |
| `AlertServer.context.instance` / `.overlay` | ID der Instanz und Name des Overlays (leer in der Einzelansicht) |

**Ereignisse für `on()`:**

| Ereignis | Daten | Wann |
|---|---|---|
| `start` | `ctx` | einmal nach dem Laden (wie `ready`) |
| `settings` | `settings` | Einstellungen wurden in der Verwaltung geändert |
| `event` | Protokolleintrag | **jedes** neue Ereignis: Alerts **und** `/event`-Aufrufe |
| `alert` | Protokolleintrag | nur Alerts (Teilmenge von `event`) |
| `alert-playing` | `{ id, name, text, kind }` | ein Alert wird gerade angezeigt |
| `alert-finished` | `{ id }` | der Alert ist vorbei |
| `session-reset` | `{}` | das Stream-Protokoll wurde zurückgesetzt |
| `chat` | Chatnachricht | neue Nachricht aus dem Twitch-Chat (Streamer.bot) |
| `chat-delete` | `{ ids }`, `{ user }` oder `{ all: true }` | Nachricht gelöscht, Nutzer gebannt/Timeout, Chat geleert |
| `stop` | `{}` | das Widget wird gleich entfernt (`fadeOut` Sekunden Zeit zum Ausblenden) |

Ein **Protokolleintrag** sieht so aus:

```json
{ "id": "a1b2c3d4e5", "at": 1765978123456, "kind": "event", "type": "first-words",
  "data": { "user": "Zuschauer123", "userId": "12345", "message": "Hallo!" } }
```

`kind` ist `alert` (Alert-Name in `type`, Variablen in `data`) oder `event`.
Der Speicher (`storage`) ist in der **Vorschau** nur im Arbeitsspeicher, damit Tests nichts verändern.

## Overlays

Ein **Overlay** ist eine Zusammenstellung mehrerer Widgets für **eine** OBS-Browserquelle – z. B. eins pro Szene:

| Browserquelle | Inhalt (Beispiel) |
|---|---|
| `/overlay` | Overlay „standard“ |
| `/overlay/gameplay` | Chat klein unten links, Rahmen, Alerts |
| `/overlay/just-chatting` | Chat groß rechts, Chat-GIFs, Alerts |
| `/widget/<id>/view` | nur ein Widget mit seinen Standard-Einstellungen (ohne Alerts) |

Verwaltung → **Overlays**: Overlay anlegen (der Name wird Teil der Adresse), Widgets hinzufügen, in der Vorschau
anklicken, verschieben und skalieren, Einstellungen der gewählten Instanz ändern, speichern.

- Jede **Instanz** hat eigene Position, Ebene (`background`/`persistent`) und Reihenfolge.
  Dasselbe Widget darf mehrfach vorkommen (z. B. zwei Rahmen).
- **Einstellungen erbt die Instanz vom Widget** (Verwaltung → Widgets) – auch spätere Änderungen. Im Overlay kann
  jedes Feld einzeln **überschrieben** werden („Überschreiben“ / „↺ Widget-Wert“); nur diese Felder gelten dann
  abweichend für die Instanz.
- **Alerts** lassen sich pro Overlay ein- und ausschalten. Overlays ohne Alerts zählen nicht für die Warteschlange.
- **Starten/Stoppen** bleibt pro Widget: `/widget/countdown/start` zeigt den Countdown in allen Overlays, die ihn
  enthalten. Widgets mit `alwaysOn` (z. B. Chat) sind immer sichtbar.
- Im Widget kommen die wirksamen Einstellungen an (Widget + Überschreibungen, `AlertServer.settings`); `AlertServer.context.instance`
  unterscheidet mehrere Instanzen (z. B. für `storage`-Schlüssel).
- Beim Update von 0.3 wurde aus dem bisherigen Haupt-Overlay das Overlay „standard“.
- **Medien direkt im Overlay** („+ Medium“): Bild, Video (z. B. animierter Rahmen) oder Ton aus den Medien – ohne
  Widget, mit Position, Ebene und Reihenfolge wie Widgets. Start **„Immer“** oder **„Per Link“**
  (`/medium/<name>/start|stop|toggle`, geschützt über die Freigaben; gleicher Name in mehreren Overlays = alle).
  Abspielen: endlos, endlos mit Pause (aus-/einblenden), X-mal, X-mal mit Pause; Bilder dauerhaft oder mit
  Anzeigedauer (GIF/animiertes WebP wie Bilder). Einblenden/Ausblenden/Pause in Sekunden, nach dem letzten Durchlauf
  ausblenden oder letztes Bild stehen lassen, Video standardmäßig stumm („Ton an“ + Lautstärke), Deckkraft.

### Vorschau: Pause und Ton aus

„⏸ Pause“ und „Ton aus“ in den Vorschauen der Verwaltung halten auch Widgets an, die per JavaScript animieren:
Das SDK merkt sich alle Medien (auch `new Audio()`) und `AudioContext`e, hält `requestAnimationFrame`,
`performance.now()`, `Date.now()` und Timer an – danach geht es an derselben Stelle weiter. Nur in der Vorschau,
in OBS ändert sich nichts. Wer es selbst steuern will: `AlertServer.on('preview', ({ paused, muted }) => …)`.
Grenze: Kopiert ein Widget `performance.now` vorher in eine eigene Variable, greift das Anhalten dort nicht.

## Positionsrahmen

Beim Positionieren in der Vorschau zeigt die Verwaltung einen Rahmen um das Widget. Füllt das Widget nicht die
ganze Fläche, markiere den sichtbaren Bereich mit `data-layout-box` – dann umfasst der Rahmen genau diesen:

```html
<div id="chat" data-layout-box style="position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:560px; height:600px">…</div>
```

Am besten den Bereich in der Mitte der Fläche ausrichten; die Position (`layout`) verschiebt ihn dann.

## Chat in eigenen Widgets

Ist in der Verwaltung unter **Chat** die Verbindung zu Streamer.bot eingerichtet ([chat.md](chat.md)), bekommt
jedes Widget den Twitch-Chat:

```js
AlertServer.ready(async () => {
  (await AlertServer.chat.history(50)).forEach(zeige);   // Verlauf
});
AlertServer.on('chat', zeige);                            // neue Nachrichten
AlertServer.on('chat-delete', (w) => { /* w.ids | w.user | w.all */ });
```

Eine Chatnachricht ist bereits aufbereitet:

```json
{
  "id": "b2c…", "at": 1765978123456, "text": "Hallo Kappa",
  "user": { "id": "123", "login": "zuschauer", "name": "Zuschauer", "color": "#FF4500",
            "roles": { "broadcaster": false, "mod": false, "vip": false, "sub": true },
            "badges": [ { "name": "subscriber", "group": "sub", "url": "https://…" } ] },
  "parts": [ { "t": "text", "v": "Hallo " },
             { "t": "emote", "name": "Kappa", "url": "https://…", "urlStatic": "https://…", "provider": "twitch", "animated": false } ],
  "gifs": [],
  "flags": { "first": false, "highlighted": false, "me": false, "reply": false, "bits": 0 },
  "event": null   // bei Chat-Ereignissen: { "type": "serie"|"abo"|"resub"|"ankuendigung"|"bits"|"belohnung"|"cheer",
                  //   "vars": { "name": "…", "anzahl": "5", … }, "system": "Twitch-Originaltext", "color": "PURPLE" }
}
```

`parts` enthält außerdem `{ "t": "link", "v": "https://…", "image": true|false }`. Text immer mit `textContent`
einsetzen. Der eingebaute Chat (`app/widgets/chat/`) ist ein vollständiges Beispiel.

## Ereignisse aus Streamer.bot

Nicht alles soll einen sichtbaren Alert auslösen, z. B. die **erste Chatnachricht** eines Zuschauers. Dafür gibt es
`/event`: Es wird nur protokolliert und an alle Widgets geschickt, ohne Anzeige und ohne Warteschlange.

- **C#:** In der Verwaltung unter *Einrichtung → „SendEvent.cs herunterladen“*, als Aktion „Event senden“ anlegen
  (wie „Alert senden“). Der Trigger-Name wird zum Typ: *First Words* → `first-words`. Alle Variablen des Triggers
  werden übertragen. Eigener Typ: Argument `eventType` setzen.
- **Ohne C#:** `http://UNRAID-IP:8787/event?type=first-words&user=%user%` (*Fetch URL*)
- **JSON:** `POST /event` mit `{ "type": "first-words", "data": { "user": "…" } }`

Der Typ wird vereinfacht (`First Words` → `first-words`, Umlaute → `ae`/`oe`/`ue`).
Typische Verknüpfungen: *First Words* (alle Chatter), *Follow*, *Sub*, *Gift Sub*, *Cheer*, *Raid*, *Donation*.
Alles, was schon als **Alert** geschickt wird, steht ohnehin im Protokoll und muss nicht zusätzlich als Ereignis kommen.

## Stream-Protokoll

Der Server merkt sich alle Alerts und Ereignisse seit dem letzten Zurücksetzen (max. 5000, bleibt bei Neustarts
erhalten). Perfekt für einen Abspann.

| Adresse | |
|---|---|
| `GET /session/events?kind=event&type=first-words,follow&since=<ms>&limit=100` | Einträge filtern (alle Parameter optional) |
| `/session/reset` | Protokoll leeren, z. B. beim Streamstart (Streamer.bot: *Stream Online* → *Fetch URL*) |

In der Verwaltung: *Warteschlange & Verlauf → Stream-Protokoll*.

## Lebenszyklus

1. **Start** (`/widget/<id>/start`): Das Widget bekommt eine neue `runId` und wird geladen. `ready`/`start` feuern.
2. **OBS lädt neu** (Szenenwechsel mit „aktualisieren“, OBS-Neustart): Das Widget wird mit **derselben** `runId`
   und denselben Startdaten neu geladen. Zustand, der das überleben soll (z. B. die Endzeit eines Countdowns),
   im `storage` ablegen, am besten zusammen mit der `runId`:
   ```js
   AlertServer.ready(async (ctx) => {
     const s = await AlertServer.storage.get();
     let ende = s.runId === ctx.runId ? s.ende : null;
     if (!ende) {
       ende = Date.now() + Number(ctx.startData.minuten || 5) * 60000;
       await AlertServer.storage.setAll({ runId: ctx.runId, ende });
     }
     // … ab hier mit "ende" rechnen
   });
   ```
3. **Stop** (`/widget/<id>/stop`, Verwaltung oder `AlertServer.done()`): `stop` feuert, nach `fadeOut` Sekunden wird
   das Widget entfernt.

## Entwickeln und testen

- **Vorschau in der Verwaltung:** *Widgets → Widget wählen → „Vorschau (nur hier)“*. Läuft nur im Browser,
  nicht in OBS. Mit „Ereignis an Vorschau senden“ lassen sich `event`-Ereignisse simulieren.
- **Direkt im Browser:** `http://UNRAID-IP:8787/widgets/<id>/index.html` – das SDK holt sich dann Kontext und
  Ereignisse selbst vom Server (praktisch mit den Entwicklertools).
- **Schnell ändern:** Dateien direkt in `/data/widgets/<id>/` bearbeiten, danach Vorschau neu starten bzw. das
  Widget neu starten.
- Test-Ereignisse ohne Streamer.bot: `http://UNRAID-IP:8787/event?type=first-words&user=Test1`
- Fehler im Widget landen in der Browser-Konsole (OBS: Browserquelle → *Interagieren* zeigt keine Konsole,
  daher lieber im Browser testen).

## Beispiel: Abspann (Skizze)

Listet alle Chatter, Follower, Subs usw. dieses Streams und lässt sie nach oben durchlaufen. Voraussetzung:
„First Words“ in Streamer.bot schickt ein Ereignis (siehe oben), Follows/Subs kommen als Alerts oder Ereignisse.

```html
<div id="liste"></div>
<script src="/widget-sdk.js"></script>
<script>
  AlertServer.ready(async () => {
    const ev = await AlertServer.session.events({});
    const gruppen = { 'Chatter': 'first-words', 'Follower': 'follow', 'Subs': 'sub,resub', 'Gifts': 'gift-sub' };
    const liste = document.getElementById('liste');
    for (const [titel, typen] of Object.entries(gruppen)) {
      const t = typen.split(',');
      const namen = [...new Set(ev.filter((e) => t.includes(e.type)).map((e) => e.data.user).filter(Boolean))];
      if (!namen.length) continue;
      liste.insertAdjacentHTML('beforeend', `<h2>${titel}</h2>`);
      for (const n of namen) { const p = document.createElement('p'); p.textContent = n; liste.appendChild(p); }
    }
    const dauer = Math.max(15, liste.offsetHeight / 60);           // ~60 px pro Sekunde
    liste.animate([{ transform: 'translateY(100vh)' }, { transform: 'translateY(-100%)' }],
                  { duration: dauer * 1000, easing: 'linear', fill: 'forwards' })
         .finished.then(() => AlertServer.done());
  });
</script>
```

Namen immer mit `textContent` einsetzen (nicht `innerHTML`), denn sie stammen aus dem Chat.

## HTML-Alerts mit dem SDK

Eine HTML-Datei unter *Medien* kann als Alert laufen (siehe [overlay-typen.md](overlay-typen.md#html-alert)).
Bindet sie `/widget-sdk.js` ein, bekommt sie die Variablen direkt – ganz ohne Parameter-Vorlage:

```html
<script src="/widget-sdk.js"></script>
<script>
  AlertServer.ready((ctx) => {
    // ctx.kind === 'alert', ctx.vars = alle Variablen aus Streamer.bot, ctx.alert = { id, name, text }
    document.getElementById('name').textContent = AlertServer.vars.user || 'Jemand';
    animation().then(() => AlertServer.done()); // Alert beenden -> der nächste kommt dran
  });
</script>
```

Ohne `done()` endet der Alert spätestens nach `MAX_ALERT_S` (60 s). Speicher (`storage`) gibt es in HTML-Alerts
nur im Arbeitsspeicher; das Stream-Protokoll (`session.events`) funktioniert. Direkt im Browser geöffnet
(`/media/datei.html?user=Test`) liest das SDK die Variablen aus der Adresse.
