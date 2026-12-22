# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
   Vor jedem Build: Streamer.bot-Doku abgleichen (`tools/update-sb-docs.js`, siehe Kopf der Datei) – Änderungen ins CHANGELOG.
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.
5. **Immer mitdenken:** Bei jeder Änderung prüfen, ob **Docker/Unraid** und die **Windows-Installation** betroffen sind
   (neue Einstellungen/Umgebungsvariablen, neue Dateien in `/data`, Start-Voraussetzungen, Ports, Node-Version) –
   Installer (`windows/`), Unraid-Vorlage und Doku im selben Schritt anpassen.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.7.0

## Geplant (noch nicht umgesetzt)

### Windows-Installation (ohne Docker) mit automatischen Updates – Version 0.7.0

> Server-Teile (Update-Abfrage, Unraid-Hinweis, Passwort-Neuvergabe) stecken auch im Docker-Image – nur ergänzend.

**Installer (schlank, online)**
- Neuer Ordner `windows/` im Repo. Die winzige `AlertServer-Installieren.cmd` hängt auch an jedem Release.
- Ablauf der `.cmd`: holt sich Administratorrechte, lädt `windows/install.ps1` frisch von GitHub (main) und führt es aus. Die `.cmd` muss deshalb praktisch nie geändert werden.
- Abfragen:
  - Kanal `latest` oder `beta`
  - Admin-Passwort (leer = eines erzeugen und einmal anzeigen)
  - Port (8787)
  - Datenordner (`C:\AlertServer\daten`)
- **Ohne Docker:** portables Node 22 LTS von nodejs.org in `C:\AlertServer\node`.
- Programm in `C:\AlertServer\app\<version>`; ein kleiner Starter liest die aktive Version.
- Kanal aus den GitHub-Releases: Beta = neuester Pre-Release, Latest = letztes Release.
- **Start:** Windows-Aufgabe beim Systemstart als SYSTEM (schon vor der Anmeldung), Neustart bei Absturz. Kein Zusatzprogramm.
- **Firewall:** eingehend TCP Port nur im Profil „Privat“, nach Rückfrage im Installer.
- **Verknüpfungen:** „Alert-Server Verwaltung“ (Desktop, `http://localhost:8787/admin`); im Startmenü „Aktualisieren“, „Starten/Stoppen“, „Passwort ändern“, „Passwort zurücksetzen“, „Deinstallieren“.
- **Daten:** bleiben bei Updates und standardmäßig auch beim Deinstallieren erhalten.
- **Erneutes Ausführen:** Wird der Installer erneut ausgeführt, repariert bzw. aktualisiert er die Installation und lässt Daten und Einstellungen unverändert.
- **Hinweise:**
  - Das Skript ist nicht signiert; einmalig erscheint die SmartScreen-Warnung („Weitere Informationen → Trotzdem ausführen“).
  - Getestet werden kann nur auf Ricos Windows-PC, hier nur die PowerShell-Syntax und der Ablauf.

**Automatische Updates (Windows)**
- Der Server prüft regelmäßig auf GitHub, ob es im gewählten Kanal eine neue Version gibt.
- Einstellung in der Verwaltung:
  - aus
  - **anzeigen und fragen** (Standard): oben „Update auf X verfügbar“; angemeldet → Abfrage „Jetzt aktualisieren / Später“
  - automatisch, wenn kein Stream läuft: angemeldet → erst die Abfrage, niemand angemeldet → Update von selbst
- „Kein Stream läuft“ = nicht als online gemeldet, Warteschlange leer, seit 30 Minuten kein Alert.
- „Später“: erneut nach 24 Stunden bzw. beim nächsten Neustart des Servers.
- Ablauf eines Updates:
  1. Version laden und neben der alten entpacken.
  2. Aktive Version umschalten und neu starten.
  3. Startet die neue Version nicht, automatisch zurück auf die alte.
- Unraid/Docker: nur ein Hinweis „Neue Version im Kanal verfügbar – in Unraid aktualisieren“, abschaltbar. Ohne Selbst-Update.

**Admin-Passwort lokal änderbar (Windows)**
- Gespeichert als Hash in `daten\config\admin.json`. `ADMIN_PASSWORD` (Docker) hat Vorrang, wenn gesetzt; Docker bleibt wie bisher.
- Befehle (mit Administratorrechten, auch als Verknüpfung):
  - `AlertServer passwort`: neues Passwort setzen
  - `AlertServer passwort-zuruecksetzen`: Passwort löschen
- Nach dem Zurücksetzen erscheint beim nächsten Aufruf „Neues Passwort vergeben“, aber **nur am PC selbst** (`localhost`). Andere Geräte sehen „Bitte am Server-PC ein neues Passwort vergeben“.
- Doku: README-Abschnitt „Installation unter Windows“, SECURITY.md-Hinweis (Firewall nur „Privat“).

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
- 0.6.4: „Neu von Streamer.bot“ mit echten Ereignissen; Archiv nach „Stream offline“ (30 min) beim echten Streamende
- 0.6.4: Pause/Ton aus mit dem echten Credits-Widget in der Vorschau
