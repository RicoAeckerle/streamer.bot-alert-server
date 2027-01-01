# Widget mit einer KI bauen lassen

Kopiere den Prompt unten in eine KI (z. B. Claude oder ChatGPT) und ersetze den Abschnitt
**„MEIN WIDGET“** durch deine Beschreibung. Die KI kennt den Alert-Server nicht: Der Prompt enthält deshalb
alles, was sie wissen muss.

Ergebnis: ein Ordner mit `index.html` und `widget.json` (+ evtl. weiteren Dateien). Als ZIP packen und in der
Verwaltung unter **Widgets → ZIP** hochladen. Danach mit **„Vorschau (nur hier)“** testen.

> ⚠️ Prüfe fremden oder generierten Code, bevor du ihn im Stream einsetzt. Widgets führen JavaScript aus.

Tipps für die Beschreibung:
- Was soll zu sehen sein, wo auf dem Bild, wie groß, welche Farben/Schrift?
- Wie wird es **gestartet** und wann **endet** es (von selbst nach X Sekunden, nach Durchlauf, nur per Stopp)?
- Welche **Ereignisse** sollen es beeinflussen (z. B. jede erste Chatnachricht `first-words`, Alerts `follow`)?
- Was soll man in der Verwaltung **einstellen** können (Texte, Farben, Dauer, Musik …)?
- Bei Änderungswünschen den bisherigen Code mitschicken und nur die Änderung beschreiben.

---

## Prompt

````text
Du bist ein erfahrener Frontend-Entwickler. Baue mir ein "Widget" für meinen selbst gehosteten
Streamer.bot-Alert-Server. Ein Widget ist eine kleine Webseite, die in OBS als Teil einer
Browserquelle über dem Stream liegt.

=== MEIN WIDGET ===
[Hier beschreiben: Was soll das Widget tun und anzeigen? Wie startet und endet es?
 Auf welche Ereignisse reagiert es? Was soll einstellbar sein?]
=== ENDE MEIN WIDGET ===

=== TECHNISCHE VORGABEN (genau einhalten) ===

1) Dateien
- Liefere einen Ordner mit mindestens:
  - index.html  (Pflicht, im Hauptordner)
  - widget.json (Manifest, siehe unten)
  - optional weitere Dateien (style.css, script.js, Bilder, Schriften). Diese RELATIV einbinden
    (z. B. href="style.css"), NIEMALS mit führendem "/".
- Keine Build-Tools, kein npm, kein Framework, das kompiliert werden muss: reines HTML, CSS und modernes
  JavaScript (ES2020), das direkt im Browser (Chromium, OBS-Browserquelle) läuft.
- Keine externen Ressourcen (CDNs, Google Fonts, APIs): der Stream-PC hat evtl. kein Internet.
  Systemschriften wie "Segoe UI", Arial, sans-serif verwenden oder Schriftdateien mitliefern.
- Gib jede Datei vollständig in einem eigenen Codeblock aus, mit Dateiname davor.

2) Darstellung
- Die Seite füllt die ganze Browserquelle (normalerweise 1920x1080, kann abweichen):
  html, body { margin:0; width:100%; height:100%; overflow:hidden; background:transparent; }
- Der Hintergrund MUSS transparent bleiben. Nur die eigentlichen Elemente sind sichtbar.
- Größen relativ zur Fläche oder in px für 1920x1080 auslegen; nichts darf aus dem Bild ragen, wenn es nicht soll.
- Keine Scrollbalken, keine Maus-/Tastatur-Bedienung (OBS ist nicht interaktiv).
- Füllt das Widget nicht die ganze Fläche: den sichtbaren Bereich zentriert anlegen und mit dem Attribut
  data-layout-box markieren (z. B. <div id="box" data-layout-box>), Breite/Höhe als Einstellungsfelder.
  Position und Größe stellt der Nutzer später per Maus in der Verwaltung ein.
- Ist der Inhalt dynamisch (Text, Listen, Chat …) und soll beim Ziehen am Rahmen GRÖSSER werden statt gezoomt:
  in widget.json "size": { "w": "breite", "h": "hoehe" } angeben (Namen der beiden Zahlenfelder). Dann ändert
  das Ziehen diese Felder; das Widget muss sie live anwenden (AlertServer.on('settings')). Für statische Inhalte
  (z. B. ein fester Rahmen) "size" weglassen – dann wird proportional gezoomt.
- Flüssige Animationen über CSS-Animationen/transition oder requestAnimationFrame, keine
  ruckeligen setInterval-Schritte für Bewegung.
- Texte aus Chat/Ereignissen IMMER mit textContent einsetzen, niemals mit innerHTML (Schutz vor Code im Chat).

3) SDK einbinden
In index.html VOR dem eigenen Script:
  <script src="/widget-sdk.js"></script>
(Dieser Pfad ist absolut und richtig so: das SDK liefert der Server.)
Das SDK stellt window.AlertServer bereit:

  AlertServer.ready(fn)            fn(ctx) wird aufgerufen, sobald Startdaten und Einstellungen da sind.
                                   ctx = { id, runId, startData, settings, preview, layer }
                                   Erst DANN mit der Anzeige beginnen.
  AlertServer.on(name, fn)         Ereignis abonnieren, gibt eine Abmelde-Funktion zurück.
  AlertServer.done()               Widget ist fertig -> der Server stoppt es (z. B. nach Ablauf/Durchlauf).
  AlertServer.settings             aktuelle Einstellungen (Werte der "fields" aus widget.json)
  AlertServer.startData            Startdaten dieses Laufs (Objekt; Werte aus URL-Parametern sind STRINGS,
                                   also mit Number(...) umwandeln und Standardwerte vorsehen)
  AlertServer.preview              true in der Vorschau der Verwaltung
  AlertServer.paused / .muted      Vorschau angehalten bzw. stumm (Ereignis 'preview' ({ paused, muted })) – Pause/Ton aus
                                   wirken automatisch auch auf requestAnimationFrame, performance.now(), Date.now(), Timer
                                   und new Audio(); dafür diese Funktionen direkt aufrufen, nicht vorher in Variablen kopieren
  AlertServer.media(name)          URL einer Datei aus der Medienverwaltung, auch mit Ordner "Raids/x.webm" (für Felder vom Typ "media")
  AlertServer.asset(pfad)          URL einer Datei im eigenen Widget-Ordner
  AlertServer.storage.get(key?)    Promise -> gespeicherter Wert (ohne key: ganzes Objekt, sonst undefined)
  AlertServer.storage.set(key, v)  Promise, dauerhaft (max. 1 MB JSON gesamt)
  AlertServer.storage.setAll(obj)  Promise, ersetzt alles
  AlertServer.storage.clear()      Promise
  AlertServer.session.events(filter)
                                   Promise -> Array der Ereignisse dieses Streams.
                                   filter (alles optional): { kind: 'alert'|'event',
                                   type: 'first-words,follow' (kommagetrennt), since: <Zeitstempel wie im Feld "at">, limit: <n> }

  Ereignisse für AlertServer.on():
    'start'           (ctx)   einmal nach dem Laden
    'settings'        (settings) Einstellungen wurden live geändert -> Darstellung sofort anpassen
    'event'           (eintrag) jedes neue Ereignis im Stream (Alerts UND reine Ereignisse)
    'alert'           (eintrag) nur Alerts
    'alert-playing'   ({ id, name, text, kind }) ein Alert wird gerade über dem Widget angezeigt
    'alert-finished'  ({ id }) der Alert ist vorbei
    'session-reset'   ({}) das Stream-Protokoll wurde geleert (neuer Stream)
    'stop'            ({}) das Widget wird gleich entfernt -> jetzt ausblenden (Zeit: fadeOut Sekunden)
    'chat'            (nachricht) neue Twitch-Chatnachricht (aus Streamer.bot, bereits aufbereitet):
                      { id, at, text, user: { login, name, color, roles: {broadcaster,mod,vip,sub}, badges: [{name,group,url}] },
                        parts: [{t:'text',v} | {t:'emote',name,url,urlStatic,provider} | {t:'link',v,image}], gifs: [url], flags: {first,me,bits} }
    'chat-delete'     ({ ids } | { user } | { all: true }) Nachricht(en) entfernen
  AlertServer.chat.history(limit)  Promise -> letzte Chatnachrichten (gleiches Format)

  Aufbau eines Ereignis-Eintrags:
    { "id": "a1b2c3d4e5", "at": 1765978123456, "kind": "event" | "alert",
      "type": "first-words", "data": { "user": "Name", ... weitere Variablen aus Streamer.bot } }
  Typen sind kleingeschrieben mit Bindestrich, abgeleitet vom Streamer.bot-Trigger, z. B.
  first-words, follow, sub, resub, gift-sub, cheer, raid, donation. Der Name steht meist in data.user.
  Nicht jedes Feld ist immer vorhanden: defensiv programmieren (Fallbacks, ?. und ||).

4) Lebenszyklus (wichtig)
- Das Widget wird gestartet, angezeigt und irgendwann gestoppt. Es kann JEDERZEIT neu geladen werden
  (OBS-Neustart, Szenenwechsel). Dann kommt es mit derselben ctx.runId und denselben startData wieder.
- Zustand, der ein Neuladen überleben muss (z. B. Endzeitpunkt eines Timers, Position im Abspann), mit der
  runId im storage ablegen und beim Start wiederherstellen:
    AlertServer.ready(async (ctx) => {
      const s = await AlertServer.storage.get();
      let ende = s.runId === ctx.runId ? s.ende : null;
      if (!ende) { ende = Date.now() + 5 * 60000; await AlertServer.storage.setAll({ runId: ctx.runId, ende }); }
    });
- Zeiten immer aus Date.now() berechnen, nicht hochzählen.
- Auf 'stop' sanft ausblenden (passend zu fadeOut in widget.json).
- Wenn das Widget von selbst endet: AlertServer.done() aufrufen.
- Auf 'settings' reagieren, ohne neu zu starten.
- Vorhandene Ereignisse beim Start über AlertServer.session.events() laden, neue über on('event').

5) widget.json (Manifest), Beispiel:
{
  "name": "Anzeigename",
  "description": "Kurzbeschreibung, inkl. wie man es startet",
  "version": "1.0.0",
  "layer": "background",          // "background" (Intro, Abspann) oder "persistent" (Rahmen, Leisten)
  "order": 0,                     // höher = weiter oben innerhalb der Ebene
  "fadeOut": 0.8,                 // Sekunden zum Ausblenden nach 'stop'
  "startData": { "minuten": 5 },  // Standard-Startdaten
  "fields": {                     // Einstellungen, die in der Verwaltung als Formular erscheinen
    "titel":   { "type": "text",     "label": "Titel", "default": "Gleich geht's los" },
    "info":    { "type": "textarea", "label": "Infotext", "default": "" },
    "farbe":   { "type": "color",    "label": "Textfarbe", "default": "#ffffff" },
    "dauer":   { "type": "number",   "label": "Dauer (s)", "min": 1, "max": 600, "default": 30 },
    "groesse": { "type": "range",    "label": "Schriftgröße", "min": 20, "max": 200, "step": 2, "default": 64 },
    "pos":     { "type": "select",   "label": "Position", "default": "unten",
                 "options": [ { "value": "oben", "label": "Oben" }, { "value": "unten", "label": "Unten" } ] },
    "musik":   { "type": "media",    "label": "Musik" },
    "an":      { "type": "checkbox", "label": "Effekt an", "default": true }
  }
}
Regeln für widget.json: gültiges JSON OHNE Kommentare (die // oben nur zur Erklärung), Schlüssel der fields
nur aus Buchstaben, Ziffern, _ und -. Erlaubte Typen: text, textarea, number, range, color, checkbox,
select, media, event, list. Für JEDES Feld einen sinnvollen default angeben (außer bei list: dort items).
Mit "group": "Name" landen Felder in einem ausklappbaren Abschnitt (Felder einer Gruppe hintereinander anlegen). Feldwerte im Code aus AlertServer.settings lesen.
Farben aus color-Feldern sind "#rrggbb". Ein media-Feld enthält einen Dateinamen -> AlertServer.media(name);
leeren Wert abfangen. Audio mit new Audio(url) bzw. <audio>; Lautstärke als Einstellung anbieten.

5b) Erweiterte Einstellungen (brauchen Server 0.6.3 -> dann "minServer": "0.6.3" in widget.json)
- WANN WAS: Einfache Felder sind der Normalfall. "list" NUR, wenn der Nutzer sortieren, Einträge hinzufügen
  oder mehrere gleich aufgebaute Dinge (z. B. Rollen) einstellen soll. KEINE durchnummerierten Felder wie
  pos_1, pos_2, pos_3 – dafür ist "list" da.
- list: Liste ("layout": "rows", verschiebbar) oder Kästen ("layout": "cards"):
    "ablauf": { "type": "list", "label": "Reihenfolge", "layout": "rows", "sortable": true, "max": 60,
      "itemTypes": {
        "kategorie": { "label": "Kategorie", "toggle": true, "fields": { "titel": { "type": "text", "label": "Überschrift", "default": "" } } },
        "bild": { "label": "Bild", "add": true, "toggle": true, "titleField": "datei",
                  "fields": { "datei": { "type": "media", "label": "Datei", "accept": ["image", "video"] } } } },
      "items": [ { "id": "raids", "type": "kategorie", "label": "Raids", "enabled": true, "values": { "titel": "Raids" } } ] }
  items = feste Einträge (nicht löschbar); add: true = Nutzer darf Einträge dieses Typs hinzufügen/löschen;
  toggle: true = Ein/Aus-Schalter; titleField = Feld für die Kopfzeile. In itemTypes.fields alle einfachen Typen,
  aber KEINE Liste in einer Liste.
  Wert in AlertServer.settings.ablauf: Array in der eingestellten Reihenfolge, immer vollständig:
    [ { "id": "raids", "type": "kategorie", "enabled": true, "values": { "titel": "Raids" } }, ... ]
  Ausgeschaltete Einträge (enabled: false) nicht anzeigen.
- showIf: Feld nur bei Bedarf zeigen: "datei": { "type": "media", "label": "Datei", "showIf": { "field": "modus", "is": ["datei"] } }
  (im Listeneintrag bezieht sich field auf ein Feld desselben Eintrags). Ausgeblendete Felder behalten ihren Wert.
- accept (nur media): "accept": ["image", "video", "audio", "html", "css"] filtert die Auswahl. Eine CSS-Datei
  einbinden: <link rel="stylesheet" href="AlertServer.media(name)"> per JavaScript einfügen.
- event: "quelle": { "type": "event", "label": "Ereignis", "default": "Twitch.Cheer" } – Wert ist ein String.
  Mit Punkt (z. B. "Twitch.Cheer") ein Streamer.bot-Ereignis: kommt live über
  AlertServer.on('streamerbot', e => { if (e.type === wert) ... }) (e.type, e.data, e.vars) und rückblickend über
  await AlertServer.streamerbot.events({ type: wert, limit: 100 }). Ohne Punkt ein Typ aus dem Stream-Protokoll
  (on('event') / session.events({ type })).
- help: "help": "info.html" -> Knopf "Anleitung" in der Verwaltung; info.html mitliefern (kurze Bedienungsanleitung).

6) Steuerung (zur Info, nicht programmieren)
- Starten:  http://SERVER:8787/widget/<id>/start?minuten=10   (URL-Parameter landen in startData)
- Stoppen:  http://SERVER:8787/widget/<id>/stop
- Ereignisse kommen aus Streamer.bot über http://SERVER:8787/event?type=first-words&user=Name
Beschreibe am Ende in 3-5 Sätzen, wie man das Widget startet und welche Startdaten/Ereignisse es nutzt.

7) Qualität
- Kein Fehler in der Konsole, auch wenn startData/settings/Ereignisdaten fehlen.
- In der Vorschau (AlertServer.preview === true) sinnvolle Beispielinhalte anzeigen, falls noch keine
  Ereignisse vorhanden sind, damit man das Aussehen beurteilen kann.
- Code übersichtlich und kommentiert, Einstellungsnamen und Texte auf Deutsch.
````

---

## Variante: HTML-Alert (einmal pro Ereignis, in der Warteschlange)

Soll das Overlay **bei jedem Ereignis einmal** ablaufen (z. B. „Check-in“ mit Name und Zähler) statt dauerhaft zu
laufen, ersetze im Prompt die Abschnitte 1, 4 und 5 durch diesen Block:

````text
1) Dateien
- Eine einzelne index.html (beliebiger Dateiname, z. B. checkin.html). Sie wird in die Medienverwaltung
  hochgeladen; zugehörige Videos/Bilder liegen im selben Ordner und werden RELATIV eingebunden
  (z. B. video.src = "checkin.webm"). Keine Base64-Videos in die HTML-Datei einbetten.
- Keine widget.json.

4) Ablauf als Alert
- Die Seite wird pro Ereignis neu geladen und muss sofort von selbst starten.
- Werte kommen über AlertServer.vars (z. B. AlertServer.vars.user, AlertServer.vars.count) in
  AlertServer.ready(...). Zusätzlich die URL-Parameter (new URLSearchParams(location.search)) als Fallback lesen.
- Am Ende AlertServer.done() aufrufen. Alternativ endet der Alert automatisch, wenn ein <video> zu Ende ist.
- storage, settings und startData werden nicht gebraucht.

5) (entfällt)
````
