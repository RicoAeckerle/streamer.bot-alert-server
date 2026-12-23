# Streamer.bot Alert-Server

Selbst gehosteter Alert-Dienst für **Streamer.bot** und **OBS**, als Docker-Container, z. B. auf Unraid.
Streamer.bot schickt den Alert-Namen und die Variablen. Video, Text, Lautstärke und Aussehen verwaltest du im
Browser. In OBS brauchst du **genau eine Browserquelle** für alle Alerts – und für eigene HTML/JS-Overlays
(Intro-Timer, Abspann, Rahmen …), die als **Widgets** parallel dazu laufen.

> [!CAUTION]
> **Nur für das lokale Netzwerk!** Stelle diesen Container **niemals öffentlich im Internet bereit**:
> keine Portfreigabe im Router und keine Veröffentlichung über Reverse-Proxy oder Tunnel.
> Die Adressen für Streamer.bot und OBS sind absichtlich **ohne Passwort** erreichbar, und die Verbindung ist
> **unverschlüsselt (HTTP)**. **Du bist selbst dafür verantwortlich, den Container vor unbefugtem Zugriff zu
> schützen.** Details stehen in [SECURITY.md](SECURITY.md).

> [!NOTE]
> Status: **Entwicklungsphase (0.x)**. Dies ist ein unabhängiges Projekt und nicht mit Streamer.bot oder OBS verbunden.

```
Gaming-PC                          Unraid (Docker)                       Stream-PC
Streamer.bot ── Alert + Variablen ──► Alert-Server :8787 ◄── SSE ── OBS-Browserquelle /overlay
                                      │
                         Verwaltung im Browser (Passwort)
```

## Funktionen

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
- **Overlays:** mehrere Widgets zu einer Browserquelle zusammenstellen (`/overlay/<name>`, z. B. eine pro Szene),
  jede Instanz mit eigenen Einstellungen und eigener Position, Alerts pro Overlay an/aus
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

## Image und Tags

Das Image ist öffentlich: `ghcr.io/ricoaeckerle/streamer.bot-alert-server` – es ist **keine Anmeldung** nötig.

| Tag | Inhalt | Für wen |
|---|---|---|
| `latest` | ausdrücklich freigegebene Version | alle (**Standard** überall: Unraid-Template, Compose, Windows-Installer, Update-Prüfung) |
| `beta` | zuletzt als nutzbar bestätigte Version | wer neue Funktionen früher möchte |
| `dev` | immer der neueste Build, ungetestet | Entwicklung und Tests |
| `0.1.0` … | eine feste Version | wer nichts automatisch aktualisieren will |

> [!NOTE]
> Solange es noch keine freigegebene Version gibt, existiert `latest` noch nicht. Dann im Template oder in der
> Compose-Datei `:beta` (bzw. `:dev`) eintragen. Der Windows-Installer und die Update-Prüfung nehmen in diesem Fall
> von selbst `beta` und wechseln nach der ersten Freigabe automatisch auf `latest`.

## Installation auf Unraid

### 1. Template einrichten (einmalig)
Unraid → oben rechts **Terminal** öffnen und einfügen:
```bash
wget -O /boot/config/plugins/dockerMan/templates-user/my-streamerbot-alert-server.xml https://raw.githubusercontent.com/RicoAeckerle/streamer.bot-alert-server/main/unraid/streamerbot-alert-server.xml
```
Alternativ die Datei [`unraid/streamerbot-alert-server.xml`](unraid/streamerbot-alert-server.xml) herunterladen und
über die Freigabe `flash` nach `config/plugins/dockerMan/templates-user/` kopieren.

### 2. Container anlegen
*Docker* → **Add Container** → oben bei *Template* **`streamerbot-alert-server`** auswählen:

| Feld | Wert | |
|---|---|---|
| Repository | `ghcr.io/ricoaeckerle/streamer.bot-alert-server:latest` | Tag nach Wunsch, siehe [Image und Tags](#image-und-tags) |
| WebUI-Port | `8787` | frei wählbar |
| **Daten (persistent)** | `/mnt/user/appdata/streamerbot-alert-server` | **alle** Benutzerdaten, diesen Ordner sichern |
| **Admin-Passwort** | *dein Passwort* | Pflicht |
| PUID / PGID | `99` / `100` | Unraid-Standard (nobody:users) |
| Zeitzone | `Europe/Berlin` | |
| *Erweitert:* Max. Upload (MB) | `500` | |
| *Erweitert:* Erlaubte Netze | leer | leer = nur private Netze |

**Apply**, dann im Docker-Tab auf das Icon → **WebUI** klicken (oder `http://UNRAID-IP:8787` öffnen) und anmelden.
Beim ersten Start werden ein **Beispiel-Alert** mit Beispielvideo und drei **Beispiel-Widgets** angelegt.
Du kannst sie löschen, sie kommen nicht wieder.

### Updates
*Docker* → **Check for Updates** → **Update**. Dein Ordner `/data` bleibt dabei **vollständig erhalten**.
Gespeicherte Daten aus älteren Versionen werden beim Start automatisch in das neue Format übernommen.

### Datensicherung
**Am einfachsten:** *Verwaltung → Einrichtung → Sicherung*.
- **Herunterladen:** eine ZIP-Datei mit allem, was du auswählst – Einstellungen (Alerts, Overlays, Widgets-Konfiguration,
  Chat/Streamer.bot, Aussehen, Webansichten, Freigaben, Ereignisbibliothek, Einrichtung), Medien, eigene Widgets und
  optional der Ereignisspeicher. Mit „Ohne Zugangsdaten“ fehlen Streamer.bot-Passwort, KI-Schlüssel, Absender-Schlüssel,
  Webansicht-Passwörter und freigegebene Geräte (beim Zurückspielen bleiben dann die aktuellen erhalten).
  **Mit Zugangsdaten gehört die Datei an einen sicheren Ort.** Das Admin-Passwort ist nie enthalten (Docker-Variable).
- **Zurückspielen:** ZIP hochladen → der Server zeigt Version, Datum und Inhalt → Teile wählen → **Ersetzen**
  (danach genau wie in der Sicherung) oder **Ergänzen** (Fehlendes kommt dazu, Gleichnamiges wird überschrieben, der
  Rest bleibt). Vorher wird der komplette aktuelle Stand gesichert, **„Rückgängig machen“** holt ihn zurück. Danach
  startet der Server kurz neu; OBS-Overlays verbinden sich von selbst wieder. Sicherungen älterer Versionen werden
  automatisch übernommen, Sicherungen einer **neueren** Version abgelehnt (erst den Server aktualisieren).
- **Automatisch:** standardmäßig täglich um 04:00 (Einstellungen + Widgets, ohne Medien), die letzten 7 bleiben
  liegen – einstellbar (täglich/wöchentlich, Uhrzeit, Anzahl, mit Medien). Ablage: `/data/sicherungen`.

Alles liegt in **einem** Ordner, z. B. `/mnt/user/appdata/streamerbot-alert-server` – das Plugin **Appdata Backup**
sichert ihn (inkl. `sicherungen/`) automatisch mit:
```
media/                 Videos, Sounds, Bilder
config/alerts.json     deine Alerts
config/custom.css      dein Aussehen
config/state.json      Pause-Status und Verlauf
config/.secret         Schlüssel für die Anmeldung (wird automatisch erzeugt)
config/assets/         eigene Schriften/Bilder für das CSS (optional)
config/widgets.json    Widgets: Einstellungen, Ebene, läuft/gestoppt
config/widget-data/    Speicher der Widgets
config/session.json    Stream-Protokoll
config/mcp.json        KI-Zugriff: Stufe und Zugangsschlüssel
config/chat.json       Chat: Verbindung zu Streamer.bot
config/sicherung.json  Zeitplan der automatischen Sicherung
config/unknown.json    neue und bestätigte Ereignisse
config/verlauf.json    Obergrenzen der Verlaufslisten, Archiv-Status
config/sbevents.jsonl  Ereignisspeicher (Streamer.bot), config/session.jsonl Stream-Protokoll
verlauf/               Archive der Verlaufslisten nach jedem Stream (ZIP)
config/update.json     Update-Einstellungen (Kanal, Modus bzw. Hinweis)
config/canvas.json     Leinwand (Auflösung), ob pro Overlay einstellbar
config/admin.json      Admin-Passwort als Hash (nur Windows-Installation; ADMIN_PASSWORD hat Vorrang)
config/backups/        Sicherungen vor KI-Änderungen (die letzten 20)
sicherungen/           automatische und eigene Sicherungen (ZIP)
widgets/               installierte Widgets (je ein Ordner)
```

## Installation unter Windows (ohne Docker)

Für einen Windows-PC ohne Server – z. B. direkt auf dem Stream-PC:

1. **[`AlertServer-Installieren.cmd`](windows/AlertServer-Installieren.cmd)** herunterladen (hängt auch an jedem
   Release) und doppelklicken. Windows fragt nach Administratorrechten; beim ersten Mal kommt die SmartScreen-Warnung
   „Unbekannter Herausgeber“ → *Weitere Informationen → Trotzdem ausführen* (das Skript ist nicht signiert).
2. Der Installer lädt das aktuelle Installationsskript von GitHub und fragt **Kanal** (`latest` = Standard, `beta` oder `dev`; ohne latest-Freigabe wird vorerst `beta` installiert),
   **Port** (8787), **Datenordner** (`C:\AlertServer\daten`) und das **Admin-Passwort** (leer = eines erzeugen).
3. Er installiert ein **portables Node.js 22** (kein Docker, kein WSL), die Version des Kanals, eine **Windows-Aufgabe**
   (startet beim Systemstart, schon vor der Anmeldung, Neustart bei Absturz), eine **Firewall-Regel** für die
   gewählten Netzwerkprofile (Vorgabe: nur **„Privat“**; „Domäne“ und „Öffentlich“ fragt er einzeln, Vorgabe Nein) und
   Verknüpfungen: Desktop „Alert-Server Verwaltung“, Startmenü „Alert-Server“ mit
   Aktualisieren, Starten, Stoppen, Neu starten, Status, Passwort ändern/zurücksetzen, Protokolle, Deinstallieren.
4. Erneut ausführen = reparieren/aktualisieren – Daten und Einstellungen bleiben.

**Updates:** Verwaltung → Einrichtung → *Updates*: Kanal und Modus „aus“, „anzeigen und fragen“ (Standard) oder
„automatisch, wenn kein Stream läuft“ (Stream nicht online, Warteschlange leer, 30 Minuten kein Alert – ist die
Verwaltung offen, wird vorher gefragt; „Später“ erinnert nach 24 Stunden). Die neue Version wird neben die alte
entpackt; startet sie nicht, geht es automatisch zurück. Von Hand: Startmenü → *Aktualisieren*.

**Admin-Passwort** (liegt als Hash in `daten\config\admin.json`): Startmenü → *Passwort ändern* bzw.
`C:\AlertServer\AlertServer.cmd passwort`. *Passwort zurücksetzen* löscht es – danach lässt sich ein neues **nur am PC
selbst** vergeben (`http://localhost:8787/admin`), andere Geräte sehen einen Hinweis.

Befehle: `C:\AlertServer\AlertServer.cmd start | stop | neustart | status | update | kanal latest|beta|dev | passwort |
passwort-zuruecksetzen | log | deinstallieren` (Deinstallieren behält die Daten, wenn du nicht anders wählst).

## Installation mit Docker (andere Systeme)

Getestet ist der Container auf **Unraid**. Er läuft aber auf jedem Linux-Docker-Host (amd64), z. B. Synology,
TrueNAS, ein Mini-PC oder Docker Desktop.

**docker compose:** [`docker-compose.yml`](docker-compose.yml) herunterladen, Passwort, Tag und Pfad anpassen, dann:
```bash
docker compose up -d
```

**docker run:**
```bash
docker run -d --name streamerbot-alert-server --restart unless-stopped -p 8787:8787 -e ADMIN_PASSWORD=bitte-aendern -e PUID=1000 -e PGID=1000 -e TZ=Europe/Berlin -v /pfad/zu/alert-daten:/data ghcr.io/ricoaeckerle/streamer.bot-alert-server:latest
```

- `PUID`/`PGID`: Benutzer, dem die Dateien im Datenordner gehören sollen (`id` zeigt sie an; Unraid: 99/100).
- Der Datenordner (`/data`) enthält **alles**, was du sichern musst.
- **Update:** `docker compose pull && docker compose up -d` bzw. Container mit dem neuen Image neu anlegen.
  Der Datenordner bleibt erhalten.
- Port **nicht** ins Internet freigeben, siehe [SECURITY.md](SECURITY.md).

---

## OBS einrichten (Stream-PC)

1. Neue Szene **„Alerts“** anlegen, darin eine **Browser**-Quelle:
   - URL: `http://UNRAID-IP:8787/overlay`
   - Breite/Höhe = die **Leinwand** aus *Einrichtung → Leinwand* (Standard 1920 × 1080, sollte zur OBS-Canvas passen)
   - ✅ **Audio über OBS steuern**
   - ❌ Quelle deaktivieren, wenn nicht sichtbar · ❌ Browser aktualisieren, wenn Szene aktiv wird
2. Die **Szene** „Alerts“ in allen anderen Szenen als Quelle einfügen, ganz oben.
   ⚠️ Die Browserquelle selbst nicht duplizieren, sonst ist der Ton doppelt.
3. Selbst mithören: *Erweiterte Audioeigenschaften* → Browserquelle → „Monitor und Ausgabe“.

Oben in der Verwaltung zeigt die Anzeige **„OBS verbunden“**, ob alles läuft.

## Streamer.bot einrichten (Gaming-PC)

### Empfohlen: über den WebSocket (ohne Skript)
1. Streamer.bot: *Servers/Clients → WebSocket Server* → Address `0.0.0.0`, Port `8080`, *Auto Start*, *Start Server*.
2. Verwaltung → **Streamer.bot**: verbinden, **„✓ Typische Alert-Ereignisse anhaken“**.
3. Ereignisse kommen an (z. B. per *Test* in Streamer.bot) und erscheinen im Alerts-Tab unter **„Neu von Streamer.bot“**:
   **„Alert anlegen“** übernimmt Ereignis, Variablen und (wahlweise) einen anderen Alert als **Vorlage**;
   **„✓“** bestätigt (kommt nicht wieder, später unter Streamer.bot → Bestätigte Ereignisse).
   Bedingungen wie `bits ≥ 500` stellst du direkt im Alert ein – der Wert wird beim Wählen der Variable vorbelegt.
   Auf den Webansichten erscheint ein neues Ereignis 5 Sekunden groß, danach als kleines ℹ️-Symbol, bis es erledigt ist.
   Details: [docs/streamerbot.md](docs/streamerbot.md)

### Alternative: C#-Skript (Aktion „Alert senden“)
Für Auslöser ohne WebSocket-Ereignis (z. B. zeitgesteuerte Aktionen) oder wenn du in Streamer.bot selbst filterst.
Kommt dasselbe Ereignis über C# **und** WebSocket, erscheint eine Warnung mit beiden Möglichkeiten zum Abschalten.
1. *Actions* → **Add** → Name `Alert senden`
2. Sub-Action **Core → C# → Execute C# Code**
3. Code einfügen: In der Verwaltung unter **Einrichtung → „SendAlert.cs herunterladen“**. Dort ist die
   Server-Adresse schon eingetragen. Alternativ [`app/defaults/SendAlert.cs`](app/defaults/SendAlert.cs) nehmen und `AlertUrl` anpassen.
4. **Referenz hinzufügen:** unten im C#-Fenster Reiter **References** → Rechtsklick in die Liste →
   **Add reference from file…** → `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.dll`
5. **Compile** → **Save and Compile**

Der Code schickt den Alert-Namen und **alle Variablen des Triggers** mit.

> Fehler `CS0234: The type or namespace name 'Net' does not exist in the namespace 'System'` (und Folgefehler zu
> `WebRequest`, `HttpWebRequest`, `WebException`) bedeutet: Schritt 4 fehlt. Dasselbe gilt für `SendEvent.cs`.

### Alerts verknüpfen
- **Variante A – am einfachsten:** Die Trigger (Follow, Cheer, Raid, Sub …) direkt an die Aktion „Alert senden“ hängen.
  Der Alert-Name ist dann der Trigger-Name (*Follow* → `follow`).
- **Variante B – eigene Namen:** Für jedes Ereignis eine eigene Aktion mit Trigger, darin:
  *Set Argument* `alertName` = z. B. `cheer_gross`, danach *Run Action* „Alert senden“ (✅ *Run Immediately*).
  So kannst du per *If/Else* z. B. nach Bits oder Sub-Tier unterscheiden.

### Neuen Alert anlegen – der schnellste Weg
1. In Streamer.bot den Trigger per Rechtsklick → **Test** auslösen.
2. In der Verwaltung links unter **„Empfangen, aber nicht angelegt“** auf **Anlegen** klicken.
3. In der Liste der empfangenen Variablen fügt ein Klick auf `{user}` die Variable in die Text-Vorlage ein.
4. Medien anhaken, **Vorschau** ansehen, **Speichern**.

### Text-Vorlagen
| Schreibweise | Bedeutung |
|---|---|
| `{user}` | Wert der Variable `user` |
| `{bits\|0}` | Wert oder `0`, falls die Variable fehlt oder leer ist |
| `**Text**` | hervorgehoben (Farbe unter *Aussehen*) |
| Enter | neue Zeile |

Sternchen in Variablen (z. B. aus Chat-Nachrichten) werden nicht als Formatierung ausgewertet.

### Ohne C# / Direktmodus
- `http://UNRAID-IP:8787/alert?alert=follow&user=%userName%` (Fetch URL). Alle weiteren Parameter werden zu Variablen.
  Fertig zum Kopieren steht der Link jedes Alerts im Alert-Editor unter **„Link für Streamer.bot“** – mit allen
  Platzhaltern der Text-Vorlage (`{bits}` → `&bits=%bits%`, `{user}` → `&user=%userName%`). Die Adresse darin stellst du
  unter **Verwaltung → Einrichtung → Adresse dieses Servers** ein (bei der ersten Anmeldung aus dem Browser übernommen).
- Ist kein Alert angelegt, gehen auch `video` + `text` direkt: `/alert?video=datei.webm&text=Hallo`
  (optional `duration` in Sekunden, `volume`, `style`)

### HTML-Alerts (eigene Animationen)
Eine HTML-Datei, die z. B. ein Video abspielt und Name und Zählerstand darüber zeichnet:
1. HTML-Datei (und ggf. das zugehörige Video) unter **Medien** hochladen.
2. Im Alert die **HTML-Datei** anhaken. Darunter erscheint **HTML-Parameter**, z. B. `name={user}&count={count}` –
   die Werte aus Streamer.bot werden so an die Datei übergeben (wie `Datei.html?name=…&count=…`).
3. Mit **▶** neben der Datei oder **Vorschau** testen, Position und Größe in der Vorschau einstellen.

Der Alert endet, wenn das Video im HTML zu Ende ist (wird automatisch erkannt) oder das HTML `AlertServer.done()`
aufruft. Ohne Video gilt die eingestellte Dauer. Details: [docs/overlay-typen.md](docs/overlay-typen.md#html-alert).

### Stream Deck / Hotkeys (ohne Passwort)
`http://UNRAID-IP:8787/skip` (aktuellen Alert überspringen) · `http://UNRAID-IP:8787/clear` (Warteschlange leeren)

### Ereignisse ohne Anzeige (z. B. alle Chatter)
Für Dinge, die nur gezählt bzw. gesammelt werden sollen, gibt es eine zweite Aktion **„Event senden“**
(*Einrichtung → SendEvent.cs herunterladen*). Typischer Trigger: *Twitch → Chat → First Words*.
Die Ereignisse landen im **Stream-Protokoll** und bei allen Widgets.
Zurücksetzen beim Streamstart: `http://UNRAID-IP:8787/session/reset` (z. B. Trigger *Stream Online* → *Fetch URL*).

---

## Overlays (Zusammenstellungen)

Ein Overlay fasst mehrere Widgets zu **einer** OBS-Browserquelle zusammen – typischerweise eins pro Szene:

| Adresse | Beispiel |
|---|---|
| `/overlay` | Overlay „standard“ (Alerts + deine Grund-Widgets) |
| `/overlay/gameplay` | Chat klein unten links, Rahmen, Alerts |
| `/overlay/pause` | Countdown und Chat groß, **ohne** Alerts |

Verwaltung → **Overlays**: anlegen, Widgets hinzufügen, in der Vorschau anklicken, verschieben, skalieren, speichern.
Einstellungen erben die Widgets im Overlay vom Widget selbst – einzelne Felder lassen sich pro Overlay überschreiben.
Dasselbe Widget darf mehrfach vorkommen; Alerts lassen sich pro Overlay abschalten.
Ein einzelnes Widget gibt es weiterhin unter `/widget/<id>/view`.

---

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
- [docs/overlay-typen.md](docs/overlay-typen.md) – Anforderungen an Video, Audio, Bild, Text und HTML
- [docs/widgets.md](docs/widgets.md) – Widgets bauen: Manifest, SDK, Ereignisse, Stream-Protokoll
- [docs/ki-prompt-widget.md](docs/ki-prompt-widget.md) – **fertiger Prompt**, um ein Widget mit einer KI zu bauen
- Beispiele: [examples/widgets/](examples/widgets/)

> ⚠️ Widgets führen JavaScript aus. Installiere nur Widgets aus Quellen, denen du vertraust.

---

## Chat-Overlay

Der Server holt den Twitch-Chat über den WebSocket-Server von Streamer.bot und zeigt ihn mit dem eingebauten
Widget **„Chat“** an – eine Verbindung für alle Szenen, der Verlauf kommt beim Einblenden sofort mit.

1. Streamer.bot: *Servers/Clients → WebSocket Server* → Address `0.0.0.0`, Port `8080`, *Auto Start*, *Start Server*
2. Verwaltung → **Chat**: Adresse des Gaming-PCs eintragen, „Chat aus Streamer.bot holen“, speichern
3. Verwaltung → **Overlays**: Chat in ein Overlay einfügen, Größe, Position und Aussehen einstellen
4. OBS: Browserquelle mit der Overlay-Adresse, z. B. `http://UNRAID-IP:8787/overlay/gameplay` – pro Szene ein eigenes Overlay

GIFs (z. B. von T2/T3-Subs) wahlweise im Chat oder frei positioniert über das Widget **„Chat-GIFs“**.
Details: [docs/chat.md](docs/chat.md).

---

## Streamer.bot (WebSocket) und Freigaben

Unter **⚙ Verwaltung → Streamer.bot** verbindest du den Server einmal mit dem WebSocket-Server von Streamer.bot,
wählst Ereignisse aus und siehst Speicher, Bibliothek und Konsole. Alerts können dann statt per Link direkt auf ein
Ereignis hören, z. B. `Twitch.Cheer` mit Filter `bits ≥ 500`. Details: [docs/streamerbot.md](docs/streamerbot.md).

Unter **⚙ Verwaltung → Freigaben** legst du fest, wer Alerts auslösen darf: ein **System** (IP-Adresse, z. B. der
Gaming-PC) oder ein **Schlüssel** (`&key=…` am Link bzw. `AlertKey` im C#-Skript). Unbekannte Absender erscheinen
dort und lassen sich mit einem Klick freigeben. Nach dem Update auf 0.6.0 ist die Sperre zunächst **aus** – erst
freigeben, dann einschalten.

---

## Webansichten (Monitoring)

Unter **📊 Monitoring → Webansichten** stellst du Seiten für ein Tablet, Handy oder einen zweiten Monitor zusammen:
Chat (blinkt bei neuen Nachrichten), Ereignisliste (Follow, Sub, Raid, Bits …), Warteschlange, Twitch-Infos, Uhr,
Overlays, Bilder und Knöpfe für Streamer.bot-Aktionen. Erst die Funktion oben auf der Seite einschalten, dann eine
Ansicht anlegen – der Link ist z. B. `http://UNRAID-IP:8787/ansicht/tisch-tablet`. Geschützte Ansichten öffnen mit
Passwort oder als in der Verwaltung freigegebenes Gerät. Details: [docs/webansichten.md](docs/webansichten.md).

---

## KI-Zugriff (MCP)

KI-Programme auf deinen Rechnern im Heimnetz können den Alert-Server über das **Model Context Protocol** steuern,
z. B. „Bau mir einen HTML-Alert für Check-ins und richte ihn ein“ oder „Leg für alle neuen Ereignisse Alerts an“.

1. Verwaltung → **KI-Zugriff**: Stufe wählen – *Aus* (Standard), *Lesen*, *Anlegen*, *Bearbeiten* oder
   *Bearbeiten + Löschen*; Live-Aktionen (an OBS senden, Widgets starten …) separat erlauben.
2. Verbinden – die Verwaltung zeigt alle Befehle mit Adresse und Zugangsschlüssel:
   - **Claude Code:** `claude mcp add --transport http --scope user alert-server http://UNRAID-IP:8787/mcp --header "Authorization: Bearer <Schlüssel>"`
   - **Claude Desktop:** Erweiterung (`.mcpb`) aus der Verwaltung herunterladen, doppelklicken, Schlüssel eintragen
   - **Andere** (Cursor, VS Code, LM Studio …): Streamable HTTP, Adresse `/mcp`, Header `Authorization: Bearer <Schlüssel>`
3. Vor jeder Änderung wird automatisch gesichert; *Wiederherstellen* und das Protokoll findest du ebenfalls dort.

Nur im Heimnetz und nur mit Zugangsschlüssel – Claude im Browser (claude.ai) kann deshalb nicht zugreifen.
Die KI holt sich Anleitung und Doku beim Verbinden direkt vom Server. Details: [docs/mcp.md](docs/mcp.md).

---

## Videos vorbereiten
- **Mit Transparenz:** WebM (VP9 mit Alpha-Kanal), z. B. aus ProRes 4444:
  ```bash
  ffmpeg -i input.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 -c:a libopus -b:a 128k output.webm
  ```
- **Ohne Transparenz:** MP4 mit H.264 + AAC
- **Nicht unterstützt:** H.265/HEVC und ProRes. Die Verwaltung warnt mit ⚠️.

## Umgebungsvariablen

| Variable | Standard | Bedeutung |
|---|---|---|
| `ADMIN_PASSWORD` | – | **Pflicht** für die Verwaltung. Wenn du es änderst, werden alle bestehenden Anmeldungen ungültig. |
| `PUID` / `PGID` | `99` / `100` | Besitzer der Dateien in `/data` |
| `TZ` | `Europe/Berlin` | Zeitzone |
| `ALLOWED_NETWORKS` | private Netze¹ | Erlaubte Quell-Netze (kommagetrennt, CIDR). `all` = Filter aus (nicht empfohlen) |
| `MAX_UPLOAD_MB` | `500` | Maximale Dateigröße beim Upload |
| `MAX_WIDGET_MB` | `100` | Maximale entpackte Größe eines Widget-ZIPs |
| `SESSION_MAX_EVENTS` | `5000` | Maximale Einträge im Stream-Protokoll |
| `MCP_MAX_UPLOAD_MB` | `20` | Maximale Dateigröße für Uploads über die KI-Schnittstelle |
| `BACKUPS_MAX` | `20` | Anzahl Sicherungen vor KI-Änderungen |
| `BACKUP_FILE_MAX_MB` | `50` | Größere Dateien werden vor dem Löschen durch die KI nicht mitgesichert |
| `BACKUP_UPLOAD_MAX_MB` | `20480` | Maximale Größe einer hochgeladenen Sicherung (Verwaltung → Einrichtung → Sicherung) |
| `SESSION_DAYS` | `30` | So lange bleibst du angemeldet |
| `PORT` | `8787` | Port im Container |
| `DEFAULT_DURATION_S` | `6` | Standard-Anzeigedauer in Sekunden (Text, Bild, HTML ohne Video) |
| `DEFAULT_VOLUME` | `100` | Standardlautstärke |
| `GAP_S` | `0.5` | Pause zwischen zwei Alerts in Sekunden |
| `MAX_ALERT_S` | `60` | Sicherheitslimit pro Alert in Sekunden |
| `QUEUE_MAX_AGE_S` | `300` | Wartende Alerts verfallen nach so vielen Sekunden, z. B. wenn OBS aus ist (nicht während einer Pause) |
| `QUEUE_MAX` | `100` | Maximale Länge der Warteschlange |
| `HISTORY_MAX` | `50` | Einträge im Verlauf |

¹ `127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, 100.64.0.0/10 (Tailscale), ::1, fc00::/7, fe80::/10`

## Fehlersuche
| Problem | Lösung |
|---|---|
| Unraid: `manifest unknown` / `not found` beim Installieren | Den Tag gibt es (noch) nicht, z. B. `latest` vor der ersten Freigabe. `:dev` oder `:beta` verwenden, siehe [Image und Tags](#image-und-tags) |
| Streamer.bot-Log: `[Alert] … fehlgeschlagen` | `AlertUrl` prüfen. Ist `http://UNRAID-IP:8787/health` vom Gaming-PC aus erreichbar? |
| `Zugriff verweigert` (403) | Die IP liegt nicht in `ALLOWED_NETWORKS`. Container-Log prüfen, dort steht die abgelehnte IP. |
| `Alert „xyz“ ist nicht angelegt` | In der Verwaltung unter „Empfangen, aber nicht angelegt“ anlegen |
| „OBS nicht verbunden“ | URL der Browserquelle prüfen, Quelle aktualisieren |
| Nach einem Update fehlen neue Funktionen in OBS (z. B. Position) | Ab 0.1.2 lädt das Overlay automatisch neu. Bei älteren Versionen einmal in der Browserquelle *Eigenschaften → „Cache der aktuellen Seite aktualisieren“* klicken |
| Kein Ton | Browserquelle im OBS-Mixer stumm? „Audio über OBS steuern“ aktiv? |
| Ton doppelt | Browserquelle dupliziert: nur eine Instanz verwenden und per Szene einbinden |
| Widget bleibt leer | Im Browser `http://UNRAID-IP:8787/widgets/<id>/index.html` öffnen und die Konsole (F12) prüfen |
| Upload/Speichern schlägt fehl | Rechte in `/data` prüfen (PUID/PGID), Container-Log ansehen |

---

## Entwicklung

- **Versionierung:** `MAJOR.MINOR.PATCH` (aktuell 0.x = Entwicklungsphase). Die Version steht in `package.json`.
- **Build nur auf ausdrückliche Anforderung:** Normale Commits bauen nichts. Gebaut wird nur, wenn ausdrücklich
  angestoßen – über einen von drei „Auslöse-Branches“ oder einen Versions-Tag:

  | Aktion | Befehl | Ergebnis |
  |---|---|---|
  | **Bauen** | `git push origin main:release` | Version aus `package.json` → `:<version>` + `:dev`, Tag `v<version>` und GitHub-Release (Vorabversion) werden automatisch angelegt |
  | **Als Beta freigeben** | `git push origin main:beta` | `:beta` zeigt auf die Version aus `package.json` (ohne neuen Build) |
  | **Freigeben** | `git push origin main:latest` | `:latest` zeigt auf die Version, GitHub-Release wird als „Latest“ markiert |

  1. Vorher Version in `package.json` erhöhen und `CHANGELOG.md` ergänzen, dann nach `main` pushen.
  2. Eine schon gebaute Version wird nicht erneut gebaut (der Lauf bricht mit Hinweis ab).
  3. Eine ältere Version freigeben: deren Tag pushen, z. B. `git push -f origin v0.1.0^{commit}:refs/heads/beta`,
     oder unter *Actions → „Version freigeben“ → Run workflow* Version und Kanal wählen.
  4. Alternativ zum Branch `release`: auf GitHub unter *Releases → Draft a new release* den Tag `v<version>` anlegen.
- **Lokal starten:** `ADMIN_PASSWORD=test npm start` (Daten landen in `./data/`), Syntaxprüfung: `npm run check`
- **Datenformat:** Die JSON-Dateien in `config/` haben ein Feld `version`. Formatänderungen werden beim Start
  automatisch migriert, damit Updates keine Daten verlieren.

## Lizenz

[MIT](LICENSE). Nutzung auf eigene Verantwortung, siehe [SECURITY.md](SECURITY.md).
