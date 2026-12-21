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

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.6.3

## Geplant (noch nicht umgesetzt)

<!-- TEILBEREICH-START: Projekt-Credits-Widget -->
### Teilbereich: Projekt-Credits-Widget – erweiterte Widget-Einstellungen

> Eigener Block: „alles aus dem Teilbereich vergessen“ = diesen Block bis TEILBEREICH-ENDE löschen.
> Grundlage: Auftrag der Credits-Sitzung (`prompt_alert-server_2026-12-21.md`). Das Format wird **ohne Abweichung**
> übernommen, die Credits-Sitzung verlässt sich darauf. Alles ist generisch über die `widget.json`, ohne Code nur für Credits.
> Widgets ohne die neuen Angaben sehen aus und verhalten sich genau wie bisher.

**1. Feldtyp `list`** (`layout: "rows"` = verschiebbare Liste, `"cards"` = gleich aufgebaute Kästen)
- Angaben: `items` (feste Einträge, nicht löschbar), `itemTypes.<typ>` mit `label`, `fields`, `add` (hinzufügen,
  verdoppeln, löschen; Standard false), `toggle` (Ein/Aus in der Kopfzeile; Standard false), `titleField`;
  dazu `sortable` (Standard true) und `max` (Standard 60, höchstens 200).
- Wert in `AlertServer.settings`: ein Array in der eingestellten Reihenfolge, immer vollständig und geprüft,
  z. B. `[{ id, type, enabled, values: {…} }]`. `label` steht nicht im Array.
- Prüfen (Server):
  - Werte prüft die vorhandene Prüfung der einfachen Typen. Fehlende Werte bekommen den Standard, erst aus dem festen Eintrag, dann aus dem Feld.
  - Fehlt ein fester Eintrag (z. B. nach einem Widget-Update), wird er hinter seinem Vorgänger aus `items` eingefügt. Die Reihenfolge des Nutzers bleibt sonst erhalten.
  - Es fallen weg: unbekannte Typen, doppelte IDs, nicht mehr vorhandene feste Einträge und hinzugefügte Einträge eines Typs ohne `add`.
  - `sortable: false`: Es gilt die Reihenfolge aus `items`, Hinzugefügtes folgt danach.
  - Ohne `toggle` ist `enabled` immer true.
  - Keine Liste in einer Liste. Das Limit von 120 Feldern gilt nur für die oberste Ebene.
- Grenzen: 20 Eintragstypen pro Liste, 30 Felder pro Typ, höchstens 256 KB pro Listenwert.
- IDs neuer Einträge: zufällig mit 6 Zeichen. Erlaubt sind `A-Za-z0-9_-`, bis 40 Zeichen.
- Kopfzeile: Wert von `titleField`, sonst `label` des festen Eintrags, sonst `label` des Typs. Umbenennen ist nicht vorgesehen.
- Bedienung:
  - Verschieben per Griff mit Maus und Touch, zusätzlich ▲/▼ für die Tastatur.
  - `rows`: zugeklappt eine kompakte Zeile mit Griff, Name, Schalter und Löschen (nur bei hinzugefügten); aufgeklappt mit Feldern.
  - `cards`: abgegrenzte Kästen, immer offen, die Felder in jedem Kasten an derselben Stelle.
  - „+ <label>“ für jeden Typ mit `add: true`.
  - Vorschau sofort, Speichern und Verwerfen über die Speicherleiste.
- Overlays: Eine Liste wird nur als Ganzes geerbt oder überschrieben („Überschreiben“ / „↺ Widget-Wert“).
- Anzeige von Änderungen und geerbten Werten: Kurzform statt „[object Object]“, z. B. „12 Einträge, 9 an“.
- Formular: Felder in Listeneinträgen werden getrennt eingelesen und landen nicht als oberste Felder.

**2. `showIf`** – `{ "field": "…", "is": Wert oder [Werte] }`
- Oben bezieht sich `field` auf ein oberstes Feld, im Listeneintrag auf ein Feld desselben Eintrags.
- Verglichen wird mit dem geprüften Wert (Checkbox: `true`/`false`).
- Ist das steuernde Feld selbst ausgeblendet, ist auch das abhängige ausgeblendet.
- Ausgeblendete Felder behalten ihren Wert, und das Widget bekommt ihn weiter.
- Wirkt sofort. Eine Gruppe ohne sichtbares Feld verschwindet.
- Im Overlay zählt der wirksame Wert, also geerbt oder überschrieben.

**3. Medien: `accept` und CSS**
- `"accept": ["image","video","audio","html","css"]` filtert die Auswahl. Ohne `accept` bleibt alles wie bisher.
- Ein gewählter Wert, der nicht mehr passt, bleibt sichtbar und wird nicht gelöscht.
- Neue Art `css`:
  - `.css` lässt sich in die Medien hochladen.
  - In der Medienliste bekommt sie ein eigenes Symbol, in Alerts ist sie weder wählbar noch abspielbar.
  - Die KI-Schnittstelle liest und schreibt CSS als Text, wie HTML und SVG.
- Widget-Einstellungen, auch in Listen und Overlay-Überschreibungen:
  - Dort benutzte Medien gelten als benutzt.
  - Beim Umbenennen ziehen die Werte mit.
  - Beim Löschen nennt der Dialog die Fundstellen (z. B. „Credits → Reihenfolge → Bild / Video“, „Overlay Abspann → Credits“). Der Wert bleibt stehen, und das Feld zeigt „Datei fehlt“.

**4. Feldtyp `event`** – Auswahl mit Suche plus freie Eingabe; Wert ist ein String
- Angeboten werden:
  - Arten aus der Ereignisbibliothek, nur erlaubte Quellen
  - Typen aus dem Stream-Protokoll
  - vorhandene Alert-Namen
- Mit Punkt ist der Wert ein Streamer.bot-Ereignis. Es wird behandelt wie in `"streamerbot"` der `widget.json`: abonniert, live über `on('streamerbot')`, abrufbar über `AlertServer.streamerbot.events()` und `/widget-api/sbevents`.
- Herkunft der Abos:
  - Standard-Einstellungen aller installierten Widgets und wirksame Werte aller Overlay-Instanzen, auch in Listen.
  - Die Abos folgen jeder gespeicherten Änderung, ohne Neustart.
- Quelle abgewählt: Die Quelle gilt als benötigt, wie heute bei `"streamerbot"`. Sie ist grau eingeschaltet und zeigt „benötigt von Widget …“.
- Freie Eingabe:
  - Abonniert wird erst nach dem Speichern und nur, wenn die Art bekannt ist (Bibliothek, Doku oder von Streamer.bot gemeldet).
  - Unbekannte Namen mit Punkt bleiben gespeichert, und das Feld zeigt „Ereignis unbekannt“. Sie schalten keine Quelle ein und stören die übrigen Abos nicht.
  - Namen ohne Punkt sind Typen aus dem Stream-Protokoll und brauchen kein Abo.

**5. `help`** – `"help": "info.html"`
- Beim Widget in der Verwaltung erscheint der Knopf „ℹ️ Anleitung“. Er öffnet `/widgets/<id>/<datei>` in einem neuen Tab.
- Nur relative Pfade im eigenen Ordner sind erlaubt, kein `..`. Ohne Angabe oder bei fehlender Datei gibt es keinen Knopf.

**6. `minServer`** – z. B. `"minServer": "0.6.3"`
- Ist der Server älter, wird das Widget trotzdem installiert. Beim Hochladen und dauerhaft beim Widget erscheint ein gelber Hinweis: „braucht Server X, du hast Y – bitte aktualisieren“.
- Ohne Angabe ändert sich nichts.

**Weitere Punkte**
- Die neuen Feldtypen gibt es nur für Widgets. Die eingebauten Elementtypen der Webansichten bleiben unverändert.
- Betroffene Stellen:
  - `widgets.js`: `normalizeFields`, `coerce`, `manifest`, `settingsFor`, `saveSettings`
  - `overlays.js`: `overridesOf`
  - `admin.js`: `fieldInput`, `groupedFields`, Widget- und Overlay-Editor, `readWidgetFields`, `fmtVal`/`fmtField`
  - `alerts.js`/`media.js`: Mediennutzung
  - `server.js`: `widgetSbTypes`/`applyWidgetConsumers`
  - `mcp.js`: `get_widget`, `update_widget_settings`, Overlay-Werkzeuge; die Beschreibungen nennen das Listenformat
- Doku:
  - `docs/ki-prompt-widget.md` und `docs/widgets.md` um `list`, `showIf`, `accept`, `event`, `help` und `minServer` ergänzen, je mit kurzem Beispiel, dem Aufbau des Werts und der Liste erlaubter Typen.
  - Regel für den Prompt: Einfache Felder sind der Normalfall. `list` nur zum Sortieren, Hinzufügen oder für mehrere gleich aufgebaute Dinge. Keine durchnummerierten Felder (`pos_1`, `pos_2`).
- Test-Widget mit beiden Beispielen nur zum Testen, wird nicht mitgeliefert.
- Fertig, wenn:
  1. Vorhandene Widgets und Webansichten sehen unverändert aus und behalten ihre Einstellungen.
  2. Mit dem Test-Widget funktionieren Verschieben, Hinzufügen, Löschen, Ein/Aus, Speichern, Verwerfen und Neuladen.
  3. Im Overlay klappen „Überschreiben“ und „↺ Widget-Wert“.
  4. Die Vorschau zeigt jede Änderung sofort.
  5. Nach einem Widget-Update mit neuem festem Eintrag bleibt die Reihenfolge des Nutzers erhalten.
  6. Texte mit HTML-Zeichen erscheinen als Text.
  7. Ein gewähltes Streamer.bot-Ereignis kommt ohne Neustart an.
- Am Ende berichten: was getestet wurde, was nicht, und ob vom Format abgewichen wurde.
- Version: 0.6.3

<!-- TEILBEREICH-ENDE: Projekt-Credits-Widget -->

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5), Ereignisliste/Twitch-Infos (0.5.0) und WebSocket-Alerts/Bibliothek (0.6.0) mit echten
  Twitch-Daten: Verwaltung → Streamer.bot → Ereignisspeicher / Ereignisbibliothek
- Credits: `GetCredits`/`TestCredits` an der echten Streamer.bot-Version prüfen (überschreibt TestCredits wirklich?)
