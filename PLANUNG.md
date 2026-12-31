# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
   Vor jedem Build: Streamer.bot-Doku abgleichen (`tools/update-sb-docs.js`, siehe Kopf der Datei) – Änderungen ins CHANGELOG.
   Und `npm run check` (u. a. `tools/check-ps1.js`: keine „ “ in PowerShell-Texten, keine stderr-Umleitung bei 'Stop', BOM, CRLF).
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.
5. **Immer mitdenken:** Bei jeder Änderung prüfen, ob **Docker/Unraid** und die **Windows-Installation** betroffen sind
   (neue Einstellungen/Umgebungsvariablen, neue Dateien in `/data`, Start-Voraussetzungen, Ports, Node-Version) –
   Installer (`windows/`), Unraid-Vorlage und Doku im selben Schritt anpassen.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.8.2

## Geplant (noch nicht umgesetzt)

- **Windows: Setup.exe statt Installations-Skript** (Inno Setup, ohne Signatur, möglichst unauffällig für Virenscanner):
  - Alles enthalten, nichts wird nachgeladen; Node.js als Originaldatei, Server als lesbarer Code; keine gepackte exe,
    kein PowerShell „Bypass“. GitHub baut sie bei **jeder** Version mit und hängt sie samt SHA256 an das Release
  - Deutsch und Englisch, je nach Windows-Sprache
  - Start: **nach der Anmeldung** (Standard, Benutzerinstallation ohne Adminrechte) oder **mit Windows** (einmal
    Adminrechte, Programmordner nur für Admins beschreibbar, Dienstkonto mit weniger Rechten als SYSTEM)
  - Häkchen „Zugriff von anderen Geräten erlauben“ (Firewall, nur Netzwerkprofil „Privat“; einmal Adminrechte)
  - **Tray-Symbol als Option:** Verwaltung öffnen, Status, Neu starten, Beenden, Update-Hinweis. Eigene kleine exe,
    Quelltext im Repo. Mit Tray läuft der Server unsichtbar, ohne Tray in einem minimierten Fenster. Fehlt die Tray-exe
    (z. B. vom Virenscanner entfernt), bleibt der Start übers Startmenü möglich und die Verwaltung weist darauf hin.
    Offen: vorausgewählt oder nicht?
  - Hinweisseite im Setup: kostenlos, Open Source (MIT), mit KI entwickelt, nicht signiert – und was klemmen kann:
    SmartScreen, Virenscanner, Smart App Control, Firewall, belegter Port. Dasselbe auf Release-Seite, README und in der
    Windows-Anleitung (die SmartScreen-Warnung kommt, **bevor** sich das Setup öffnet)
  - Vorhandene Installation (`C:\AlertServer`) erkennen, ersetzen, Daten und Einstellungen übernehmen
  - Updates wie bisher (Hinweis, Abfrage oder automatisch; tauscht nur Serverdateien). Neues Setup nur nötig, wenn sich
    Node.js oder die Tray-exe ändert – dann sagt der Hinweis das dazu
  - Test: GitHub installiert, startet und deinstalliert das Setup automatisch auf einem echten Windows; Bedienung und
    Virenscanner werden am eigenen PC geprüft
  - Später möglich, ohne Umbau: Signatur (SignPath Foundation), winget

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
- 0.6.4: „Neu von Streamer.bot“ mit echten Ereignissen; Archiv nach „Stream offline“ (30 min) beim echten Streamende
- 0.6.4: Pause/Ton aus mit dem echten Credits-Widget in der Vorschau
- 0.7.0: Windows-Installer auf einem echten Windows-PC (Installation, Firewall, Aufgabe, Verknüpfungen, Update, Rückfall, Deinstallieren)
- 0.7.8: Ereignisliste mit echten Twitch-Ereignissen (Zusammenführen C#-Alert + Ereignis, Systemnachrichten)
- 0.7.1: Positionieren in echten Overlays (Chat größer ziehen, Medien mit Schloss, Warnung über 100 %); Leinwand
  ≠ 1920 × 1080 mit passender OBS-Browserquelle; das Credits-Widget ggf. um `"size"` ergänzen
- 0.8.0: Spenden in der Ereignisliste mit echten Daten, sobald ein Spendendienst genutzt wird (Betrag, Name, Nachricht)
- 0.8.1: Gift-Bomb steht mit echten Daten als eine Zeile in der Ereignisliste (Kennzeichen `fromSubBomb`)
