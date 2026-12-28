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

## Nächste Version: 0.7.10

## Geplant (noch nicht umgesetzt)

- **Variablen im Alert festlegen:**
  - Bereich „Variablen“: automatisch alle aus Text-Vorlage, HTML-Parametern **und Bedingungen** (markiert, nicht
    entfernbar), dazu von Hand hinzufügen/entfernen
  - Pro Variable der Streamer.bot-Wert, vorbelegt `%name%` (bei `user` `%userName%`), änderbar
  - „Link für Streamer.bot“ wird aus der Liste gebaut; bei geteiltem Link-Namen enthält er die Variablen **aller**
    beteiligten Alerts (in allen derselbe Link)
  - Fehlt eine Variable im Aufruf: wie bisher, die Bedingung gilt als nicht erfüllt (kein zusätzlicher Hinweis)
  - **Auswahl beim Hinzufügen:** durchsuchbare Liste mit allen Variablen des gewählten WebSocket-Ereignisses (aus der
    Ereignisbibliothek: Doku + bei dir gesehen, mit Beispielwert, auch verschachtelte wie `user.name`) bzw. bei
    Link-Alerts den zuletzt mitgeschickten Parametern; freie Eingabe bleibt möglich
  - Je Variable: **„in Text einfügen“** (`{name}` an der Cursorposition) und **„kopieren“** – kein Umweg mehr über eine
    Bedingung
- **Testwerte und Vorschau mit echten Daten:** Reihenfolge je Variable: ausgefülltes Testfeld → Daten des letzten
  Aufrufs dieses Alerts → (WebSocket) letztes Ereignis dieser Art aus dem Ereignisspeicher → leer. Gilt für die
  automatische Vorschau, „In der Vorschau anzeigen & positionieren“, „Vorschau“ und „Live an OBS senden“. Fehler
  beheben: gespeichertes leeres Testfeld überschreibt die echten Daten nicht mehr. Leere Testfelder bleiben leer und
  zeigen den übernommenen Wert grau als Platzhalter; „Letzte Werte übernehmen“ füllt sie auf Wunsch fest
- **Warnungen neu prüfen:** bei jeder Änderung (Alerts, Streamer.bot-Abos, Einstellungen) und alle 5 Minuten; ist die
  Ursache weg, verschwindet die Warnung komplett (kommt wieder, wenn die Ursache wieder auftritt)
  - Überschneidung: Filter schließen sich aus, „sonst“, deaktiviert/gelöscht, Ereignis/Link-Name nicht mehr gleich
  - Mehrere Alerts gespielt: beteiligte Alerts können sich nicht mehr überschneiden
  - Per Link und WebSocket ausgelöst: Alert hat nur noch eine Quelle
  - Ereignis über C#/Link und WebSocket: Ereignis nicht mehr abonniert
  - „Neu von Streamer.bot“ / „Empfangen, aber nicht angelegt“: sofort bei der Änderung statt bis zu 30 s später
  - **Bestätigte Warnungen verschwinden ebenfalls** (keine erledigten Einträge mehr in der Liste)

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
