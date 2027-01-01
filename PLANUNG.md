# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
   Vor jedem Build: Streamer.bot-Doku abgleichen (`tools/update-sb-docs.js`, siehe Kopf der Datei) – Änderungen ins CHANGELOG.
   Bei Änderungen an `windows/` oder neuem Node.js: `windowsSetup` in package.json erhöhen (Hinweis auf das neue Setup)
   und vorab mit einem Push auf `windows-test` prüfen.
   Und `npm run check` (u. a. `tools/check-ps1.js`: keine „ “ in PowerShell-Texten, keine stderr-Umleitung bei 'Stop', BOM, CRLF).
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.
5. **Immer mitdenken:** Bei jeder Änderung prüfen, ob **Docker/Unraid** und die **Windows-Installation** betroffen sind
   (neue Einstellungen/Umgebungsvariablen, neue Dateien in `/data`, Start-Voraussetzungen, Ports, Node-Version) –
   Setup (`windows/`), Unraid-Vorlage und Doku im selben Schritt anpassen.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.8.4

## Geplant (noch nicht umgesetzt)

### Gift-Bomb: echte Abos erkennen (Ereignisliste)

- Echte `Twitch.GiftSub` aus einer Gift-Bomb haben weder `fromSubBomb` noch `fromGiftBomb`, sondern `fromCommunitySubGift: true`
  (dazu `communityGiftId` = id der GiftBomb, `communitySubGiftCount`). Dadurch bekommt jeder Beschenkte eine eigene Zeile.
- `app/lib/feed.js`: `fromCommunitySubGift` zusätzlich prüfen, in `fromBomb()` und bei den Alert-Variablen in `onAlert()`.
  Zähler unverändert (jedes Abo zählt), einzeln verschenkte Abos behalten ihre Zeile.
- Mit echten Daten geprüft (2 Bombs zu je 5 Abos, 1 einzelnes Abo): bisher 13 Zeilen, mit der Änderung 3, Zähler weiter 11.

### Neue Standard-Widgets für neue Server

- Mitgeliefert unter `examples/widgets/`: **Intro** 1.2.1 (Countdown mit Lied), **Credits** 3.3.1 (Abspann), **Rahmen-Studio** 1.0.1.
  `countdown`, `rahmen` und `ereignis-monitor` bleiben.
- Nur beim allerersten Start eines neuen Servers; bestehende Server bleiben unverändert (dort als ZIP hochladen).
- `app/lib/widgets.js`, `installExamples()`: Lieder aus dem Ordner `musik` eines Beispiels auch in die Medien legen (Hauptordner),
  vorhandene Dateien bleiben. Nur diese Stelle übernehmen – die gelieferte Datei ist von 0.8.1, ohne Medien-Ordner.
- Intro und Credits kommen ins Overlay „standard“, sichtbar erst nach dem Start. Rahmen-Studio wird nicht automatisch eingefügt.
- Doku: `docs/widgets.md` (sechs Beispiele), Lizenzhinweis für die Lieder. Docker und Windows liefern `examples/` schon mit,
  kein neues Windows-Setup; Download rund 8 MB größer.
- Auf einem frischen Testserver (0.8.3 mit dieser Änderung) geprüft: Installation, Start und Anzeige ohne Fehler.
- Lieder: mit Suno Pro erstellt (bestätigt), dürfen mit ausgeliefert werden. Eigener Lizenzhinweis, nicht MIT (Wortlaut abstimmen).

### Vorschlag, noch nicht bestätigt: Beispiele bei Updates nachliefern

- Neue Beispiel-Widgets kommen nach einem Update auch auf bestehende Server, aber in kein Overlay. Ersetzt oben „nur beim
  allerersten Start“. Gelöschte Beispiele kommen nicht wieder.
- Mitgelieferte Widgets, deren Dateien der Nutzer nicht geändert hat, werden aktualisiert; gespeicherte Einstellungen bleiben.
  Erkennung über Prüfsummen der Dateien, auch für die drei alten Beispiele (frühere Stände aus git).
- Geänderte oder selbst hochgeladene Widgets mit gleichem Namen bleiben, mit Hinweis und Knopf „Neue Fassung übernehmen“.

### Vorschlag, noch nicht bestätigt: „Neu in dieser Version“ in der Verwaltung

- Nach einem Update einmalig ein kleines Fenster mit wenigen kurzen Punkten, dazu neue/aktualisierte/ausgelassene Beispiele und
  Link zum Release auf GitHub. Bei übersprungenen Versionen alle Punkte seit der alten. Später über die Versionsnummer abrufbar.
- Nicht auf neuen Servern. Texte je Version in einer mitgelieferten Datei (kein Internet nötig); `npm run check` verlangt einen Eintrag.

## Später möglich

- Windows-Setup signieren (SignPath Foundation, kostenlos für Open Source, Antrag nötig) und über winget anbieten

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
- 0.6.4: „Neu von Streamer.bot“ mit echten Ereignissen; Archiv nach „Stream offline“ (30 min) beim echten Streamende
- 0.6.4: Pause/Ton aus mit dem echten Credits-Widget in der Vorschau
- 0.8.2: Setup.exe am eigenen PC (alte Installation übernehmen, SmartScreen, Virenscanner, Symbol neben der Uhr, zweiter PC/Tablet,
  Neustart des PCs)
- 0.7.8: Ereignisliste mit echten Twitch-Ereignissen (Zusammenführen C#-Alert + Ereignis, Systemnachrichten)
- 0.7.1: Positionieren in echten Overlays (Chat größer ziehen, Medien mit Schloss, Warnung über 100 %); Leinwand
  ≠ 1920 × 1080 mit passender OBS-Browserquelle; das Credits-Widget ggf. um `"size"` ergänzen
- 0.8.0: Spenden in der Ereignisliste mit echten Daten, sobald ein Spendendienst genutzt wird (Betrag, Name, Nachricht)
- 0.8.1: Gift-Bomb steht mit echten Daten als eine Zeile in der Ereignisliste (bis 0.8.3 nicht: Kennzeichen fehlt,
  siehe „Geplant“)
- 0.8.3: eigene Medien in Ordner sortieren (Ziehen, ganzer Ordner hochladen), danach Alerts, Overlays und HTML-Alerts mit festem
  Videonamen in OBS ansehen
