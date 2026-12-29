# Webansichten (Monitoring)

Frei zusammengestellte Seiten mit Live-Inhalten – gedacht z. B. für ein **Tablet am Tisch**, das Chat, Ereignisse,
Twitch-Infos und Knöpfe zeigt. Eingerichtet unter **Verwaltung → 📊 Monitoring → Webansichten**.

```
Tablet / Handy / zweiter Monitor  ──►  http://UNRAID-IP:8787/ansicht/tisch-tablet
                                       Chat · Ereignisliste · Warteschlange · Twitch-Infos · Uhr · Knöpfe · Alerts
```

## Einschalten

Ganz oben auf der Seite: **„Webansichten aktiv“**. Ausgeschaltet sind alle Links gesperrt, und der Server abonniert
keine zusätzlichen Ereignisse bei Streamer.bot (Ressourcen schonen). Eingeschaltet fordern die Webansichten nur an,
was ihre Elemente brauchen – z. B. die Zuschauerzahl (ViewerCountUpdate) nur, wenn Twitch-Infos sie anzeigen; die
Ereignisliste nur die gezeigten Arten. Alles andere bleibt in *Streamer.bot → Ereignisse* abwählbar. Chat, Ereignisse und Streamer.bot-Knöpfe
brauchen die Verbindung zu Streamer.bot (**Verwaltung → Chat**).

## Ansicht anlegen

- **Name** (Pflicht) – daraus entsteht der Link: „Tisch Tablet“ → `/ansicht/tisch-tablet`
- **Breite** fest in Pixeln, **Höhe** fest oder *dynamisch* (wächst bis zum untersten Element, dann scrollbar)
- **Hintergrund**, **Zugriff** (siehe unten), **Alerts** (siehe unten)
- **Elemente** hinzufügen, in der Vorschau (Originalgröße, unter den Einstellungen) verschieben und an den Ecken in
  der Größe ändern. Sie rasten an den Rändern, der Mitte und an anderen Elementen ein – mit gedrückter **Alt**-Taste frei.
  ▲/▼ legt Elemente nach vorne oder hinten, ⧉ verdoppelt. **„Vorschau einpassen“** verkleinert große Ansichten, bis sie
  ganz ins Fenster passen (nur hier, pro Browser gemerkt; die Werte bleiben echte Pixel). Neue Elemente landen an der freien Stelle, die oben links am
  nächsten liegt (direkt angrenzend); ist kein Platz, oben links – bei dynamischer Höhe unter den anderen Elementen.
- **Webansichten leeren** (oben im Tab oder als Knopf-Funktion „Webansichten leeren“): Chat (nur in den Webansichten,
  OBS bleibt), Ereignisliste und/oder die Zähler der Twitch-Infos – für alle Webansichten. Verlauf, Ereignisspeicher,
  Stream-Protokoll und Archiv bleiben unberührt.
- Speichern über die Speicherleiste (Strg+S)

**Auf dem Gerät** wird die Ansicht immer ganz ins Fenster eingepasst (verkleinert oder vergrößert, ohne
Scrollbalken, nichts verrutscht – auch beim Drehen des Tablets). Bei dynamischer Höhe wird nur auf die Breite
eingepasst, dann kann man scrollen.

## Elemente

| Element | Inhalt |
|---|---|
| 💬 **Chat** | langer Verlauf zum Scrollen, Uhrzeit, Abzeichen, Emotes, Chat-Ereignisse (Serie, Resub, Ankündigung … mit den Kopfzeilen aus dem Chat-Widget), gelöschte Nachrichten durchgestrichen oder entfernt. **Ausblenden:** Bots, bestimmte Nutzer, !Befehle – nur normale Nachrichten, Chat-Ereignisse dieser Nutzer bleiben sichtbar |
| 📋 **Ereignisliste** | die **Alerts** (alle außer … oder nur gewählte) mit **Alert-Text** oder **Twitch-Systemnachricht**; Ereignisse ohne Alert wahlweise dazu, farblich hinterlegt (mit Systemnachricht); zusätzlich je Ereignisart (Follow, Sub/Resub, Gift-Subs, Raid, Bits, First Words, Hype-Train) ausblendbar – siehe unten |
| ⏳ **Warteschlange** | als Zahl (wartend + was gerade läuft) oder als Liste |
| 📈 **Twitch-Infos** | Zuschauer live, Stream läuft seit, neue Follower / Subs / Bits **in diesem Stream** (Neustart bei „Stream online“) |
| 🕒 **Uhr** | mit oder ohne Sekunden und Datum |
| 🖼️ **Overlay** / 🧩 **Widget** | ein Overlay bzw. die Einzelansicht eines Widgets, eingepasst in den Rahmen |
| 🏞️ **Bild**, ▭ **Hintergrund**, 🔤 **Text** | statische Elemente (Bilder aus *Medien*) |
| 🔘 **Knopf** | löst eine **Streamer.bot-Aktion** aus (Liste kommt von Streamer.bot) oder eine Funktion des Alert-Servers: Alerts pausieren/fortsetzen/umschalten, überspringen, letzten Alert wiederholen, Widget starten/stoppen/umschalten, Chat leeren. Optional mit Sicherheitsabfrage |

### Blinken und Ton bei Neuem

Chat, Ereignisliste und Warteschlange können bei neuen Einträgen **blinken** – damit man eine neue Chatnachricht aus
dem Augenwinkel bemerkt:

- **Was blinkt:** Rahmen des Elements, Hintergrund des Elements oder die **ganze Webansicht**
- **Farben** (mehrere im Wechsel, z. B. `#ff0000, #ffcc00`), **Wechsel-Intervall**, **Dauer**
- **Ausnahmen:** Bots (Liste), eigene Nachrichten (Broadcaster), `!`-Befehle, bestimmte Nutzer; bei der
  Ereignisliste je Ereignisart
- **Ton:** 4 eingebaute Pings (im Browser erzeugt) oder eine Datei aus *Medien*, mit Lautstärke. Browser spielen Ton
  erst nach einer Berührung ab – die Ansicht zeigt dafür einmal „Antippen für Ton“.


## Ereignisliste: Alerts und Ereignisse

Die Ereignisliste zeigt in erster Linie die **ausgelösten Alerts**:

- **Alerts in der Liste:** „alle außer …“ oder „nur gewählte“ – die Namen unter *Alerts (Namen)* eintragen (die
  vorhandenen stehen darunter).
- **Geld-Ereignisse** (Sub, Resub, Gift-Subs, Bits, Spenden, Super Chats …) sind farbig und fett **hervorgehoben**
  (abschaltbar, Farbe einstellbar) und lassen sich filtern: „alle“, **„nur Geld-Ereignisse“**, **„ohne
  Geld-Ereignisse“**. Tipp: zwei Ereignislisten nebeneinander, links „nur“, rechts „ohne“. Im Alert legt
  **„Geld-Ereignis“** fest, ob er dazuzählt: *automatisch* (nach dem Ereignis), *ja* oder *nein* – bei Link/C#-Alerts
  bitte selbst wählen.
- **Spenden** (StreamElements, Streamlabs, Ko-fi, TipeeeStream, Fourthwall, DonorDrive, TreatStream, Pally.gg,
  Twitch-Charity, YouTube Super Chat/Sticker) erscheinen mit Betrag und Nachricht, sobald die Quelle unter
  *Streamer.bot → Quellen* erlaubt ist – ebenso Mitgliedschaften (YouTube) und Abos (Kick). Die Webansicht erzwingt
  diese Quellen nicht. Nicht öffentliche Ko-fi-Nachrichten werden nicht gezeigt.
- **Gift-Bomb = eine Zeile** („Lena verschenkt 20 Abos“). Die einzelnen Abos daraus bekommen keine eigene Zeile, der
  Zähler zählt sie alle mit. Einzeln verschenkte Abos stehen wie gewohnt in der Liste.
- **Text bei Alerts:** der **„Text in der Ereignisliste“** aus dem Alert (leer = Alert-Text) oder die
  **Twitch-Systemnachricht**. Eine echte
  Systemnachricht schickt Twitch bei Sub, Resub und Gift-Sub; bei Follow, Raid, Bits, First Words und Hype-Train steht
  der deutsche Text (z. B. „Max folgt jetzt“).
- **Ereignisse ohne Alert anzeigen:** Twitch-Ereignisse, zu denen kein Alert lief, erscheinen farblich hinterlegt mit
  der Systemnachricht (Farbe einstellbar) – oder gar nicht.
- **Zuordnung:** Bei Alerts mit Auslöser *WebSocket* ist das Ereignis eindeutig. Kommt ein Alert per C#-Skript oder
  Link, wird er mit dem Twitch-Ereignis **desselben Nutzers** zusammengeführt, das innerhalb von **5 Sekunden**
  ankommt (dazu die Ereignisart, falls das Skript sie mitschickt) – so steht nichts doppelt in der Liste.
- **Je Ereignisart ausblenden** (Follow, Sub, First Words …) geht weiterhin.
- **Blinken/Ton:** je Ereignisart wie bisher, dazu „bei Ereignissen ohne Alert“ und „nicht blinken bei diesen Alerts“.

## Alerts in der Ansicht

Pro Ansicht: **keine**, **nur ausgewählte** (nach Alert-Namen) oder **nach Zielen (außer …)** – dann erscheinen die
Alerts der angehakten [Ziele](overlays.md#alert-ziele-welches-overlay-zeigt-welche-alerts) (Standard vorbelegt, „alle“
schließt auch künftige Ziele ein), auch später angelegte Alerts; die Liste schließt einzelne aus. Die Alerts liegen wie im Overlay über der Ansicht (16:9, eingepasst, gleiche
Positionen). Der Ton ist standardmäßig **aus** (ein Tablet neben dem Mikrofon würde ihn sonst in den Stream übertragen).
Die Ansicht steuert die Warteschlange nie – sie meldet keinen Alert als „fertig“.

## Zugriff

| Zugriff | Wer darf die Ansicht öffnen | Knöpfe |
|---|---|---|
| **frei** | jeder aus den erlaubten Netzen (`ALLOWED_NETWORKS`) | ausgegraut |
| **geschützt** | mit dem **Admin-Passwort**, dem optionalen **eigenen Passwort der Ansicht** oder als **freigegebenes Gerät** | funktionieren |

- Die Anmeldung bleibt **30 Tage** gespeichert und öffnet **nur Webansichten**, nie die Verwaltung.
  Mit dem Admin-Passwort gilt sie für alle Ansichten, mit dem eigenen Passwort nur für diese.
- **Gerät freigeben** (ohne Passwort auf dem Tablet): Auf dem Gerät „Dieses Gerät freigeben lassen“ antippen –
  es zeigt einen Code. In der Verwaltung unter **Webansichten → Geräte** erscheint die Anfrage mit Code, Gerät und IP;
  dort **„Nur diese Ansicht“** oder **„Alle Ansichten“** wählen (optional mit Namen). Das Gerät bekommt einen eigenen,
  langen Schlüssel (Cookie) und bleibt freigegeben, bis du die Freigabe **widerrufst**.
  Eine MAC-Adresse kann ein Browser nicht liefern – der Schlüssel ersetzt sie.
- Die Einstellungen der Webansichten gibt es nur in der Verwaltung (Admin-Anmeldung).

> [!IMPORTANT]
> Wie alles am Alert-Server sind Webansichten nur fürs Heimnetz gedacht (siehe [SECURITY.md](../SECURITY.md)).
> Chatnachrichten sind – wie bei den Overlays – auch über die öffentlichen Overlay-Adressen lesbar; „geschützt“
> schützt die Ansicht selbst und vor allem die **Knöpfe**.

## Daten

`/data/config/views.json` (Ansichten, Geräte), `/data/config/feed.json` (Ereignisliste, Zähler). Beides bleibt bei
Updates erhalten; die Ansichten sind in den automatischen Sicherungen des KI-Zugriffs enthalten.
