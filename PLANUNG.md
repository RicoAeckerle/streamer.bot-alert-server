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

## Nächste Version: 0.8.3

## Geplant (noch nicht umgesetzt)

### Widgets: Vorschau wechselt nicht mit (Fehler)
- Läuft im Tab *Widgets* eine Vorschau und ein anderes Widget wird in der Liste gewählt, wird die alte Vorschau beendet.
  Die neue startet **nicht** von selbst. Erneuter Klick auf dasselbe Widget ändert nichts.

### Medien: Ordner
**Grundlage**
- Echte Ordner unter `/data/media` bzw. im Windows-Datenordner, Unterordner erlaubt. Selbst angelegte Ordner (Unraid-Freigabe,
  Explorer) erscheinen ebenfalls. Medienname = Pfad, z. B. `Raids/Gross/raid.webm`. Vorhandene Dateien bleiben im Hauptordner.
- Verschieben/Umbenennen (Datei und Ordner) passt alle Verweise an: Alerts (Medien, Sounds), Widget-Einstellungen,
  Overlays und **Webansichten** (fehlen heute auch beim Umbenennen einer Datei).
- Wird eine Datei unter ihrem Pfad nicht gefunden (feste Namen in HTML-Dateien, `video` aus Streamer.bot-Aktionen), sucht der
  Server den Dateinamen in allen Ordnern; gilt nur, wenn es ihn genau einmal gibt.

**Tab Medien**
- Ordner anlegen, umbenennen, auf-/zuklappen; löschen nur, wenn leer. Dateien per Ziehen verschieben oder mehrere per Häkchen
  und „Verschieben nach …“.
- Upload landet im gewählten Ordner bzw. in dem, auf den gezogen wird.
- **Ganze Ordner hochladen** (mit Unterordnern): in die Seite ziehen oder Knopf „Ordner hochladen“. Die Struktur wird unter dem
  Zielordner angelegt, vorhandene Ordner werden zusammengeführt. Nicht unterstützte Dateitypen werden übersprungen und am Ende
  aufgelistet. Bei gleichnamigen Dateien einmal fragen: überschreiben / überspringen, mit „für alle“. Ordnernamen werden wie
  Dateinamen bereinigt (Umlaute, Leerzeichen). Leere Ordner werden nicht angelegt.

**Auswahl** (Alerts: Medien und Sound; Widget-Felder inkl. Listen; „+ Medium“ und Medium tauschen im Overlay; Webansichten)
- Ordner zugeklappt; Ordner mit gewähltem Medium (auch in Unterordnern) offen, mit Anzeige „2 von 14 gewählt“. Suchfeld über alle
  Ordner. Statt der einfachen Auswahllisten ein eigenes Auswahlfenster, `accept`-Filter bleibt.
- **Ganzer Ordner im Alert** (Medien und Sounds): zufällige Datei daraus, inkl. Unterordner und später hinzugefügter Dateien.

**Mitziehen:** MCP (Pfade, Ordner), Mediennutzung, Widget-SDK `media()`, Doku, KI-Prompts, Sicherung mit Unterordnern testen.
Docker/Unraid und Windows: keine neue Einstellung.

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
- 0.8.1: Gift-Bomb steht mit echten Daten als eine Zeile in der Ereignisliste (Kennzeichen `fromSubBomb`)
