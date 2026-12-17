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

Ein Alert besteht aus **einem Medium** (Video, Audio oder Bild, optional) und **einem Text** (optional).
Alles, was darüber hinausgeht (eigene Animationen, Listen, Logik), ist ein **Widget**.

---

## Video

- **Mit Transparenz:** WebM mit **VP9 und Alpha-Kanal** (`yuva420p`). Ton: Opus oder Vorbis.
  ```bash
  ffmpeg -i input.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 -c:a libopus -b:a 128k output.webm
  ```
- **Ohne Transparenz:** MP4 mit **H.264** + **AAC**.
- **Nicht unterstützt** (OBS-Browser kann es nicht abspielen): **H.265/HEVC**, **ProRes**, MOV mit diesen Codecs.
  Die Verwaltung warnt mit ⚠️.
- Auflösung: am besten so groß wie die OBS-Canvas (z. B. 1920 × 1080). Kleinere Videos werden zentriert;
  Größe und Position lassen sich unter *Aussehen* per CSS ändern.
- Die Anzeigedauer richtet sich nach der Videolänge. Max. 60 s (`MAX_ALERT_MS`).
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
