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

## Nächste Version: 0.5.1

## Geplant (noch nicht umgesetzt)

### 1. Link für Streamer.bot im Alert-Editor

- Im Alert-Editor direkt unter dem Namen: Zeile **„Link für Streamer.bot“** mit Knopf „Kopieren“,
  z. B. `http://10.100.0.3:8787/alert?alert=sub-prime&user=%userName%`
- Aktualisiert sich live beim Ändern von Name, Text-Vorlage und HTML-Parametern
- Jeder Platzhalter aus Text-Vorlage und HTML-Parametern wird angehängt: `{bits}` → `&bits=%bits%`;
  Sonderfall `{user}` → `user=%userName%`
- Kleiner Hinweis daneben: Über den Link kommen nur die Variablen an, die darin stehen; das C#-Skript
  (Einrichtung) schickt alle
- **Server-Adresse** fest einstellbar unter Verwaltung → Einrichtung; bei der ersten Anmeldung wird automatisch die
  Adresse aus dem Browser übernommen (danach nur noch per Einstellung änderbar). Gilt auch für die
  Beispiel-Links und den C#-Download in der Einrichtung

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5) und Ereignisliste/Twitch-Infos (0.5.0) mit echten Twitch-Daten:
  Rohdaten unter Verwaltung → Chat → Letzte Rohdaten
