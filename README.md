# Streamer.bot Alert-Server

Selbst gehosteter Alert-Dienst für **Streamer.bot** und **OBS**, als Docker-Container, z. B. auf Unraid.
Streamer.bot schickt den Alert-Namen und die Variablen. Video, Text, Lautstärke und Aussehen verwaltest du im
Browser. In OBS brauchst du **genau eine Browserquelle** für alle Alerts.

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
- **Text-Vorlagen mit Variablen** aus Streamer.bot: `Danke **{user}** für {bits} Bits!`
- Die Verwaltung zeigt, **welche Variablen Streamer.bot tatsächlich geschickt hat**. Per Klick kommen sie in die Vorlage oder in die Testfelder.
- Neue Alert-Namen erscheinen automatisch unter „Empfangen, aber nicht angelegt“ und lassen sich mit einem Klick anlegen
- **Testen:** als „Vorschau (nur hier)“ oder mit „Live an OBS senden“
- Mehrere Videos pro Alert, die zufällig ausgewählt werden; Alerts einzeln an- und ausschalten
- **Warteschlange** (nie überlappend), Überspringen, Leeren, **Pause-Schalter**
- Verlauf der letzten 50 Alerts mit Variablen und „erneut abspielen“
- CSS-Editor im Browser; OBS übernimmt Änderungen sofort
- Warnung bei Formaten, die OBS nicht abspielt (H.265/HEVC, ProRes)
- **Netzwerkfilter:** standardmäßig nur Zugriff aus privaten Netzen
- Alle Benutzerdaten liegen in **einem** persistenten Ordner (`/data`) und **bleiben bei Updates erhalten**
- Keine npm-Abhängigkeiten, schlankes Image auf Basis von `node:22-alpine`

---

## Installation auf Unraid (privates Image)

Das Image liegt **privat** in der GitHub Container Registry (`ghcr.io`). Deshalb muss sich Unraid einmalig anmelden.

### 1. GitHub-Token erstellen (einmalig)
GitHub → *Settings* → *Developer settings* → *Personal access tokens* → **Tokens (classic)** → *Generate new token*:
- Name: z. B. `unraid-ghcr`
- Ablauf: nach Wunsch
- Scope: **nur `read:packages`** (das Token kann damit nur Images herunterladen)

### 2. Unraid bei ghcr.io anmelden
Unraid → oben rechts **Terminal**:
```bash
docker login ghcr.io -u RicoAeckerle
```
Als Passwort das Token einfügen. Die Meldung `Login Succeeded` muss erscheinen.

### 3. Anmeldung nach Neustarts erhalten
Unraid vergisst den Login bei jedem Neustart des Servers, weil `/root` im Arbeitsspeicher liegt. Ohne
Login schlagen danach Installation und Updates fehl. Abhilfe mit dem Plugin **User Scripts** (aus den *Apps*):
1. *Settings → User Scripts → Add new script* → Name `ghcr-login`
2. Skript bearbeiten:
   ```bash
   #!/bin/bash
   echo "DEIN_TOKEN" | docker login ghcr.io -u RicoAeckerle --password-stdin
   ```
3. Zeitplan: **At Startup of Array**

> Das Token steht damit im Klartext auf dem USB-Stick. Gib ihm deshalb nur `read:packages`.

### 4. Template einrichten (einmalig)
Die Datei [`unraid/streamerbot-alert-server.xml`](unraid/streamerbot-alert-server.xml) auf den USB-Stick
kopieren nach:
```
/boot/config/plugins/dockerMan/templates-user/my-streamerbot-alert-server.xml
```
Über das Netzwerk geht das z. B. so: Share `flash` (*Main → Flash → SMB Export*) → `\\UNRAID\flash\config\plugins\dockerMan\templates-user\`.

### 5. Container anlegen
*Docker* → **Add Container** → oben bei *Template* **`streamerbot-alert-server`** auswählen:

| Feld | Wert | |
|---|---|---|
| WebUI-Port | `8787` | frei wählbar |
| **Daten (persistent)** | `/mnt/user/appdata/streamerbot-alert-server` | **alle** Benutzerdaten, diesen Ordner sichern |
| **Admin-Passwort** | *dein Passwort* | Pflicht |
| PUID / PGID | `99` / `100` | Unraid-Standard (nobody:users) |
| Zeitzone | `Europe/Berlin` | |
| *Erweitert:* Max. Upload (MB) | `500` | |
| *Erweitert:* Erlaubte Netze | leer | leer = nur private Netze |

**Apply**, dann im Docker-Tab auf das Icon → **WebUI** klicken (oder `http://UNRAID-IP:8787` öffnen) und anmelden.
Beim ersten Start wird ein **Beispiel-Alert** mit Beispielvideo angelegt. Du kannst ihn später löschen,
er kommt nicht wieder.

### Updates
*Docker* → **Check for Updates** → **Update**. Bei privaten Images erkennt Unraid neue Versionen nicht immer.
Dann in der *Advanced View* auf **Force Update** klicken.
Dein Ordner `/data` bleibt dabei **vollständig erhalten**.

### Datensicherung
Alles Wichtige liegt in **einem** Ordner, z. B. `/mnt/user/appdata/streamerbot-alert-server`:
```
media/                 Videos, Sounds, Bilder
config/alerts.json     deine Alerts
config/custom.css      dein Aussehen
config/state.json      Pause-Status und Verlauf
config/.secret         Schlüssel für die Anmeldung (wird automatisch erzeugt)
config/assets/         eigene Schriften/Bilder für das CSS (optional)
```
Das Plugin **Appdata Backup** sichert ihn automatisch mit.

### Ohne Unraid (docker compose)
Siehe [`docker-compose.yml`](docker-compose.yml). Vorher wie oben `docker login ghcr.io` ausführen.

---

## OBS einrichten (Stream-PC)

1. Neue Szene **„Alerts“** anlegen, darin eine **Browser**-Quelle:
   - URL: `http://UNRAID-IP:8787/overlay`
   - Breite/Höhe = deine Canvas-Größe (z. B. 1920 × 1080)
   - ✅ **Audio über OBS steuern**
   - ❌ Quelle deaktivieren, wenn nicht sichtbar · ❌ Browser aktualisieren, wenn Szene aktiv wird
2. Die **Szene** „Alerts“ in allen anderen Szenen als Quelle einfügen, ganz oben.
   ⚠️ Die Browserquelle selbst nicht duplizieren, sonst ist der Ton doppelt.
3. Selbst mithören: *Erweiterte Audioeigenschaften* → Browserquelle → „Monitor und Ausgabe“.

Oben in der Verwaltung zeigt die Anzeige **„OBS verbunden“**, ob alles läuft.

## Streamer.bot einrichten (Gaming-PC)

### Einmalig: Aktion „Alert senden“
1. *Actions* → **Add** → Name `Alert senden`
2. Sub-Action **Core → C# → Execute C# Code**
3. Code einfügen: In der Verwaltung unter **Einrichtung → „SendAlert.cs herunterladen“**. Dort ist die
   Server-Adresse schon eingetragen. Alternativ [`app/defaults/SendAlert.cs`](app/defaults/SendAlert.cs) nehmen und `AlertUrl` anpassen.
4. **Compile** → **Save and Compile**

Der Code schickt den Alert-Namen und **alle Variablen des Triggers** mit.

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
- `http://UNRAID-IP:8787/alert?alert=follow&user=%user%` (Fetch URL). Alle weiteren Parameter werden zu Variablen.
- Ist kein Alert angelegt, gehen auch `video` + `text` direkt: `/alert?video=datei.webm&text=Hallo`

### Stream Deck / Hotkeys (ohne Passwort)
`http://UNRAID-IP:8787/skip` (aktuellen Alert überspringen) · `http://UNRAID-IP:8787/clear` (Warteschlange leeren)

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
| `SESSION_DAYS` | `30` | So lange bleibst du angemeldet |
| `PORT` | `8787` | Port im Container |
| `DEFAULT_DURATION` | `6000` | Anzeigedauer (ms) für Alerts ohne Video |
| `DEFAULT_VOLUME` | `100` | Standardlautstärke |
| `GAP_MS` | `500` | Pause zwischen zwei Alerts |
| `MAX_ALERT_MS` | `60000` | Sicherheitslimit pro Alert |
| `QUEUE_MAX_AGE` | `300000` | Wartende Alerts verfallen nach dieser Zeit, z. B. wenn OBS aus ist (nicht während einer Pause) |
| `QUEUE_MAX` | `100` | Maximale Länge der Warteschlange |
| `HISTORY_MAX` | `50` | Einträge im Verlauf |

¹ `127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16, 100.64.0.0/10 (Tailscale), ::1, fc00::/7, fe80::/10`

## Fehlersuche
| Problem | Lösung |
|---|---|
| Unraid: `unauthorized` / `denied` beim Installieren oder Update | `docker login ghcr.io` fehlt, z. B. nach einem Neustart, siehe Schritt 3 |
| Streamer.bot-Log: `[Alert] … fehlgeschlagen` | `AlertUrl` prüfen. Ist `http://UNRAID-IP:8787/health` vom Gaming-PC aus erreichbar? |
| `Zugriff verweigert` (403) | Die IP liegt nicht in `ALLOWED_NETWORKS`. Container-Log prüfen, dort steht die abgelehnte IP. |
| `Alert „xyz“ ist nicht angelegt` | In der Verwaltung unter „Empfangen, aber nicht angelegt“ anlegen |
| „OBS nicht verbunden“ | URL der Browserquelle prüfen, Quelle aktualisieren |
| Kein Ton | Browserquelle im OBS-Mixer stumm? „Audio über OBS steuern“ aktiv? |
| Ton doppelt | Browserquelle dupliziert: nur eine Instanz verwenden und per Szene einbinden |
| Upload/Speichern schlägt fehl | Rechte in `/data` prüfen (PUID/PGID), Container-Log ansehen |

---

## Entwicklung

- **Versionierung:** `MAJOR.MINOR.PATCH` (aktuell 0.x = Entwicklungsphase). Die Version steht in `package.json`.
- **Build nur auf ausdrückliche Anforderung:** Normale Commits bauen nichts. Ein Image entsteht nur durch einen
  Versions-Tag:
  1. Version in `package.json` setzen und `CHANGELOG.md` ergänzen, dann committen
  2. `git tag v0.1.0 && git push origin v0.1.0`
  3. GitHub Actions baut `ghcr.io/ricoaeckerle/streamer.bot-alert-server:0.1.0` und `:latest`.
     Der Build bricht ab, wenn Tag und `package.json` nicht zusammenpassen.
- **Lokal starten:** `ADMIN_PASSWORD=test npm start` (Daten landen in `./data/`)
- **Datenformat:** `alerts.json` und `state.json` haben ein Feld `version`. Formatänderungen werden beim Start
  automatisch migriert, damit Updates keine Daten verlieren.

## Lizenz

Noch keine. Das Repository ist privat.
