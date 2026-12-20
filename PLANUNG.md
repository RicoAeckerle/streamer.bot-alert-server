# Planung der nächsten Version

## Ablauf (verbindlich)

1. **Besprechen:** Neue Themen werden gemeinsam besprochen, bis keine Fragen mehr offen sind.
   Noch **keine Änderungen am Code**.
2. **Sammeln:** Jedes geklärte Thema kommt mit allen Details unten unter „Geplant“. Weitere Themen können
   jederzeit dazukommen.
3. **Bauen:** Erst wenn Rico „bauen“ sagt, wird alles aus „Geplant“ umgesetzt, getestet und **im selben Schritt**
   als Version auf GitHub erstellt (Push auf `release` → Tag, Release, Image `:VERSION` + `:dev`).
4. **Danach:** Umgesetzte Punkte wandern ins CHANGELOG, diese Liste wird geleert.

Tags: `dev` = neuester Build · `beta` = von Rico bestätigt · `latest` = nur auf ausdrückliche Freigabe.

---

## Nächste Version: 0.4.6

## Geplant (noch nicht umgesetzt)

### 1. Menüleiste zusammenfassen (Variante B)

- Leiste bleibt **einzeilig**: Reiter für die **Inhalte** direkt sichtbar – Alerts, Medien, Overlays, Widgets
- Rechts daneben zwei Aufklapp-Knöpfe:
  - **„📊 Monitoring ▾“**: Warteschlange & Verlauf (+ das angekündigte neue Thema)
  - **„⚙ Verwaltung ▾“**: Chat, Aussehen, KI-Zugriff, Einrichtung
- Ist ein Punkt aus einem Menü geöffnet, zeigt der Knopf dessen Namen (z. B. „⚙ Chat“) und ist hervorgehoben
- Menü schließt bei Klick daneben und mit Esc; Speicherleiste fragt wie bisher bei ungespeicherten Änderungen
- Klick auf die Statusanzeige oben („frei · 0 wartend“) öffnet Warteschlange & Verlauf
- Bestehende Links (`/admin#chat`, `#queue` …) funktionieren weiter
- Oben rechts bleiben Pausieren, Überspringen, Abmelden

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5) mit echten Twitch-Daten: Rohdaten unter Chat → Letzte Rohdaten
