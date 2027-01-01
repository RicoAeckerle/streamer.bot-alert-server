# Funktionen im Detail

- **Verwaltung mit Passwort:** Alerts anlegen, Videos per Drag & Drop hochladen und verwalten
- **Position und Größe per Maus:** Medium und Text jedes Alerts (und jedes Widget) in der Vorschau verschieben und
  an Ecken und Seiten skalieren (die Gegenseite bleibt stehen), dazu X/Y/Breite/Höhe in Pixeln mit Schloss fürs
  Seitenverhältnis; Warnung, wenn etwas über 100 % seiner Originalgröße gezogen wird
- **Leinwand (Auflösung) einstellbar:** Standard 1920 × 1080, z. B. auch 2560 × 1440, 3840 × 2160 oder Hochformat;
  auf Wunsch pro Overlay eigene Auflösung (Einrichtung → Leinwand)
- **HTML-Alerts:** eigene HTML-Animationen (z. B. Video mit live eingeblendetem Namen und Zähler) einfach unter
  *Medien* hochladen und wie ein Video im Alert anhaken – sie laufen in der normalen Warteschlange
- **Text-Vorlagen mit Variablen** aus Streamer.bot: `Danke **{user}** für {bits} Bits!`
- Die Verwaltung zeigt, **welche Variablen Streamer.bot tatsächlich geschickt hat**. Per Klick kommen sie in die Vorlage oder in die Testfelder.
- Neue Alert-Namen erscheinen automatisch unter „Empfangen, aber nicht angelegt“ und lassen sich mit einem Klick anlegen
- **Testen:** als „Vorschau (nur hier)“ oder mit „Live an OBS senden“
- Mehrere Videos pro Alert, die zufällig ausgewählt werden; Alerts einzeln an- und ausschalten
- **Zusätzlicher Sound:** eine Ton-Datei läuft gleichzeitig zum Video (oder zu Bild/Text), mit eigener Lautstärke;
  der Originalton des Videos lässt sich stummschalten. Die Verwaltung zeigt beide Längen und fragt, womit der Alert
  endet – liegen sie höchstens 2 Sekunden auseinander, zählt das Längere
- **Warteschlange** (nie überlappend), Überspringen, Leeren, **Pause-Schalter**
- Verlauf der letzten 50 Alerts mit Variablen und „erneut abspielen“
- CSS-Editor im Browser; OBS übernimmt Änderungen sofort
- Warnung bei Formaten, die OBS nicht abspielt (H.265/HEVC, ProRes)
- **Widgets:** eigene HTML/JS-Overlays in zwei Ebenen (*Hintergrund* und *Dauerhaft*), die neben den Alerts laufen
  und sie nie blockieren. Start/Stopp per URL, Einstellungen als Formular (auch sortierbare Listen, Kästen,
  Felder nur bei Bedarf, Ereignis-Auswahl), ZIP-Upload, Vorschau
- **Chat-Overlay** aus Streamer.bot (WebSocket): Abzeichen, Twitch-/7TV-/BTTV-/FFZ-Emotes, GIFs (auch separat),
  Filter für Bots, `!`-Befehle und Nutzer; **Chat-Ereignisse** wie Zuschauer-Serie, Resub oder Ankündigung mit
  eigener deutscher Kopfzeile über der Nachricht des Zuschauers
- **Ereignisliste fürs Tablet:** Geld-Ereignisse (Subs, Gifts, Bits, Spenden) hervorgehoben und filterbar, eigener
  Text pro Alert
- **Alert-Ziele:** frei benannte Ziele bestimmen, welche Overlays (und Webansichten) welche Alerts zeigen – z. B. ein
  Alert nur in der Pause-Szene; „alle“ schließt künftige Ziele ein, eine gemeinsame Warteschlange
- **Overlays:** mehrere Widgets zu einer Browserquelle zusammenstellen (`/overlay/<name>`, z. B. eine pro Szene),
  jede Instanz mit eigenen Einstellungen und eigener Position, Alerts pro Overlay über Ziele
- **Webansichten (Monitoring):** frei zusammengestellte Seiten z. B. fürs Tablet am Tisch – Chat, Ereignisliste,
  Warteschlange, Twitch-Infos, Uhr, Overlays, Bilder und **Knöpfe** (Streamer.bot-Aktionen, Pause, Überspringen …),
  **Blinken und Ping bei Neuem**, Alerts wahlweise mit drauf; geschützt per Passwort oder freigegebenem Gerät
- **Streamer.bot zentral:** eine WebSocket-Verbindung für alles; Ereignisse einzeln auswählen, Ereignisspeicher und
  **Ereignisbibliothek** mit allen Variablen (Doku + bei dir gesehen), **Alerts direkt aus Streamer.bot-Ereignissen**
  mit Filtern (UND/ODER, „alles außer“), Warnungen bei Überschneidungen, Konsole (Status, Aktionen, Credits)
- **Freigaben:** nur freigegebene Absender (IP oder Schlüssel) dürfen Alerts auslösen
- **Positionieren mit Einrasten** an Rändern, Mitte und anderen Elementen (Alt = frei)
- **Ereignisse ohne Anzeige** (z. B. erste Chatnachricht) und ein **Stream-Protokoll** aller Alerts und Ereignisse,
  z. B. für einen Abspann mit allen Chattern
- **KI-Zugriff (MCP):** Claude Code, Claude Desktop & Co. im Heimnetz können Alerts, Medien, Widgets und das
  Aussehen lesen und – je nach freigeschalteter Stufe – anlegen, ändern und löschen; mit Zugangsschlüssel,
  automatischen Sicherungen und Protokoll
- **Mitgelieferte Widgets:** Intro, Credits, Rahmen-Studio, Countdown, Rahmen und Ereignis-Monitor – bleiben mit jedem Update
  aktuell, eigene Änderungen bleiben erhalten
- **„Neu in dieser Version“:** nach einem Update kurz in der Verwaltung, sonst per Klick auf die Versionsnummer
- **Medien-Ordner:** Ordner und Unterordner anlegen, hochladen, per Ziehen sortieren; ein Alert kann einen ganzen Ordner als
  Zufallsauswahl nutzen
- **Medien direkt in Overlays:** Bild, Video (z. B. animierter Rahmen) oder Ton ohne Widget – endlos, mit Pause,
  X-mal, Ein-/Ausblenden, Start „immer“ oder per Link (`/medium/<name>/start`)
- **Neue Ereignisse erkennen:** unbenutzte Streamer.bot-Ereignisse und unbekannte Alert-Namen erscheinen als
  „neu“ (auch kurz auf den Webansichten) – mit einem Klick als Alert anlegen (Vorlage wählbar) oder bestätigen
- **Verlauf und Archiv:** Verlaufslisten wahlweise unbegrenzt, nach jedem Stream automatisch als ZIP (JSON + CSV)
  archiviert und geleert; Archive lassen sich zum Ansehen wieder laden
- **Sicherung:** alle Einstellungen und Inhalte als ZIP herunterladen und wieder zurückspielen (ersetzen oder
  ergänzen, mit „Rückgängig“), dazu **automatische Sicherungen** nach Zeitplan in `/data/sicherungen`
- **Netzwerkfilter:** standardmäßig nur Zugriff aus privaten Netzen
- Alle Benutzerdaten liegen in **einem** persistenten Ordner (`/data`) und **bleiben bei Updates erhalten**
- Keine npm-Abhängigkeiten, schlankes Image auf Basis von `node:22-alpine`

---
[← Zur Doku-Übersicht](README.md)
