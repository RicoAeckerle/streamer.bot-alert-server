# Changelog

## 0.8.4 – 2027-01-01 (beta)

- **Neue Beispiel-Widgets:** Intro (Countdown mit Lied), Credits (Abspann) und Rahmen-Studio (Rahmen für das ganze Bild oder die
  Kamera). Die Lieder kommen auch in die Medien; Nutzungsrechte: `examples/LIZENZ-MUSIK.md`
- **Mitgelieferte Widgets bleiben aktuell:** Bei jedem Update kommen neue Beispiele dazu (in kein Overlay), nicht geänderte werden
  aktualisiert, Einstellungen bleiben. Geänderte oder selbst hochgeladene mit gleichem Namen bleiben, mit Knopf „Neue Fassung
  übernehmen“ (sichert vorher den alten Stand). Gelöschte kommen nicht wieder
- **„Neu in dieser Version“:** nach einem Update einmalig ein kurzes Fenster in der Verwaltung, mit Link zu den Details auf GitHub.
  Jederzeit über die Versionsnummer oben abrufbar
- Behoben: Die einzelnen Abos einer Gift-Bomb bekamen mit echten Twitch-Daten je eine eigene Zeile in der Ereignisliste
  (Kennzeichen `fromCommunitySubGift`). Jetzt steht dort eine Zeile, der Zähler zählt weiter jedes Abo
- Docker/Unraid und Windows: nichts einzustellen, kein neues Windows-Setup nötig; Download rund 8 MB größer
- Doku-Abgleich vor dem Build: Streamer.bot-Doku 439f242, `@streamerbot/client` 2.0.2 – keine Änderungen

## 0.8.3 – 2027-01-01 (beta)

- **Medien-Ordner:** Ordner und Unterordner anlegen, umbenennen, auf- und zuklappen; Dateien und Ordner per Ziehen verschieben,
  mehrere Dateien per Häkchen. Es sind echte Ordner, auch über die Freigabe oder den Explorer sortierbar
- **Ganze Ordner hochladen**, samt Unterordnern: auf die Seite ziehen oder „Ordner auswählen“. Gibt es eine Datei schon, wird
  gefragt (überschreiben/überspringen, auf Wunsch für alle); nicht unterstützte Dateien werden übersprungen und aufgelistet
- **Auswahl mit Ordnern** in Alerts (Medien, Sounds), Widgets, Overlays und Webansichten, mit Suche über alle Ordner. Ordner mit
  einem gewählten Medium sind aufgeklappt
- **Ganzer Ordner im Alert:** bei jedem Alert eine zufällige Datei daraus, auch später hinzugefügte
- Verschieben und Umbenennen passt alle Verweise an. Feste Namen in HTML-Dateien und Streamer.bot-Aktionen funktionieren weiter,
  solange es den Dateinamen nur einmal gibt
- Behoben: Beim Umbenennen einer Datei wurden Webansichten nicht angepasst
- Behoben: Im Tab *Widgets* lief die Vorschau beim Wechsel zu einem anderen Widget weiter. Sie wird jetzt beendet, die neue startet
  auf Klick
- KI-Zugriff (MCP): Namen mit Ordner, Ordner verschieben, Ordner als Zufallsauswahl
- Docker/Unraid und Windows: nichts Neues einzustellen, kein neues Windows-Setup nötig
- Doku-Abgleich vor dem Build: Streamer.bot-Doku 439f242 übernommen (`@streamerbot/client` 2.0.2) – neue und geänderte Variablen bei
  12 Ereignissen von YouTube und Kick, für Twitch nichts

## 0.8.2 – 2026-12-31 (beta)

- **Windows: `AlertServer-Setup.exe`** ersetzt das Installations-Skript. Alles enthalten, nichts wird nachgeladen,
  Deutsch und Englisch
  - Start **nach der Anmeldung** (Standard, ohne Administratorrechte) oder **mit Windows** (eingeschränktes Konto
    „Lokaler Dienst“ statt SYSTEM)
  - **Symbol neben der Uhr** als Option: Status, Verwaltung öffnen, Neustart, Beenden, Update-Hinweis
  - **Zugriff von anderen Geräten** als Option (Firewall, nur Profil „Privat“). Ohne Häkchen ist der Server nur von
    diesem PC aus erreichbar
  - Das Admin-Passwort vergibst du beim ersten Öffnen der Verwaltung
  - Eine vorhandene Installation (`C:\AlertServer`) wird ersetzt, Port, Kanal und Daten werden übernommen
  - Hinweise im Setup, auf der Download-Seite und in der Doku, was bei SmartScreen, Virenscanner & Co. hilft
- **Updates unter Windows** wie bisher über die Verwaltung. Braucht es ein neues Setup (Node.js, Symbol), steht der Link
  beim Update-Hinweis
- GitHub baut das Setup bei jeder Version, installiert, aktualisiert und deinstalliert es auf einem echten Windows und
  hängt es samt Prüfsumme an das Release
- Docker/Unraid: nichts Neues einzustellen
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.8.1 – 2026-12-29 (dev)

- **Ereignis-Infos nur noch, wenn etwas zu tun ist:** neue Werte in empfangenen Ereignissen (Antworten, Emotes, Abzeichen
  …) melden sich nicht mehr; offene Hinweise dieser Art verschwinden beim Start. Gemeldet wird nur noch eine laut Doku
  weggefallene oder umbenannte Variable, die ein Alert benutzt, und eine neue Quelle
- **Ereignisbibliothek:** je Variable „seit <Datum>“ und 7 Tage lang „neu“
- **Ereignisliste: Gift-Bomb = eine Zeile** statt zusätzlich einer Zeile pro beschenktem Zuschauer; der Zähler zählt
  weiter alle Abos
- „Alert … anpassen“ ersetzt umbenannte Variablen auch im „Text in der Ereignisliste“
- Docker/Unraid und Windows: nichts Neues einzustellen
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.8.0 – 2026-12-29 (dev)

- **Ereignisliste: Geld-Ereignisse hervorheben und filtern.** Sub, Resub, Gift-Subs, Bits, Spenden und Super Chats sind
  farbig und fett (abschaltbar, Farbe einstellbar); Filter „alle / nur Geld / ohne Geld“ pro Liste, z. B. für zwei Listen
  nebeneinander. Im Alert: „Geld-Ereignis“ automatisch / ja / nein
- **Spenden in der Ereignisliste** mit Betrag und Nachricht (StreamElements, Streamlabs, Ko-fi, TipeeeStream, Fourthwall,
  DonorDrive, TreatStream, Pally.gg, Twitch-Charity, YouTube Super Chat/Sticker), dazu YouTube-Mitgliedschaften und
  Kick-Abos – nur, wenn die Quelle unter Streamer.bot erlaubt ist. Nach der Doku gebaut, noch ohne echte Spenden getestet
- **Text in der Ereignisliste pro Alert:** eigener Text für alle Webansichten, leer = Alert-Text
- **Webansicht-Editor: „Vorschau einpassen“** verkleinert große Ansichten, bis sie ins Fenster passen (aus = Originalgröße)
- **Fehler behoben:** Follows mit `targetUser` (aktuelles Streamer.bot) standen als „Jemand folgt jetzt“ in der
  Ereignisliste; „Vorlage“ übernimmt jetzt auch „max. Schriftgröße“
- KI-Werkzeuge: `feedText`, `money` bei Alerts. Docker/Unraid und Windows: nichts Neues einzustellen
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.12 – 2026-12-29 (dev)

- **Fehler behoben (seit 0.7.10):** Beim Wechsel auf einen anderen Alert (z. B. von einem WebSocket- zu einem
  Link-Alert) wurden Felder des vorher gewählten Alerts übernommen – etwa dessen Medium –, ohne als Änderung zu
  erscheinen; der Test nahm sie mit. Beim Laden eines Alerts wird jetzt nichts mehr zurückgelesen
- **Textfeld der Alerts frei in der Größe:** 8 Griffe und Pixelfelder für Breite und Höhe. Die Schrift bricht an
  Wortgrenzen um und wird so groß wie möglich – höchstens die Schriftgröße aus *Aussehen* oder die neue Einstellung
  **„max. Schriftgröße“** im Alert –, sonst kleiner (ohne Untergrenze); senkrecht mittig. Gilt in Overlays und
  Webansichten; Alerts ohne gesetzte Höhe bleiben wie bisher
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.11 – 2026-12-28 (dev)

- **Aus dem Archiv erneut einspielen:** in geladenen Archiven im Verlauf und im Ereignisspeicher der Knopf „▶ erneut
  einspielen“ – die damaligen Werte laufen wie neu empfangen durch die heutigen Alerts (Link-Name bzw. Ereignis,
  Bedingungen, „sonst“), live an OBS, ohne Verlaufseintrag, nur Alerts. Passt keiner: Meldung mit den geprüften
  Bedingungen
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.10 – 2026-12-28 (dev)

- **Variablen im Alert:** automatisch aus Text, HTML-Parametern und **Bedingungen**, dazu von Hand – mit Auswahlliste
  aller Variablen des Streamer.bot-Ereignisses (Bibliothek, mit Beispielwert) bzw. der zuletzt mitgeschickten
  Parameter; je Variable „in Text“ und „kopieren“ (kein Umweg mehr über eine Bedingung). Bei Link-Alerts eigener
  Streamer.bot-Wert pro Variable. Der „Link für Streamer.bot“ enthält alle Variablen – bei geteiltem Link-Namen die
  aller beteiligten Alerts
- **Testwerte und Vorschau mit echten Daten:** Testfeld → letzter Aufruf des Alerts → letztes Ereignis dieser Art.
  Fehler behoben: ein gespeichertes leeres Testfeld überschrieb die echten Daten (z. B. leerer Name bei „Live an OBS
  senden“). Leere Testfelder zeigen den übernommenen Wert grau
- **Wiederholen aus dem Verlauf:** kein neuer Eintrag oben, der ursprüngliche zeigt „↻ wiederholt“; gespielt wird der
  aktuelle Stand des Alerts mit den Werten von damals (gelöscht/umbenannt: gespeicherte Fassung)
- **Warnungen prüfen sich selbst:** bei jeder Änderung und alle 5 Minuten – behobene verschwinden; bestätigte
  Meldungen verschwinden ebenfalls aus der Liste
- KI-Werkzeuge: Feld `variables` bei Alerts
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.9 – 2026-12-27 (dev)

- **Link-Alerts mit Bedingungen („wenn …, sonst …“):**
  - Neues Feld **Link-Name** (so ruft Streamer.bot den Alert auf; Vorschläge aus den vorhandenen Link-Namen, vorbelegt
    mit dem Alert-Namen). Mehrere Alerts dürfen denselben Link-Namen haben; bestehende Alerts behalten ihren Link
  - **Filter** jetzt auch für Link/C#-Alerts (über die mitgeschickten Parameter, Vorschläge aus den zuletzt empfangenen)
  - Ein Alert **ohne Filter** gilt als **„sonst“**: spielt nur, wenn kein gefilterter Alert mit diesem Link-Namen passt.
    Mehrere passende (oder mehrere ohne Filter) spielen alle – mit Warnung. Passt keiner: nichts, Protokoll „keine
    Bedingung erfüllt“
  - **Gilt auch für WebSocket-Alerts.** ⚠ Verhaltensänderung: Ein WebSocket-Alert ohne Filter spielt nicht mehr
    zusätzlich, wenn ein gefilterter Alert auf dasselbe Ereignis passt
  - KI-Werkzeuge: Feld `linkName`; Filter für alle Auslöser
- **Webansichten leeren:** im Tab Webansichten und als Knopf-Funktion – Chat (nur Webansichten, OBS bleibt),
  Ereignisliste, Zähler wahlweise; für alle Webansichten. Verlauf, Ereignisspeicher und Archiv bleiben
- **Neue Elemente in Webansichten** landen an der freien Stelle, die oben links am nächsten liegt (direkt angrenzend);
  kein Platz: oben links, bei dynamischer Höhe darunter. „Chat leeren“ heißt jetzt „Chat leeren (überall, auch OBS)“
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.8 – 2026-12-27 (dev)

- **Webansicht – Chat ausblenden:** im Chat-Element Bots, bestimmte Nutzer und !Befehle ganz ausblenden (nur normale
  Nachrichten – Chat-Ereignisse wie Resub oder Serie bleiben sichtbar)
- **Webansicht – Ereignisliste nach Alerts:**
  - Alerts „alle außer …“ oder „nur gewählte“; Text wahlweise **Alert-Text** oder **Twitch-Systemnachricht**
    (echte Systemnachricht bei Sub, Resub, Gift-Sub, sonst der deutsche Text)
  - „Ereignisse ohne Alert anzeigen“: farblich hinterlegt (Farbe einstellbar), mit Systemnachricht
  - Alert und Twitch-Ereignis = ein Eintrag: WebSocket-Alerts eindeutig, C#/Link-Alerts mit dem Ereignis desselben
    Nutzers innerhalb von 5 Sekunden (und der Ereignisart, falls mitgeschickt)
  - Ausblenden je Ereignisart bleibt; Blinken/Ton zusätzlich „bei Ereignissen ohne Alert“ und „nicht bei diesen Alerts“
- **Deaktivierter Alert zählt als Zuordnung:** sein Ereignis erscheint nicht mehr unter „Neu von Streamer.bot“ (gespielt
  wird er natürlich nicht); auf der Streamer.bot-Seite steht „Alert „x“ (deaktiviert)“
- **Webansichten fordern nur benötigte Ereignisse an:** z. B. ViewerCountUpdate nur, wenn Twitch-Infos die Zuschauerzahl
  zeigen – alles andere ist in Streamer.bot wieder abwählbar
- Enthält auch 0.7.7 (Speicherleiste: kein falsches „HTML-Parameter: –“ mehr)
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.7 – 2026-12-27 (dev)

- **Speicherleiste:** zeigte bei älteren Alerts ohne gespeicherte HTML-Parameter (bzw. ohne Style oder zusätzlichen
  Sound) eine Änderung „HTML-Parameter: –“, obwohl nichts geändert wurde. Leer und „nicht vorhanden“ gelten jetzt als
  gleich – überall, wo die Speicherleiste Änderungen auflistet
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.6 – 2026-12-26 (beta)

- **Alert-Ziele:** bestimmen, welche Overlays welche Alerts zeigen – z. B. ein Alert nur in der Pause-Szene, ohne
  doppelten Ton in anderen Overlays
  - Ziele verwalten im Tab **Alerts** (unter der Liste): anlegen, umbenennen, löschen; „Standard“ gibt es immer. Beim
    Löschen zeigt die Verwaltung, wo das Ziel verwendet wird, und entfernt es dort
  - **Alert:** ein oder mehrere Ziele oder **„alle“** (auch künftige); neue Alerts mit „Standard“, ohne Ziel ein
    Hinweis. „Vorlage“ übernimmt die Ziele mit
  - **Overlay:** „Zeigt Alerts für“ ersetzt den Schalter „Alerts in diesem Overlay anzeigen“ (ein oder mehrere Ziele
    oder „alle“, keins = keine Alerts)
  - **Webansichten:** Modus „nach Zielen (außer …)“ mit derselben Auswahl
  - Eine gemeinsame Warteschlange; zeigt kein verbundenes Overlay die Ziele eines Alerts, wird er übersprungen
    (Verlauf: „kein Ziel verbunden“). Kein Ziel per Link/C#-Skript – es gilt die Einstellung im Alert
  - Widgets bekommen weiterhin alle Alerts; Stream-Protokoll unverändert
  - Übernahme: bestehende Alerts → „Standard“, Overlays mit Alerts → „Standard“, ohne Alerts → keins, Webansichten
    „alle (außer …)“ → „nach Zielen“ mit „Standard“. Neue Datei `config/ziele.json` (in der Sicherung enthalten)
  - KI-Werkzeuge: `list_alert_targets`, `manage_alert_targets`, `targets` bei Alerts, `alertTargets` bei `update_overlay`
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## Doku-Umbau – 2026-12-24 (ohne neue Version)

- **README als schlanke Startseite:** Was ist das, für wen, Systeme und Voraussetzungen, Schnellstart (Unraid,
  Windows, Docker), Funktionen in Kürze, zwei Screenshots, kurzer englischer Abschnitt zum Einordnen
- **Wiki in `docs/`** mit Übersicht `docs/README.md`; neue Seiten: Installation Unraid/Windows/Docker, OBS,
  Streamer.bot und Alerts, Overlays/Widgets/Leinwand, Updates und Kanäle, Sicherung und Daten, Einstellungen,
  Fehlersuche, Funktionen im Detail, Entwicklung. Vorhandene Seiten unverändert

## 0.7.5 – 2026-12-23 (dev)

- **Windows-Installer: Abbruch beim Reparieren behoben.** War der alte Server-Prozess schon beendet, meldete `taskkill`
  „Prozess nicht gefunden“ – Windows PowerShell 5.1 hat das als Fehler gewertet und abgebrochen. Jetzt wird nur ein
  noch laufender Prozess beendet, externe Programme laufen über `Invoke-Quiet`. Deinstallation ebenso abgesichert
- **Windows-Installer: ein Enter reicht.** Der Bearbeitungsmodus (QuickEdit) ist für das Installationsfenster aus – ein
  Klick ins Fenster startet keine Textauswahl mehr, die das erste Enter „verschluckt“
- `tools/check-ps1.js` erkennt auch stderr-Umleitungen bei `$ErrorActionPreference = 'Stop'`
- Nur Installer/Deinstallation geändert (werden immer frisch von `main` geladen) – der Server selbst ist unverändert,
  `:beta` bleibt deshalb bei 0.7.3
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.4 – 2026-12-23 (dev)

- **Windows-Installer: Abbruch bei der Firewall behoben.** PowerShell liest die deutschen Anführungszeichen „ “ wie `"`;
  dadurch endeten Texte mitten im Satz (z. B. Abbruch mit „Cannot bind parameter 'ForegroundColor'“ bei einem als
  „Öffentlich“ eingestuften Netzwerk, Firewall-Frage ohne „Privat“). In den Skripten stehen jetzt »…«
- **Firewall-Profile einzeln wählbar, unabhängig von den Netzwerkadaptern:** „Privat“ (Vorgabe Ja), „Domäne“ und
  „Öffentlich“ (Vorgabe Nein, mit Hinweis); eine Regel für genau die gewählten Profile. Die Abfrage der verbundenen
  Netzwerke entfällt
- Neue Prüfung `tools/check-ps1.js` (in `npm run check`, läuft vor jedem Build): findet solche Anführungszeichen in
  `windows/*.ps1` und prüft UTF-8 mit BOM und CRLF; außerdem Syntaxprüfung von `windows/starter.js`
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.3 – 2026-12-23 (beta)

- **`latest` ist überall der Standard-Kanal:** Windows-Installer (Neuinstallation), Starter, Update-Prüfung unter
  Windows und Docker/Unraid, Doku. Bestehende Windows-Installationen behalten ihren gewählten Kanal
- **Rückfall auf beta, solange es noch keine latest-Freigabe gibt:** Installer, Starter (`AlertServer.cmd update`) und
  Update-Prüfung nehmen dann automatisch `beta` und zeigen einen Hinweis („noch keine stabile Version“). Nach der
  ersten Freigabe greift `latest` von selbst. Docker/Unraid: bis dahin `:beta` im Template eintragen
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.2 – 2026-12-23 (beta)

- **Fehler behoben:** Die Standard-Position aus der widget.json (`"layout"`, ausgelegt auf 1920 × 1080) wird jetzt auf
  die Leinwand des Widgets umgerechnet, solange keine eigene Position gespeichert ist. Vorher saß z. B. ein
  Vollbild-Widget (Intro, Abspann) bei 2560 × 1440 ohne „Umrechnen“ um 320 × 180 px nach links oben verschoben.
  Gilt für die Einzelansicht, neue Instanzen im Overlay und „↺ Zurücksetzen“; beim Umrechnen der Leinwand werden
  nur gespeicherte Positionen umgerechnet (keine doppelte Umrechnung)
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.1 – 2026-12-23 (dev)

- **Größe ändern an Ecken und Seiten:** In allen Vorschauen (Overlay, Widget-Einzelansicht, Alert-Editor) hat jedes
  Element 8 Griffe; die gegenüberliegende Ecke bzw. Seite bleibt stehen (Alt = von der Mitte aus, Strg = ohne Einrasten,
  Shift = Schloss vorübergehend umkehren). Einrasten bleibt
- **Dynamische Widgets werden größer statt gezoomt:** Mit `"size": { "w": "breite", "h": "hoehe" }` in der widget.json
  ändert das Ziehen die Größenfelder (im Overlay als Überschreibung der Instanz), z. B. beim Chat und bei den Chat-GIFs.
  Widgets ohne `size` werden proportional gezoomt
- **Medien im Overlay mit fester Größe in Pixeln:** Schloss standardmäßig zu (Seitenverhältnis bleibt), offen = frei
  verzerren
- **Alert-Text mit fester Breite:** Seiten links/rechts ändern die Breite, die Höhe ergibt sich aus dem Text
- **X, Y, Breite, Höhe in Pixeln** (X/Y = linke obere Ecke wie in OBS) mit Schloss in jeder Positionszeile; Beschriftung
  am Rahmen nur noch beim Größe ändern („B × H“), beim Ziehen eine Anzeige oben links in der Vorschau
- **„Position und Größe wie im Widget“** pro Instanz im Overlay (übernimmt auch spätere Änderungen am Widget)
- **Leinwand (Auflösung) einstellbar** unter Einrichtung → Leinwand: 1920 × 1080 (Standard), 1280 × 720, 2560 × 1440,
  3840 × 2160, Hochformat oder eigene; beim Ändern auf Wunsch Positionen und Größen mit umrechnen. Optional „Auflösung
  pro Overlay einstellbar“ (dann auch pro Widget-Einzelansicht). Alerts bleiben auf der zentralen Leinwand und werden in
  größeren Overlays mittig in Originalgröße gezeigt, in kleineren verkleinert. Webansichten passen eingebettete Overlays
  an deren Auflösung an. Neue Datei `config/canvas.json` (in der Sicherung enthalten) – die OBS-Browserquelle sollte so
  groß sein wie die Leinwand
- **Einfügen in Originalgröße, mittig:** Medien und Widgets mit fester Auflösung werden nie automatisch vergrößert; ist
  das Overlay kleiner, werden sie passend verkleinert
- **Warnung über 100 %:** Wird ein Element über seine Originalgröße gezogen, erscheint ein Warnzeichen am Rahmen und ein
  Hinweis an der Positionszeile: „Ignorieren“ blendet ihn für dieses Element aus, „Bestätigen“ lässt einen kleinen Punkt
- KI-Werkzeuge: Leinwand in `server_info`, Medien-Layout mit `w`/`h`/`lock`, `update_overlay_widget` mit `inheritLayout`;
  Doku (widgets, KI-Prompt, MCP) um `size` ergänzt
- Docker/Unraid und Windows: keine neuen Umgebungsvariablen oder Ports; nur die neue Datei unter `/data/config`
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.7.0 – 2026-12-22 (dev)

- **Windows-Installation ohne Docker:** `AlertServer-Installieren.cmd` (hängt am Release, lädt das Installationsskript
  frisch von GitHub): portables Node.js 22, Version des Kanals (`latest`/`beta`/`dev`), Windows-Aufgabe beim
  Systemstart (vor der Anmeldung, Neustart bei Absturz), Firewall-Regel nur im Profil „Privat“ (nach Rückfrage),
  Verknüpfungen (Verwaltung, Aktualisieren, Starten/Stoppen, Status, Passwort, Protokolle, Deinstallieren); erneut
  ausführen = reparieren/aktualisieren, Daten bleiben. Starter mit Rückfall auf die alte Version, wenn die neue nicht
  startet; der Server endet mit dem Starter
- **Updates:** Prüfung im Kanal (Verwaltung → Einrichtung → Updates, „Jetzt prüfen“); Windows: „aus“, „anzeigen und
  fragen“ (Standard) oder „automatisch, wenn kein Stream läuft“ – ist die Verwaltung offen, kommt die Abfrage „Jetzt
  aktualisieren / Später“ (24 h); Docker/Unraid: abschaltbarer Hinweis „Neue Version verfügbar“
- **Admin-Passwort lokal** (Windows): als Hash in `config/admin.json`, ändern/zurücksetzen per Befehl
  (`AlertServer.cmd passwort`, `app/cli.js`); ohne Passwort Neuvergabe nur am PC selbst (`localhost`).
  `ADMIN_PASSWORD` (Docker) hat weiterhin Vorrang – für Docker ändert sich nichts
- Regel im Ablauf: Docker/Unraid und Windows-Installation werden bei jeder Änderung mitgedacht
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.6.4 – 2026-12-22 (dev)

- **Vorschau: Pause und Ton aus auch für Widgets mit JavaScript-Animation und eigener Musik** (z. B. Abspann):
  Das SDK hält in den Vorschauen der Verwaltung `requestAnimationFrame`, `performance.now()`, `Date.now()` und Timer
  an (danach geht es an derselben Stelle weiter) und erfasst auch `new Audio()` und Web Audio. In OBS ändert sich
  nichts. Neu: `AlertServer.on('preview', …)`, `AlertServer.paused`, `AlertServer.muted`
- **Medien direkt in Overlays** („+ Medium“): Bild, Video (z. B. animierter Rahmen) oder Ton ohne Widget, mit
  Position, Ebene und Reihenfolge; Start „Immer“ oder „Per Link“ (`/medium/<name>/start|stop|toggle`, Freigaben);
  Modi endlos, endlos mit Pause, X-mal, X-mal mit Pause, Bilder dauerhaft oder mit Anzeigedauer; Ein-/Ausblenden,
  Pause, Ende „ausblenden“ oder „stehen lassen“, Video stumm/Ton an mit Lautstärke, Deckkraft. Vorschau-Pause/Ton,
  Webansichten (`ton=0`), Mediennutzung/Umbenennen/Löschen, KI-Werkzeuge `add_overlay_media`/`update_overlay_media`
- **Neue Ereignisse erkennen** („Neu von Streamer.bot“): angehakte Streamer.bot-Ereignisse, die kein Alert, Widget
  oder Overlay verwendet, erscheinen im Alerts-Tab und oben als Knopf; „Alert anlegen“ (Quelle WebSocket, Ereignis,
  Variablen) oder „✓ Bestätigen“ (dauerhaft, Liste unter Streamer.bot → Bestätigte Ereignisse, Daten höchstens alle
  24 h aufgefrischt, „Entfernen“ = wieder neu). Gleiches für „Empfangen, aber nicht angelegt“ (C#/Link), jetzt
  ebenfalls dauerhaft gespeichert. Knopf „✓ Typische Alert-Ereignisse anhaken“ (ohne Chat, Zuschauerzahlen, Commands)
- **Webansichten:** neues Ereignis 5 Sekunden groß oben, danach kleines ℹ️-Symbol mit Anzahl, bis alles erledigt ist
- **Alert-Editor:** beim Umstellen auf „WebSocket“ wird das passende Ereignis gewählt (aus `__source`/`triggerName`
  bzw. eindeutigem Namen, „automatisch gewählt – bitte prüfen“); Bedingung: nach Wahl der Variable wird ihr Wert
  eingetragen; **Vorlage**: Aussehen und Ablauf eines anderen Alerts übernehmen (Name, Variablen, Auslöser bleiben)
- **Warnung, wenn dasselbe Ereignis über C# und WebSocket kommt** – mit beiden Möglichkeiten zum Abschalten
- Ereignis-Infos: „Neue Ereignisart“ entfällt (deckt jetzt „Neu von Streamer.bot“ ab); bestehende werden entfernt
- **Verlauf und Archiv** (Einrichtung): Obergrenzen für Ereignisspeicher, Stream-Protokoll, Alert-Verlauf und
  Ereignisliste der Webansichten – auch „unbegrenzt“; Ereignisspeicher und Stream-Protokoll werden jetzt fortlaufend
  angehängt (`sbevents.jsonl`, `session.jsonl`, alte Dateien werden übernommen). **Archiv nach dem Stream**
  (30 min nach „Stream offline“, abgebrochen wenn er wieder online geht; 1 h ohne Streamer.bot; 1 h ohne Ereignisse,
  nicht während der Stream online ist; „Jetzt archivieren“): eine ZIP in `/data/verlauf` mit JSON + CSV je Liste,
  danach geleert (Chat-Verlauf nur geleert), 7 Archive (bis 21). **Archiv laden**: ausgewählte Listen nur zum
  Ansehen – Umschalter „Aktuell | Geladen“ bei Ereignisspeicher, Stream-Protokoll und Alert-Verlauf, „mehr laden“
  (je 500); KI-Werkzeug `read_history`
- Sicherung: neue Dateien (`unknown.json`, `verlauf.json`, `sbevents.jsonl`) gehören dazu; ältere Sicherungen
  werden weiterhin übernommen
- Einrichtung und Doku: WebSocket als empfohlener Weg, C#-Skript als Alternative
- Fix: „Verwerfen“ eines neuen Alerts meldete fortlaufend Fehler in der Konsole (Positionsrahmen blieb aktiv)
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.6.3 – 2026-12-21 (dev)

Erweiterte Widget-Einstellungen (alles über die `widget.json`, Widgets ohne diese Angaben bleiben unverändert;
Doku: `docs/widgets.md`, KI-Prompt: `docs/ki-prompt-widget.md`):
- **Feldtyp `list`:** verschiebbare Liste (`"layout": "rows"`) oder gleich aufgebaute Kästen (`"cards"`) mit
  Eintragstypen, festen Einträgen (`items`), Hinzufügen/Verdoppeln/Löschen (`add`), Ein/Aus (`toggle`), Kopfzeile aus
  einem Feld (`titleField`), `sortable`, `max`. Verschieben per Griff (Maus und Touch) oder ▲/▼. Wert in `settings`:
  Array `[{ id, type, enabled, values }]`, immer vollständig und geprüft; neue feste Einträge nach einem
  Widget-Update landen hinter ihrem Vorgänger, die Reihenfolge des Nutzers bleibt. In Overlays als Ganzes geerbt
  oder überschrieben; in der Speicherleiste als Kurzform („12 Einträge, 9 an“)
- **`showIf`:** Felder nur bei Bedarf zeigen (auch in Listeneinträgen); Werte bleiben erhalten, leere Gruppen
  verschwinden, im Overlay zählt der wirksame Wert
- **Medien-Feld `accept`** (image, video, audio, html, css); ein unpassender oder fehlender Wert bleibt sichtbar
  („passt nicht“ / „Datei fehlt“) statt still gelöscht zu werden
- **CSS-Dateien** in den Medien (für Widgets; in Alerts nicht wählbar/abspielbar), über die KI-Schnittstelle als
  Text lesbar und schreibbar
- **Feldtyp `event`:** Ereignis-Auswahl mit Suche und freier Eingabe (Ereignisbibliothek, Stream-Protokoll,
  Alert-Namen). Gewählte Streamer.bot-Ereignisse werden wie `"streamerbot"` behandelt – abonniert, live und im
  Rückblick, auch in Listen und Overlay-Überschreibungen, nach dem Speichern ohne Neustart; ihre Quelle gilt als
  benötigt. Unbekannte Namen werden nicht abonniert („Ereignis unbekannt“)
- **`help`:** Knopf „ℹ️ Anleitung“ öffnet eine Datei aus dem Widget-Ordner; **`minServer`:** Hinweis beim Hochladen
  und beim Widget, wenn der Server zu alt ist
- **Medien in Widget-Einstellungen** (auch in Listen und Overlay-Überschreibungen) gelten als benutzt (Medien-Tab,
  `list_media`), ziehen beim Umbenennen mit; beim Löschen nennt der Dialog die Fundstellen, der Wert bleibt stehen
- KI-Schnittstelle: `get_widget`, `update_widget_settings` und Overlay-Werkzeuge nennen das Listenformat
- Fix: „Verwerfen“ im Widget-Editor meldete einen Fehler in der Konsole und setzte die Vorschau nicht zurück
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.6.2 – 2026-12-21 (dev)

- **Sicherung** (Verwaltung → Einrichtung → Sicherung):
  - **Herunterladen** als ZIP mit Auswahl: Einstellungen, Medien, eigene Widgets, Ereignisspeicher; optional
    „Ohne Zugangsdaten“ (Hinweis, wenn Zugangsdaten enthalten sind); oder „Auf dem Server ablegen“
  - **Zurückspielen:** ZIP hochladen (mit Fortschritt, auch große Dateien), Übersicht mit Version, Datum und
    Anzahlen (Sicherung ↔ aktuell), Teile wählen, **Ersetzen** oder **Ergänzen**; vorher wird der komplette aktuelle
    Stand gesichert, **„Rückgängig machen“** holt ihn zurück; danach startet der Server kurz neu
  - Ältere Sicherungen werden automatisch übernommen, Sicherungen einer neueren Version abgelehnt
  - Ohne Zugangsdaten gesichert → beim Zurückspielen bleiben die aktuellen Zugangsdaten erhalten
  - **Automatische Sicherung** nach Zeitplan in `/data/sicherungen` (Standard: täglich 04:00, Einstellungen +
    Widgets, die letzten 7 behalten; einstellbar: täglich/wöchentlich, Uhrzeit, Anzahl, mit Medien), Liste mit
    Herunterladen / Zurückspielen / Löschen
  - Nur für den Admin – nicht über die KI-Schnittstelle und nicht in Webansichten
- Der Server läuft jetzt unter einem kleinen Wächter-Prozess, der ihn nach dem Zurückspielen neu startet
  (Docker-Stopp und Rechte wie bisher)
- Neue Umgebungsvariable `BACKUP_UPLOAD_MAX_MB` (Standard 20480)
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.6.1 – 2026-12-21 (dev)

- Streamer.bot: **Quellen** auswählen (Twitch, YouTube, Kick, OBS, Integrationen …) – nicht angehakte werden vollständig
  ignoriert (keine Abos, kein Speicher, keine Bibliothek, keine Infos, nicht im Alert-Editor); benötigte sind grau;
  neue Quelle = eine Info; nach dem Update ist angehakt, was benutzt wird
- Widgets: **Streamer.bot-Ereignisse** – in `widget.json` unter `"streamerbot"` anmelden (automatisch abonniert),
  live per `AlertServer.on('streamerbot', …)`, Rückblick per `AlertServer.streamerbot.events({ type, limit })`
- Fix: Ereignisliste (Verwaltung → Streamer.bot) klappte sich alle paar Sekunden wieder auf; jetzt wird sie nur bei
  echten Änderungen neu aufgebaut und merkt sich auf-/zugeklappte Gruppen (auch nach Neuladen); Bibliothek ebenso
- Doku-Abgleich vor dem Build: keine Änderungen (Streamer.bot-Doku dc78228, `@streamerbot/client` 2.0.2)

## 0.6.0 – 2026-12-21 (dev)

- **Freigaben** (Verwaltung → Freigaben): nur freigegebene Absender dürfen Aktionen auslösen (`/alert`, `/event`,
  `/skip`, `/clear`, Widget starten/stoppen, Stream-Protokoll zurücksetzen); Anschauen bleibt offen
  - Freigabe per **System (IP)** oder **Schlüssel** (`&key=…`, Header `X-Alert-Key`, `AlertKey` im C#-Skript)
  - Liste unbekannter Absender mit „Dauerhaft freigeben“ / „Ignorieren“, Freigaben mit „zuletzt gesehen“ und Widerrufen
  - Sperre nach dem Update **aus** (Absender werden gesammelt, Hinweis oben), bei Neuinstallation an
  - „Link für Streamer.bot“ wahlweise mit Schlüssel
- **Streamer.bot zentral** (Verwaltung → Streamer.bot): Verbindung (aus „Chat“ umgezogen), alle Ereignisse einzeln
  auswählbar, benötigte (Chat, Webansichten, Alerts) automatisch abonniert, **Ereignisspeicher** (2000),
  **Ereignisbibliothek** (je Art Aufbau + Variablen, „Doku“/„gesehen“, Beispielwerte), **Konsole** (Status, Aktionen
  auflisten/auslösen, Credits abrufen/Testdaten/zurücksetzen)
- **Alerts per WebSocket:** Auslöser Link / WebSocket / beides; Ereignis wählen, **Filter** über Variablen (=, ≠,
  enthält, beginnt mit, >, ≥, <, ≤, leer, nicht leer; UND/ODER; „alles außer“), Variablen der Bibliothek im Editor,
  **„Mit Beispiel testen“** (letztes Ereignis oder Beispielwerte, inkl. Filterprüfung)
- **Warnungen** (Überschneidende Filter, mehrere Alerts auf ein Ereignis, doppelt per Link + WebSocket) – Knopf oben in
  der Verwaltung bis zur Bestätigung, 2 s auf den Webansichten
- **Ereignis-Infos** bei neuen/geänderten Ereignissen – „Alert anlegen“ bzw. betroffene Alerts mit übernommenen
  Änderungen öffnen; Speichern bestätigt
- Widgets: `AlertServer.credits()` (Credits von Streamer.bot, z. B. für einen Abspann)
- KI-Zugriff: Alert-Felder `source`, `wsEvent`, `filter`; Werkzeuge `list_sb_events`, `get_credits`
- Doku-Abgleich: `tools/update-sb-docs.js` (Streamer.bot-Doku Stand dc78228, `@streamerbot/client` 2.0.2:
  464 Ereignisse, 102 mit Variablen)

## 0.5.1 – 2026-12-21 (dev)

- Alerts: **„Link für Streamer.bot“** im Alert-Editor mit Knopf „Kopieren“ – fertige Fetch-URL mit allen Platzhaltern
  aus Text-Vorlage und HTML-Parametern (`{bits}` → `&bits=%bits%`, `{user}` → `&user=%userName%`), aktualisiert sich
  beim Tippen; Hinweis, dass das C#-Skript dagegen alle Variablen schickt
- Einrichtung: **Adresse dieses Servers** einstellbar (bei der ersten Anmeldung aus dem Browser übernommen); gilt für
  alle angezeigten Links (Alerts, Overlays, Widgets, Webansichten, Chat) und die C#-Downloads

## 0.5.0 – 2026-12-20 (dev)

- **Webansichten** (Monitoring → Webansichten): frei zusammengestellte Seiten z. B. fürs Tablet am Tisch, Link
  `/ansicht/<name>`; Funktion oben auf der Seite einschaltbar (aus = alles gesperrt, nichts läuft mit)
  - Breite fest, Höhe fest oder dynamisch; auf dem Gerät immer ganz ins Fenster eingepasst (ohne Scrollbalken)
  - Elemente: Chat (Verlauf, Uhrzeit, Chat-Ereignisse, gelöschte durchgestrichen), Ereignisliste (Follow, Sub/Resub,
    Gift-Subs, Raid, Bits, First Words, Hype-Train, Alerts), Warteschlange (Zahl oder Liste), Twitch-Infos (Zuschauer,
    Laufzeit, neue Follower/Subs/Bits in diesem Stream), Uhr, Overlay, Widget, Bild, Hintergrund, Text, Knopf
  - **Blinken bei Neuem** (Rahmen, Hintergrund oder ganze Ansicht; Farben, Intervall, Dauer; Ausnahmen für Bots,
    eigene Nachrichten, `!`-Befehle, Nutzer, Ereignisarten) und optional **Ping** (4 eingebaute oder Datei)
  - **Knöpfe**: Streamer.bot-Aktion (Liste von Streamer.bot) oder Alert-Server-Funktion (Pause, Überspringen,
    letzten Alert wiederholen, Widget starten/stoppen, Chat leeren), optional mit Sicherheitsabfrage
  - Alerts pro Ansicht: keine / nur ausgewählte / alle (außer …), Ton standardmäßig aus
  - Zugriff frei oder geschützt: Admin-Passwort, eigenes Passwort der Ansicht oder **freigegebenes Gerät**
    (Anfrage mit Code, Freigabe für eine oder alle Ansichten, widerrufbar); Anmeldung 30 Tage, nie für die Verwaltung;
    Knöpfe nur in geschützten Ansichten
  - Editor mit Vorschau in Originalgröße; KI-Zugriff: `list_views`, `get_view`, `create_view`, `update_view`,
    `set_views_enabled`, `delete_view`; Doku: docs/webansichten.md
  - Eingebettete Overlays, Widgets und die Alert-Ebene teilen sich eine Verbindung der Ansicht
- **Menüleiste**: Inhalte (Alerts, Medien, Overlays, Widgets) als Reiter, dazu die Menüs „📊 Monitoring“
  (Warteschlange & Verlauf, Webansichten) und „⚙ Verwaltung“ (Chat, Aussehen, KI-Zugriff, Einrichtung);
  Klick auf die Statusanzeige öffnet Warteschlange & Verlauf
- **Einrasten** beim Positionieren (Alerts, Overlays, Widgets, Webansichten) an Rändern, Mitte und anderen Objekten,
  mit Hilfslinien; Alt = frei
## 0.4.5 – 2026-12-20 (dev)

- Chat: **Chat-Ereignisse** – Zuschauer-Serie (Watch Streak), neues Abo, Resub, Ankündigung, neues Bits-Abzeichen,
  Kanalpunkte mit Text und Cheers erscheinen mit einer **Kopfzeile** über der Nachricht des Zuschauers
- Chat: je Ereignis „Kopfzeile + Nachricht“ / „nur die Nachricht“ / „ausblenden“, deutscher Text der Kopfzeile
  frei änderbar (Original-Text von Twitch mit Beispieldaten in der Beschreibung), Farbe, Ankündigungen in Twitch-Farbe
- Chat: Kanalpunkte mit Text werden mit der zugehörigen Chat-Nachricht zusammengeführt (nicht doppelt)
- Chat: Cheermotes („Cheer100“) als Bild, wenn Streamer.bot sie mitschickt
- Chat: Test in der Verwaltung mit Auswahl der Art (normale Nachricht oder Ereignis)
- Widgets: Einstellungen lassen sich mit `"group"` in **ausklappbare Abschnitte** gliedern; die Chat-Einstellungen
  sind jetzt in sieben Gruppen sortiert (zuletzt geöffnete bleiben offen); bis zu 120 Felder pro Widget
## 0.4.4 – 2026-12-19 (dev)

- Alerts: **Zusätzlicher Sound** – Ton-Datei(en) laufen gleichzeitig zum Medium (Video, Bild, HTML oder nur Text),
  mehrere angehakt = zufällige Auswahl, eigene Lautstärke
- Alerts: **Originalton stumm** für Video und HTML (z. B. wenn nur der zusätzliche Sound zu hören sein soll)
- Alerts: Die Verwaltung zeigt die Länge von Medium und Sound und fragt bei mehr als 2 Sekunden Unterschied,
  ob der Alert mit dem Medium oder mit dem Sound endet; bei höchstens 2 Sekunden zählt immer das Längere
- Alerts: Beim **Auswählen eines Alerts** zeigt die Vorschau ihn sofort zum Positionieren an (wie „In der Vorschau
  anzeigen & positionieren“) – vorher blieb der zuvor gewählte Alert stehen, und man stellte Werte am falschen ein
- KI-Zugriff: Alert-Felder `sounds`, `soundVolume`, `mediaMuted`, `endWith`
- Fix: Alert ohne Dauer-Angabe (z. B. über den KI-Zugriff angelegt) bekam 0,5 s statt der Standarddauer
## 0.4.3 – 2026-12-18 (dev, beta)

- Chat: Umbrochene Zeilen beginnen wieder **am linken Rand** des Widgets (Text läuft direkt hinter „Name:“ weiter);
  der Einzug hinter dem Namen aus 0.4.2 ist jetzt eine Option („Umbrochene Zeilen beginnen: eingerückt hinter dem Namen“)

## 0.4.2 – 2026-12-18 (dev)

- Chat: Einstellung „Nachrichten im Bereich angeheftet“ (automatisch / oben / unten) – z. B. neue Nachrichten unten,
  der Chat füllt sich aber von oben; verschwindet die älteste, rutscht der Rest weich nach (auch bei gelöschten Nachrichten)
- Chat: lange Nachrichten brechen mit hängendem Einzug um – Folgezeilen beginnen bündig hinter „Name:“ statt am linken Rand
  (GIFs stehen in derselben Spalte; „Nachricht unter dem Namen“ bleibt als Alternative für schmale Chats)

## 0.4.1 – 2026-12-18 (dev)

- **Overlays: Einstellungen werden vom Widget geerbt** – auch spätere Änderungen am Widget wirken in allen Overlays.
  Pro Instanz lässt sich jedes Feld einzeln überschreiben („Überschreiben“ / „↺ Widget-Wert“, aufklappbare Liste);
  gespeichert werden nur die Abweichungen. Bestehende Overlays: gleiche Werte wie das Widget werden geerbt, abweichende bleiben überschrieben
- KI-Zugriff: `update_overlay_widget` mit `inherit` (Felder wieder erben); `settings` überschreibt einzelne Felder
- **Behoben:** Verwaltung → Chat → „Letzte Rohdaten“: aufgeklappte Einträge klappten nach wenigen Sekunden wieder zu
  (die Liste wird jetzt nur bei neuen Ereignissen neu aufgebaut, geöffnete Einträge bleiben offen)

## 0.4.0 – 2026-12-18 (dev)

- **Overlays:** mehrere Widgets zu einer OBS-Browserquelle zusammenstellen – `/overlay` (Overlay „standard“) und
  `/overlay/<name>`, z. B. eins pro Szene
  - jede Widget-Instanz mit eigenen Einstellungen, eigener Position, Ebene und Reihenfolge; dasselbe Widget mehrfach möglich
  - Alerts pro Overlay an/aus (Overlays ohne Alerts zählen nicht für die Warteschlange)
  - neuer Tab „Overlays“: Vorschau des ganzen Overlays, Instanz per Klick wählen, verschieben, skalieren, einstellen
  - Update von 0.3: das bisherige Haupt-Overlay wird zum Overlay „standard“ (gleiche Adresse `/overlay`)
- **Widget-Profile entfernt:** Widgets haben Standard-Einstellungen und eine Standard-Position (Einzelansicht
  `/widget/<id>/view`, Vorlage für neue Instanzen); das aktive Profil wurde zum Standard
- KI-Zugriff: Werkzeuge für Overlays (`list_overlays`, `get_overlay`, `create_overlay`, `add_overlay_widget`,
  `update_overlay_widget`, `update_overlay`, `remove_overlay_widget`, `delete_overlay`) statt Profil-Werkzeugen
- Positionsrahmen: kleinere Rahmen liegen oben, Auswahl per Klick
- Chat: **Twitch-GIFs** (z. B. von T2/T3-Subs) werden angezeigt – im Chat und im Widget „Chat-GIFs“ (Format neuerer Streamer.bot-Versionen: `parts` mit `type: gif`); Erstnachrichten und Kanal-ID werden auch aus `meta`/`broadcaster` erkannt
- Chat: Text-Platzhalter von Twitch-GIFs („[… GIF by …]“) lassen sich ausblenden (Standard); Nachrichten nur mit GIF verschwinden dann ganz
- **Behoben:** Chat verband sich nicht neu, wenn Streamer.bot beim Start des Servers noch nicht lief oder nicht erreichbar war

### Aus 0.3.1 (nicht separat gebaut)


- Verwaltung: **eine Speicherleiste pro Seite** statt einzelner Speichern-Knöpfe – unter der Vorschau bzw. unten rechts
  angeheftet, immer sichtbar, listet alle Änderungen (alt → neu), aktiv nur bei Änderungen, mit „Verwerfen“ und Strg+S;
  gilt für Alerts, Overlays, Widgets, Chat, Aussehen und KI-Zugriff (Stufe/Live werden jetzt erst beim Speichern übernommen)
- Nachfrage beim Wechseln von Seite, Alert, Widget oder Profil mit ungespeicherten Änderungen
- Chat: „!Befehle ausblenden“ mit Auswahl – *nur reine Befehle* (Standard, z. B. `!lurk`; `!so @name Danke` bleibt sichtbar),
  *immer* (jede Nachricht, die mit einem Befehl beginnt) oder *nie*

## 0.3.0 – 2026-12-18 (dev)

- **Chat-Overlay:** Der Server verbindet sich mit dem WebSocket-Server von Streamer.bot (mit Passwort-Anmeldung,
  automatischem Neuverbinden) und verteilt den Twitch-Chat an alle Overlays; Verlauf für neu eingeblendete Quellen
  - Eingebautes Widget **„Chat“** mit 45 Einstellungen: Anzeigezeit, Anzahl, Richtung, Ausrichtung, Bereichsgröße,
    Schrift (inkl. Google Fonts), Namen, Abzeichen einzeln (Broadcaster, Mod, VIP, Sub, andere), Twitch-/7TV-/BTTV-/FFZ-Emotes,
    animiert ja/nein, GIFs, Filter (Bots, `!`-Befehle, Nutzer, Wörter), Box-Hintergrund, Animation, Hervorhebung
  - Eingebautes Widget **„Chat-GIFs“**: GIFs (z. B. von T2/T3-Subs) separat, frei positioniert, mit eigener Anzeigezeit
  - Gelöschte Nachrichten, Timeouts, Bans und `/clear` werden sofort entfernt
  - Tab **„Chat“** in der Verwaltung: Verbindung, Status, Emote-Übersicht, Testnachrichten, Rohdaten zur Fehlersuche
- **Widget-Profile:** mehrere Einstellungs-Sätze (Einstellungen + Position) pro Widget, eigene Browserquelle je Profil
  (`/widget/<id>/view?profil=<name>`), Umschalten des Haupt-Overlays per `/widget/<id>/profil?name=<name>`
- **Eingebaute Widgets** kommen direkt aus dem Image (nach Updates immer aktuell); `widget.json` kennt `alwaysOn`,
  `showInMain` und `layout`
- Positionsrahmen umfasst bei Widgets den markierten Bereich (`data-layout-box`) statt der ganzen Fläche
- Widget-Vorschau übernimmt Änderungen an den Einstellungen sofort
- SDK: Ereignisse `chat` und `chat-delete`, `AlertServer.chat.history()`
- KI-Zugriff: Werkzeuge `get_chat`, `create_widget_profile`, `delete_widget_profile`, Profile bei Einstellungen/Position
- Doku: `docs/chat.md`, Profile und Chat in `docs/widgets.md` und im KI-Prompt

## 0.2.0 – 2026-12-18 (dev)

- **KI-Zugriff (MCP):** Model-Context-Protocol-Schnittstelle unter `/mcp` (Streamable HTTP) für Claude Code,
  Claude Desktop, Cursor, VS Code, LM Studio u. a. im Heimnetz
  - Stufen *Aus*, *Lesen*, *Anlegen*, *Bearbeiten*, *Bearbeiten + Löschen*, Live-Aktionen separat
  - 34 Werkzeuge für Alerts, Medien (inkl. HTML-Dateien und Uploads), Widgets (inkl. komplett neu anlegen),
    CSS, Stream-Protokoll, Warteschlange und Live-Aktionen
  - Doku als MCP-Ressourcen direkt vom Server, Prompts „HTML-Alert bauen“, „Widget bauen“, „Alert einrichten“
  - Zugangsschlüssel (neu erzeugbar), Origin-Prüfung, Sperre nach Fehlversuchen
  - Automatische Sicherung vor jeder Änderung mit „Wiederherstellen“, Protokoll aller Aktionen
  - Claude-Desktop-Erweiterung (`.mcpb`) und Brücke (`alert-server-mcp-bridge.js`) zum Herunterladen
  - Neuer Tab „KI-Zugriff“ in der Verwaltung, Anleitung `docs/mcp.md`
- Build: GitHub Actions auf aktuelle Versionen (Node 24) angehoben

## 0.1.2 – 2026-12-18 (dev)

- Vorschau: Knöpfe **Pause/Weiter** und **Ton an/Stumm** (Alerts und Widgets)
- „Vorschau (nur hier)“ spielt einmal mit Ton; „In der Vorschau anzeigen & positionieren“ läuft endlos und stumm
  und hält beim ersten Durchgang zur Hälfte an (Video, Sound und HTML-Alerts)
- Widget-Vorschau zum Positionieren startet stumm
- Verwaltung: Kopfleiste und Reiter bleiben beim Scrollen oben fixiert; die große Vorschau liegt darunter
- Streamer.bot: Hinweis auf die nötige Referenz `System.dll` (Fehler CS0234) in `SendAlert.cs`, `SendEvent.cs`, Einrichtung und README
- **Behoben:** Nach einem Update lief in OBS weiter das alte Overlay-Script (die Verbindung stellt sich automatisch
  wieder her, die Seite lädt aber nicht neu) – dadurch wurden z. B. Position und Größe ignoriert. Overlay und
  Verwaltung laden sich jetzt bei einer neuen Server-Version selbst neu.

## 0.1.1 – 2026-12-17 (dev)

- **Position und Größe per Maus:** Medium und Text jedes Alerts sowie jedes Widget lassen sich in der Vorschau
  auf der 1920 × 1080-Leinwand verschieben und skalieren (vier Eckgriffe, Mausrad, Einrasten in der Mitte,
  Zahlenfelder, große Vorschau)
- **HTML-Alerts:** HTML-Dateien unter *Medien* hochladen und im Alert wie ein Video anhaken; Werte über
  „HTML-Parameter“ (z. B. `name={user}&count={count}`) oder das SDK (`AlertServer.vars`); Ende automatisch am
  Video-Ende oder per `AlertServer.done()`; Warnung bei großen HTML-Dateien mit eingebettetem Video
- **Alle Zeitangaben in Sekunden:** Alert-Dauer, `fadeOut` in `widget.json` (statt `stopDelay`) und die
  Umgebungsvariablen `DEFAULT_DURATION_S`, `GAP_S`, `MAX_ALERT_S`, `QUEUE_MAX_AGE_S`; bestehende Alerts werden
  automatisch umgerechnet (alerts.json Format 2)
- Standard-Layout: Medien dürfen die volle Leinwand nutzen, Text standardmäßig unten (eine unveränderte
  `custom.css`-Vorlage wird automatisch auf die neue Version gebracht)

## 0.1.0 – 2026-12-17 (dev)

Erste Version als Docker-Image.

**Alerts**
- Alert-Server mit Warteschlange, OBS-Overlay (eine Browserquelle) und Server-Sent Events
- Verwaltung mit Passwortschutz: Alerts, Medien-Upload, Warteschlange und Verlauf, CSS-Editor, Einrichtungshilfe
- Text-Vorlagen mit Variablen aus Streamer.bot, Anzeige der zuletzt empfangenen Variablen
- Unbekannte Alert-Namen werden zum Anlegen angeboten
- Test als Vorschau oder live an OBS
- Zufällige Medienauswahl, Pause-Schalter, Alerts einzeln aktivierbar
- Streamer.bot-Code (`SendAlert.cs`), der alle Trigger-Variablen überträgt

**Widgets und Ereignisse**
- Widgets: eigene HTML/JS-Overlays in den Ebenen *Hintergrund* und *Dauerhaft*, unter den Alerts, parallel laufend
- Steuerung per URL (`/widget/<id>/start|stop|toggle`, Startdaten als Parameter), eigene Ansicht `/widget/<id>/view`
- Einstellungsfelder aus `widget.json`, die sofort wirken; ZIP-Upload, Vorschau und Test-Ereignisse in der Verwaltung
- Widget-SDK (`/widget-sdk.js`): Startdaten, Ereignisse, Alerts, Speicher, Stream-Protokoll, `done()`
- Ereignisse ohne Anzeige über `/event` und `SendEvent.cs` (z. B. *First Words* für alle Chatter)
- Stream-Protokoll aller Alerts und Ereignisse, Abfrage über `/session/events`, Zurücksetzen über `/session/reset`
- Drei Beispiel-Widgets (Countdown, Rahmen, Ereignis-Monitor)
- Dokumentation: Anforderungen je Overlay-Typ, Widget-Anleitung und KI-Prompt zum Bauen eigener Widgets

**Betrieb**
- Alle Benutzerdaten unter `/data` (persistent), PUID/PGID, Datenformat mit Versionsnummer
- Netzwerkfilter `ALLOWED_NETWORKS` (Standard: nur private Netze)
- Öffentliches Image mit den Tags `dev`, `beta`, `latest` und fester Version; Build nur bei Versions-Tags,
  Freigabe als `beta`/`latest` ohne neuen Build
- Unraid-Template, Lizenz MIT
