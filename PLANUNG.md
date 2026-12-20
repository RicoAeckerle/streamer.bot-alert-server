# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.5.0

## Geplant (noch nicht umgesetzt)

### 1. Menüleiste zusammenfassen (Variante B)

- Leiste bleibt **einzeilig**: Reiter für die **Inhalte** direkt sichtbar – Alerts, Medien, Overlays, Widgets
- Rechts daneben zwei Aufklapp-Knöpfe:
  - **„📊 Monitoring ▾“**: Warteschlange & Verlauf, Webansichten (Punkt 3)
  - **„⚙ Verwaltung ▾“**: Chat, Aussehen, KI-Zugriff, Einrichtung
- Ist ein Punkt aus einem Menü geöffnet, zeigt der Knopf dessen Namen (z. B. „⚙ Chat“) und ist hervorgehoben
- Menü schließt bei Klick daneben und mit Esc; Speicherleiste fragt wie bisher bei ungespeicherten Änderungen
- Klick auf die Statusanzeige oben („frei · 0 wartend“) öffnet Warteschlange & Verlauf
- Bestehende Links (`/admin#chat`, `#queue` …) funktionieren weiter
- Oben rechts bleiben Pausieren, Überspringen, Abmelden

### 2. Einrasten beim Positionieren (überall)

- Gemeinsamer Positionier-Editor: Webansichten, Overlays, Alerts, Widgets
- Rastet ein an: Rändern und Mitte der Leinwand, Kanten und Mitten anderer Objekte; Hilfslinien beim Einrasten
- Gedrückte **Alt**-Taste = ohne Einrasten

### 3. Webansichten (Monitoring → Webansichten) – z. B. fürs Tablet am Tisch

**Ziel:** Tablet (Android 14, Chrome) zeigt Chat, Ereignisse, Infos und Knöpfe – zuverlässig und live.

**Seite in der Verwaltung**
- Ganz oben Schalter **„Webansichten aktiv“**. Aus = alle Links liefern nichts, keine Verbindungen, kein Mitzählen,
  Rest der Seite ausgegraut (Ressourcen schonen)
- Beliebig viele Ansichten, **Name Pflicht**; Link daraus: „Tisch Tablet“ → `/ansicht/tisch-tablet`
- Aufbau der Seite: **Einstellungen oben**, darunter **Vorschau in Originalgröße**; Elemente per Maus verschieben,
  an der Ecke skalieren, mit Einrasten (Punkt 2); Speicherleiste wie überall

**Einstellungen pro Ansicht**
- Breite fest (px); Höhe fest (px) oder dynamisch (wächst bis zum untersten Element, dann scrollbar)
- Hintergrundfarbe
- Zugriff: **frei** oder **geschützt** (siehe Zugriff)
- Alerts: **keine** / **nur ausgewählte** / **alle (außer …)** – bei „alle“ kommen später angelegte automatisch dazu,
  die Liste wird zur Ausschlussliste. Alerts liegen als 16:9-Ebene über der Ansicht (eingepasst, gleiche Positionen
  wie im Overlay), Ton der Alerts **standardmäßig stumm** (Schalter). Die Ansicht steuert die Warteschlange nie
  (meldet kein „fertig“)

**Darstellung auf dem Gerät**
- Ansicht wird **immer ganz ins Fenster eingepasst** (Breite und Höhe, verkleinern und vergrößern), keine
  Scrollbalken, Felder verschieben sich nicht; bei dynamischer Höhe nur auf die Breite eingepasst (dann scrollbar)
- Jedes Element hat **feste Größe**; Inhalt wird in den Rahmen eingepasst (z. B. Overlay 1920×1080 → 480×270)
- Ton (Pings, Alerts) braucht in Chrome eine erste Berührung: beim Öffnen einmal „Antippen für Ton“

**Elemente**
- **Chat** (eigenes Tablet-Element, nicht das OBS-Widget): langer scrollbarer Verlauf, optional Uhrzeit,
  Chat-Ereignisse (0.4.5) mit drin, Schriftgröße, gelöschte Nachrichten durchgestrichen statt entfernt,
  Abzeichen/Emotes wie im Chat
- **Ereignisliste**: Follow, Sub/Resub, Gift-Subs/Gift-Bomb, Raid, Bits, First Words, Hype-Train, ausgelöste Alerts
  (**keine Kanalpunkte**) – pro Element per Haken wählbar; feste deutsche Texte (z. B. „💜 Anna folgt jetzt“,
  „🚀 Raid von Max mit 23 Zuschauern“) mit Uhrzeit. Dafür abonniert der Server die nötigen Streamer.bot-Ereignisse
- **Warteschlange**: als Zahl oder als Liste (läuft gerade / als Nächstes)
- **Twitch-Infos**: Zuschauer live, Stream läuft seit, neue Follower / Subs / Bits **in diesem Stream** (vom Server
  gezählt, Neustart bei Stream-Start). Keine Gesamtzahlen, keine Bitrate (keine OBS-Verbindung)
- **Uhr**
- **Overlay** (beliebiges, eingepasst) und **Widget** (Einzelansicht)
- **Statisch**: Hintergrund (Farbe/Bild), Bild aus Medien, Text
- **Knopf**: Beschriftung, Farbe, optional Bild, Sicherheitsabfrage ja/nein, kurze Rückmeldung (grün/rot).
  Aktion: **Streamer.bot-Aktion** (Liste per WebSocket von Streamer.bot geholt, ausgeführt über die bestehende
  Verbindung) oder **Alert-Server-Funktion** (Alerts pausieren/fortsetzen, überspringen, letzten Alert wiederholen,
  Widget starten/stoppen, Chat leeren)

**Blinken bei Neuem** (Chat, Ereignisliste, Warteschlange)
- Was blinkt (einstellbar): Rahmen des Elements / Hintergrund des Elements / **ganze Ansicht**
- Farben (mehrere im Wechsel), Intervall, feste Dauer
- Ausnahmen einstellbar: Bots (Liste), eigene Nachrichten (Broadcaster), `!`-Befehle, bestimmte Nutzer,
  bei der Ereignisliste je Ereignisart
- Optional **Ton**: 4 eingebaute Pings (im Browser erzeugt) oder Datei aus Medien, mit Lautstärke

**Zugriff**
- **frei**: jeder aus den erlaubten Netzen (`ALLOWED_NETWORKS`)
- **geschützt**: akzeptiert wird **jedes** von: Admin-Passwort · optionales **eigenes Passwort der Ansicht** ·
  **freigegebenes Gerät**. Anmeldung bleibt **30 Tage**, öffnet **nur Ansichten**, nie die Verwaltung
- **Gerät freigeben** (statt MAC, die ein Browser nicht liefert): Tablet zeigt „Gerät nicht freigegeben – Code 4711
  – Freigabe anfragen“ → Anfrage erscheint in der Verwaltung (Code, Gerät/Browser, IP) → beim Freigeben wählen:
  **nur diese Ansicht** oder **alle Ansichten** → Gerät bekommt einen eigenen langen Schlüssel (dauerhaft gespeichert).
  Liste freigegebener Geräte mit Name, zuletzt gesehen, Widerrufen
- **Knöpfe** funktionieren nur in **geschützten** Ansichten (in freien ausgegraut)
- Einstellungen der Webansichten nur hinter der Admin-Anmeldung

**Sonstiges**
- Daten in `/data/config/views.json` (bleibt bei Updates), in Sicherungen enthalten
- Doku (README, docs) und KI-Zugriff (lesen/anlegen/bearbeiten der Ansichten) ergänzen

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5) mit echten Twitch-Daten: Rohdaten unter Chat → Letzte Rohdaten
