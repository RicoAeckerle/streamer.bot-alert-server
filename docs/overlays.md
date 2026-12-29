# Overlays, Widgets und Leinwand

## Overlays (Zusammenstellungen)

Ein Overlay fasst mehrere Widgets zu **einer** OBS-Browserquelle zusammen – typischerweise eins pro Szene:

| Adresse | Beispiel |
|---|---|
| `/overlay` | Overlay „standard“ (Alerts + deine Grund-Widgets) |
| `/overlay/gameplay` | Chat klein unten links, Rahmen, Alerts |
| `/overlay/pause` | Countdown und Chat groß, **ohne** Alerts |

Verwaltung → **Overlays**: anlegen, Widgets hinzufügen, in der Vorschau anklicken, verschieben, skalieren, speichern.
Einstellungen erben die Widgets im Overlay vom Widget selbst – einzelne Felder lassen sich pro Overlay überschreiben.
Dasselbe Widget darf mehrfach vorkommen; welche Alerts ein Overlay zeigt, legen die [Alert-Ziele](#alert-ziele-welches-overlay-zeigt-welche-alerts) fest.
Ein einzelnes Widget gibt es weiterhin unter `/widget/<id>/view`.

Medien (Bild, Video, Ton) lassen sich mit **„+ Medium“** direkt in ein Overlay einfügen – endlos, mit Pause, X-mal,
mit Ein-/Ausblenden, Start „immer“ oder per Link `/medium/<name>/start|stop|toggle`.

## Alert-Ziele: welches Overlay zeigt welche Alerts?

Alle Overlays laufen in OBS gleichzeitig (auch in nicht sichtbaren Szenen). Damit ein Alert nicht in mehreren
Overlays zugleich spielt (doppelter Ton), gibt es **Ziele**:

1. **Ziele anlegen** im Tab *Alerts* unter der Alert-Liste, z. B. `Pause` oder `Just Chatting`. **Standard** gibt es
   immer. Umbenennen ändert nichts an den Zuordnungen; beim Löschen zeigt die Verwaltung, wo das Ziel verwendet wird.
2. **Im Alert** unter *Ziele* ein oder mehrere Ziele anhaken – oder **alle** (dann auch später angelegte Ziele).
   Neue Alerts haben **Standard**. Ohne Ziel erscheint der Alert nirgends (Hinweis im Editor).
3. **Im Overlay** unter *Zeigt Alerts für* die Ziele anhaken, deren Alerts es zeigen soll – oder **alle**. Ohne Ziel
   zeigt das Overlay keine Alerts. Webansichten haben dieselbe Auswahl.

Es gibt weiterhin **eine gemeinsame Warteschlange**: Alerts laufen nacheinander, auch wenn sie auf verschiedene Ziele
gehen. Ist für keines der Ziele eines Alerts gerade ein Overlay verbunden, wird er übersprungen (Verlauf: „kein Ziel
verbunden“). Das Ziel wird immer im Alert eingestellt – nicht per Link oder C#-Skript; für ein anderes Ziel legst du
einen zweiten Alert an. Widgets, die auf Alerts reagieren (z. B. der Rahmen), bekommen weiterhin **alle** Alerts.

## Positionieren
In jeder Vorschau (Overlay, Widget, Alert) lassen sich Elemente mit der Maus verschieben und an **Ecken und Seiten**
skalieren – die gegenüberliegende Seite bleibt stehen (Alt = von der Mitte aus, Strg = ohne Einrasten, Shift = Schloss
umkehren). Daneben stehen **X, Y, Breite und Höhe in Pixeln** (X/Y = linke obere Ecke wie in OBS) mit einem **Schloss**
für das Seitenverhältnis.

- **Dynamische Widgets** wie der Chat werden beim Ziehen **größer** (Breite/Höhe-Felder), nicht gezoomt
- **Medien** haben eine feste Größe in Pixeln, Schloss standardmäßig zu
- **Alert-Text:** ein Feld mit Breite und Höhe (an allen Ecken und Seiten ziehen) – die Schrift bricht an Wortgrenzen
  um und wird so groß wie möglich, höchstens die Schriftgröße aus *Aussehen* bzw. „max. Schriftgröße“ im Alert,
  senkrecht mittig; ohne gesetzte Höhe wie bisher (Höhe ergibt sich aus dem Text)
- Wird etwas **über 100 %** seiner Originalgröße gezogen, erscheint eine **Warnung** (Ignorieren oder Bestätigen)
- „**Position und Größe wie im Widget**“ übernimmt pro Instanz die Werte des Widgets (auch spätere Änderungen)

## Leinwand (Auflösung)
*Verwaltung → Einrichtung → Leinwand*: 1920 × 1080 (Standard), 1280 × 720, 2560 × 1440, 3840 × 2160, Hochformat oder
eigene Werte. Beim Ändern fragt die Verwaltung, ob Positionen und Größen **mit umgerechnet** werden sollen (empfohlen).
Mit „**Auflösung pro Overlay einstellbar**“ bekommt jedes Overlay (und jede Widget-Einzelansicht) auf Wunsch eine
eigene Auflösung. Elemente werden in Originalgröße und mittig eingefügt, nie automatisch vergrößert.
**Die OBS-Browserquelle muss so groß sein wie die Leinwand.**

## Widgets (eigene HTML/JS-Overlays)

Widgets laufen **parallel** zu den Alerts in derselben Browserquelle und blockieren sie nie:

```
oben    Alerts (Warteschlange)
        Dauerhaft   – z. B. Rahmen, Info-Leiste
unten   Hintergrund – z. B. Intro-Countdown, Abspann
```

- Installieren: *Verwaltung → Widgets → ZIP* (Ordner mit `index.html` und optional `widget.json`)
- Steuern ohne Passwort: `/widget/<id>/start`, `/widget/<id>/stop`, `/widget/<id>/toggle`
  (Startdaten als URL-Parameter, z. B. `/widget/countdown/start?minuten=10`)
- Einstellungen aus der `widget.json` erscheinen als Formular und wirken sofort
- Eigene Browserquelle nur für ein Widget: `/widget/<id>/view`

Dokumentation:
- [overlay-typen.md](overlay-typen.md) – Anforderungen an Video, Audio, Bild, Text und HTML
- [widgets.md](widgets.md) – Widgets bauen: Manifest, SDK, Ereignisse, Stream-Protokoll
- [ki-prompt-widget.md](ki-prompt-widget.md) – **fertiger Prompt**, um ein Widget mit einer KI zu bauen
- Beispiele: [examples/widgets/](../examples/widgets/)

> ⚠️ Widgets führen JavaScript aus. Installiere nur Widgets aus Quellen, denen du vertraust.

---
[← Zur Doku-Übersicht](README.md)
