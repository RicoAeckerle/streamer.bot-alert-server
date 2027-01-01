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
- Vor dem Build mit den Daten aus dem Archiv `verlauf-2026-12-28-0109.zip` prüfen, falls vorhanden (enthält Nutzernamen: nicht ins Repo).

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
