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

## Nächste Version: 0.7.6

## Geplant (noch nicht umgesetzt)

- **Alert-Ziele:** steuern, welche Overlays welche Alerts zeigen
  - **Ziele verwalten im Tab Alerts** (Quelle der Alerts): frei benannte Ziele anlegen, umbenennen, löschen;
    `Standard` gibt es immer (nicht löschbar). Umbenennen zieht Alerts, Overlays und Webansichten mit; beim Löschen
    vorher anzeigen, wo das Ziel verwendet wird
  - **Alert:** ein oder mehrere Ziele (Häkchen) oder **„alle“** (dann auch künftig angelegte Ziele); neue Alerts mit
    `Standard` vorbelegt, abwählbar. Ohne Ziel: Hinweis im Editor (Alert erscheint nirgends)
  - **Overlay:** statt „Alerts in diesem Overlay anzeigen“ die Auswahl „Zeigt Alerts für“: ein oder mehrere Ziele oder
    **„alle“** (auch künftige); `Standard` vorbelegt, abwählbar; ohne Ziel keine Alerts
  - **Webansichten** mit Alert-Ebene: dieselbe Auswahl (Standard vorbelegt, „alle“ möglich)
  - **Kein Ziel per Link/C#:** abgearbeitet wird genau wie im Alert eingestellt; für ein anderes Ziel einen zweiten
    Alert anlegen
  - **Gemeinsame Warteschlange** wie bisher (nacheinander, auch bei verschiedenen Zielen)
  - Ist für keines der Ziele eines Alerts ein Overlay verbunden: Alert überspringen (nicht blockieren), Hinweis im
    Verlauf
  - **Widgets**, die auf Alerts reagieren, bekommen weiterhin alle Alerts (eigene Einstellungen im Widget);
    Stream-Protokoll unverändert
  - Übernahme: alle Alerts → `Standard`; Overlays mit eingeschalteten Alerts → `Standard`, ausgeschaltet → keins;
    Webansichten mit Alerts → `Standard`
  - KI-Werkzeuge (MCP), Sicherung, Doku

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
- 0.6.4: „Neu von Streamer.bot“ mit echten Ereignissen; Archiv nach „Stream offline“ (30 min) beim echten Streamende
- 0.6.4: Pause/Ton aus mit dem echten Credits-Widget in der Vorschau
- 0.7.0: Windows-Installer auf einem echten Windows-PC (Installation, Firewall, Aufgabe, Verknüpfungen, Update, Rückfall, Deinstallieren)
- 0.7.1: Positionieren in echten Overlays (Chat größer ziehen, Medien mit Schloss, Warnung über 100 %); Leinwand
  ≠ 1920 × 1080 mit passender OBS-Browserquelle; das Credits-Widget ggf. um `"size"` ergänzen
