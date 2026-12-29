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

## Nächste Version: 0.7.13

## Geplant (noch nicht umgesetzt)

- **Ereignisliste: Geld-Ereignisse hervorheben und eigener Text pro Alert:**
  - „Geld“: Sub, Resub, Gift-Sub, Gift-Bomb, Bits, Twitch-Charity-Spende, YouTube Super Chat/Super Sticker/
    Mitgliedschaften, Kick-Subs/Gifts und Spenden der Spendendienste in Streamer.bot (StreamElements, Streamlabs,
    Ko-fi, Tipeee, Fourthwall … – allgemein: Betrag, Währung, Name, Nachricht; noch ohne echte Daten getestet)
  - Spenden neu in der Ereignisliste („💸 Max spendet 5,00 €“ + Nachricht), nur in der Liste (keine Zähler)
  - Pro Ereignisliste: „Geld-Ereignisse hervorheben“ (Hintergrundfarbe einstellbar + fett; Geld schlägt „ohne
    Alert“) und Filter „alle / nur Geld / ohne Geld“ – z. B. zwei Listen nebeneinander
  - Im Alert: Einstellung „Geld-Ereignis“ – bei WebSocket-Alerts auf Geld-Ereignisse automatisch, bei Link/C# von Hand
  - Im Alert: Feld „Text in der Ereignisliste“ (Variablen wie in der Text-Vorlage, Hinweis was es tut); leer = Alert-Text
    (grau als Vorlage, Knopf „Alert-Text übernehmen“). Ereignisliste „Text bei Alerts“: Ereignislisten-Text (sonst
    Alert-Text) oder Twitch-Systemnachricht
- **Webansicht-Editor: Schalter „Vorschau einpassen“** über der Vorschau – aus (Standard) = Originalgröße wie bisher,
  an = verkleinert, bis die Vorschau in die Breite passt (feste Höhe: auch in die Fensterhöhe; nie vergrößert).
  Verschieben, Ziehen, Einrasten und Pixelfelder wie gewohnt (echte Pixel); Maßstab wird angezeigt (z. B. „67 %“).
  Nur die Vorschau in der Verwaltung, pro Browser gemerkt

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
