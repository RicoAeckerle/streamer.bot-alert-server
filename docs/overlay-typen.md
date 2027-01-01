# Overlay-Typen und ihre Anforderungen

Der Alert-Server kennt zwei Arten von Einblendungen, die **gleichzeitig** in derselben OBS-Browserquelle laufen:

| Art | Wofür | Verhalten | Ebene |
|---|---|---|---|
| **Alert** | Follow, Sub, Raid, Cheer … | wird in die **Warteschlange** gestellt, nie überlappend | ganz oben |
| **Widget** (HTML/JS) | Intro-Timer, Abspann, Rahmen, Laufschriften, Zähler … | läuft **parallel**, wird gestartet/gestoppt, blockiert nichts | *Hintergrund* oder *Dauerhaft* |

```
oben    ┌─────────────────────────────┐
        │ Alerts (Warteschlange)      │  Video/Audio/Bild + Text
        ├─────────────────────────────┤
        │ Dauerhaft (Widgets)         │  z.B. Rahmen, Info-Leiste
        ├─────────────────────────────┤
        │ Hintergrund (Widgets)       │  z.B. Intro-Timer, Abspann
unten   └─────────────────────────────┘
```

Ein Alert besteht aus **einem Medium** (Video, Audio, Bild oder HTML, optional) und **einem Text** (optional).
Position und Größe von Medium und Text stellst du pro Alert in der Vorschau ein (ziehen, an der Ecke skalieren).
Was dauerhaft oder im Hintergrund läuft (Rahmen, Countdown, Abspann), ist ein **Widget**.

| Ich habe … | Als … | |
|---|---|---|
| ein Video/Bild/Sound pro Ereignis | Alert mit Medium | Text aus Streamer.bot darunter oder darüber |
| eine HTML-Animation pro Ereignis (z. B. Video + Name + Zähler) | Alert mit **HTML-Medium** | läuft in der Warteschlange |
| etwas, das gestartet wird und länger läuft | **Widget** | Hintergrund oder dauerhaft, blockiert nichts |

---

## Video

- **Mit Transparenz:** WebM mit **VP9 und Alpha-Kanal** (`yuva420p`). Ton: Opus oder Vorbis.
  ```bash
  ffmpeg -i input.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 -c:a libopus -b:a 128k output.webm
  ```
- **Ohne Transparenz:** MP4 mit **H.264** + **AAC**.
- **Nicht unterstützt** (OBS-Browser kann es nicht abspielen): **H.265/HEVC**, **ProRes**, MOV mit diesen Codecs.
  Die Verwaltung warnt mit ⚠️.
- Auflösung: am besten so groß wie die Leinwand bzw. OBS-Canvas (Standard 1920 × 1080). Größer als 100 % gezogen gibt es eine Warnung. Kleinere Videos werden zentriert;
  Größe und Position lassen sich unter *Aussehen* per CSS ändern.
- Die Anzeigedauer richtet sich nach der Videolänge. Max. 60 s (`MAX_ALERT_S`).
- Erlaubte Endungen: `.webm`, `.mp4`, `.m4v`, `.mov`, `.ogv`

## Audio

- **MP3**, **OGG/Opus**, **WAV**, **M4A/AAC**
- Ohne Video wird der Text genau so lange gezeigt, wie der Ton läuft.

## Bild

- **PNG** / **WebP** (mit Transparenz), **GIF** (animiert), **JPG**, **SVG**
- Anzeigedauer: im Alert einstellbar (Standard 6 s).

## Text

- Wird im Alert als Vorlage hinterlegt, Variablen aus Streamer.bot werden eingesetzt:

  | Schreibweise | Bedeutung |
  |---|---|
  | `{user}` | Wert der Variable `user` |
  | `{bits\|0}` | Wert oder `0`, falls die Variable fehlt oder leer ist |
  | `**Text**` | hervorgehoben (Farbe unter *Aussehen*) |
  | Enter | neue Zeile |

- Aussehen (Schrift, Farbe, Position, Animation) per CSS unter *Aussehen*. Eigene Schriften/Bilder können in
  `config/assets/` abgelegt und im CSS mit `/config-assets/datei.woff2` eingebunden werden.
- HTML im Text wird **nicht** ausgeführt (Schutz gegen Chat-Nachrichten mit Code).

## Ordner in den Medien

Im Tab *Medien* lassen sich Ordner und Unterordner anlegen, Dateien und Ordner per Ziehen verschieben (mehrere Dateien: anhaken,
dann „Verschieben“) und **ganze Ordner mit Unterordnern hochladen** – auf die Seite ziehen oder *Ordner auswählen*.

- Es sind echte Ordner unter `/data/media` (Windows: im Datenordner, `media`). Du kannst dort auch über die Freigabe oder den
  Explorer sortieren.
- Namen werden beim Hochladen und Anlegen bereinigt (`Große Raids` → `Grosse_Raids`). Nicht unterstützte Dateitypen werden
  übersprungen und aufgelistet, leere Ordner nicht angelegt. Löschen lassen sich nur leere Ordner.
- Beim Verschieben und Umbenennen passt der Server Alerts, Widgets, Overlays und Webansichten an.
- Feste Namen in HTML-Dateien oder in Streamer.bot-Aktionen (`alertVideo`) funktionieren weiter, solange es den Dateinamen nur
  **einmal** gibt. Bei mehreren gleichen Namen den Ordner mit angeben: `Raids/raid.webm`.
- **Ganzer Ordner im Alert:** Als Medium zählen Video, Bild und HTML (Töne nur, wenn sonst nichts im Ordner liegt), als Sound nur
  Ton-Dateien. Eine HTML-Datei und ihr Video gehören deshalb nicht in einen Ordner, der als Ganzes gewählt ist – sonst wird auch
  das Video allein gespielt.

## HTML-Alert

Eine HTML-Datei, die bei **jedem Ereignis einmal** abgespielt wird, z. B. ein Video mit live eingeblendetem Namen
und animiertem Zähler. Sie läuft in der normalen **Warteschlange** – überschneidet sich also nie mit anderen Alerts.

1. Datei unter **Medien** hochladen (`.html`). Gehört ein Video dazu, dieses ebenfalls hochladen und im HTML
   **relativ** einbinden (`video.src = "mein-video.webm"`) – nicht als riesiges Base64 in die HTML-Datei packen,
   das verzögert jeden Start (die Verwaltung warnt ab 3 MB).
2. Im Alert die HTML-Datei anhaken und bei **HTML-Parameter** festlegen, was übergeben wird:
   `name={user}&count={count}` → die Datei wird als `datei.html?name=Max&count=12` geladen.
3. Testen mit **▶** neben der Datei (nutzt die Testwerte) und Position/Größe in der Vorschau einstellen.

**Anforderungen an die Datei:**
- Transparenter Hintergrund, ausgelegt auf die Leinwand (Standard 1920 × 1080; die Datei füllt die ganze Fläche; verkleinern/verschieben
  geht in der Verwaltung).
- Startet **von selbst** beim Laden und liest ihre Werte aus der Adresse (`new URLSearchParams(location.search)`)
  oder über das SDK (`AlertServer.vars`, siehe [widgets.md](widgets.md#html-alerts-mit-dem-sdk)).
- **Ende:** Der Alert endet automatisch, wenn ein `<video>` im HTML zu Ende ist (nicht bei `loop`), oder wenn
  das HTML `AlertServer.done()` aufruft. Ohne Video und ohne SDK gilt die eingestellte **Dauer** des Alerts.
  Startet ein vorhandenes Video nicht (z. B. weil Parameter fehlen), wird der Alert nach ca. 8 s beendet.
- Weitere Dateien (Bilder, Schriften) ebenfalls in die Medien legen und relativ einbinden.

> ⚠️ Auch HTML-Alerts führen JavaScript aus – nur Dateien aus vertrauenswürdigen Quellen verwenden.

## HTML/JS (Widget)

Für alles mit eigener Logik: Countdown, Abspann mit allen Chattern, Ziel-Balken, Rahmen, Uhr …

**Mindestanforderungen:**

1. Ein Ordner (bzw. ZIP) mit einer **`index.html`** im Hauptordner.
2. **Transparenter Hintergrund** (`html, body { background: transparent; }`).
3. Ausgelegt auf die **volle Fläche** der Browserquelle (z. B. 1920 × 1080) und skalierbar (`100vw`/`100vh`, `%`).
4. **Alle Dateien liegen im ZIP** (CSS, JS, Bilder, Schriften) und werden **relativ** eingebunden (`style.css`, nicht `/style.css`).
   Externe CDNs funktionieren nur, wenn der Stream-PC Internet hat – besser vermeiden.
5. Optional, aber empfohlen: **`widget.json`** mit Name, Ebene und Einstellungsfeldern,
   und das SDK `<script src="/widget-sdk.js"></script>` für Startdaten, Ereignisse und Speicher.
6. Größe des ZIPs: max. 100 MB (`MAX_WIDGET_MB`).

> ⚠️ Widgets führen **beliebigen JavaScript-Code** aus. Installiere nur Widgets aus Quellen, denen du vertraust.

Alles Weitere: **[widgets.md](widgets.md)**. Ein fertiger Prompt, um ein Widget mit einer KI bauen zu lassen:
**[ki-prompt-widget.md](ki-prompt-widget.md)**.
