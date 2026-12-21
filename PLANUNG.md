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

## Nächste Version: 0.6.0

## Geplant (noch nicht umgesetzt)

### 1. Freigaben: nur freigegebene Absender dürfen Aktionen auslösen (Verwaltung → Freigaben)

- **Geschützte Aktionen:** `/alert`, `/event`, `/skip`, `/clear`, Widget starten/stoppen/umschalten
  (`/widget/<id>/start|stop|toggle`), Stream-Protokoll zurücksetzen (`/session/reset`)
- **Offen für alle aus `ALLOWED_NETWORKS`:** alles zum Anschauen (Overlays, Medien, Chat-Verlauf, Stream-Protokoll lesen,
  Webansichten, Widget-Dateien) sowie „Alert fertig“ (`/done`, von OBS) und der Widget-Speicher (`/widget-api/…`)
- Nicht betroffen: Verwaltung (Anmeldung), KI-Zugriff (eigener Schlüssel), Knöpfe der Webansichten (eigener Zugang),
  Alerts über den Streamer.bot-WebSocket (der Server baut die Verbindung selbst auf)
- **Zwei Arten von Freigaben, beide wählbar:**
  - **System (IP-Adresse):** alles, was von dieser IP kommt (alle Programme auf dem Rechner). Braucht feste IP
    (DHCP-Reservierung)
  - **Schlüssel:** in der Verwaltung erzeugter geheimer Schlüssel mit Namen (z. B. „Stream Deck“), wird an den Link
    gehängt (`&key=…`) bzw. im C#-Skript eingetragen; funktioniert auch bei wechselnder IP, einzeln widerrufbar,
    im Protokoll sieht man, welches Programm es war
- Rechte: eine Freigabe **darf alles** (keine Einzelrechte)
- **Unbekannte Absender** (IP ohne Freigabe oder unbekannter Schlüssel): Anfrage wird abgewiesen (403 mit Hinweis),
  erscheint in der Liste mit IP, Schlüssel ja/nein, Zeitpunkt, Anzahl und was versucht wurde (z. B. `/alert?alert=follow`);
  Knöpfe „Dauerhaft freigeben“ (mit Name) und „Ignorieren“
- Liste der Freigaben mit Name, Art, zuletzt gesehen, „Widerrufen“; Schlüssel anzeigen/kopieren, neu erzeugen
- Schalter **„Nur freigegebene Absender“**: nach dem **Update aus** (Absender werden schon gesammelt, Hinweis-Banner),
  bei **Neuinstallation an**
- „Link für Streamer.bot“ im Alert-Editor und Beispiel-Links: optional mit Schlüssel (Auswahl, welcher)
- C#-Skripte (SendAlert/SendEvent) bekommen eine Zeile für den Schlüssel (leer = IP-Freigabe)

### 2. Streamer.bot als zentrale Ereignisquelle (Verwaltung → Streamer.bot)

- **Neue Seite** mit der Verbindung (zieht aus „Chat“ um; Chat behält Darstellung, Emotes, Test)
- **Ereignisauswahl:** alle Ereignisse, die Streamer.bot anbietet (`GetEvents`), nach Plattform gruppiert
  (Twitch, YouTube, Kick, Allgemein …), einzeln anhakbar; nur ausgewählte werden abonniert
- **Abhängigkeiten automatisch:** schaltet man Chat, Webansichten (Ereignisliste/Zähler) oder einen WebSocket-Alert ein,
  werden die benötigten Ereignisse automatisch angehakt (mit Hinweis, wer sie braucht; nicht abwählbar, solange benutzt)
- **Ereignisspeicher:** die letzten **2000** ausgewählten Ereignisse, bleiben bei Neustart/Update erhalten, Ansicht mit
  Rohdaten, Knopf „Leeren“; sonst passiert damit nichts
- **Ereignisbibliothek:** pro Ereignisart **ein** Eintrag mit dem Aufbau der Daten, in dem die Werte durch die
  Variablennamen ersetzt sind (z. B. `"user": { "name": "{user.name}" }`); wächst mit jeder neuen Variable, die bei dir
  ankommt, bleibt beim Leeren des Speichers erhalten; je Variable Kennzeichen „laut Doku“ / „bei dir gesehen“
- **Variablen aus der Doku:** Streamer.bot-Doku (Trigger-Variablen) und offizielle Client-Bibliothek
  (`@streamerbot/client`, Typen der WebSocket-Daten) werden per Skript ausgewertet und **vor jedem Build** neu
  abgeglichen; Änderungen kommen ins CHANGELOG
- **Alerts – Quelle wählbar:** *Link*, *WebSocket* oder *beides*
  - WebSocket: Ereignis wählen (z. B. `Twitch.Sub`) + optionale **Filter** über die Variablen: gleich, ungleich,
    enthält, beginnt mit, größer, größer gleich, kleiner, kleiner gleich, ist leer, ist nicht leer
  - mehrere Bedingungen: pro Alert **UND** oder **ODER** wählbar; Schalter **„alles außer“** kehrt den Filter um
  - Variablen-Liste im Editor zeigt alle Variablen des Ereignisses (auch verschachtelt `{user.name}`) aus der
    Ereignisbibliothek, mit Beispielwert aus dem letzten Ereignis; Klick fügt sie in Vorlage/Testwerte ein
- **Überschneidungen:**
  - beim Speichern: Warnung mit Details, wenn zwei Alerts auf dasselbe Ereignis hören und ihre Filter sich nicht sicher
    ausschließen (z. B. „bits ≥ 100“ und „bits ≥ 500“)
  - im Betrieb: Trifft ein Ereignis mehrere Alerts, spielen **alle**; derselbe Alert innerhalb weniger Sekunden per
    Link und WebSocket = doppelt verknüpft
  - **Webansichten:** kurze Meldung (**2 s**, verschwindet von selbst, kein Klick nötig)
  - **Verwaltung:** dauerhafter Knopf oben (z. B. „⚠ 2 Warnungen“), bis die Warnliste geöffnet und die Warnung
    **bestätigt** wurde; die Liste zeigt die Details (Ereignis, Zeitpunkt, betroffene Alerts, Bedingungen)
- KI-Zugriff und Doku entsprechend ergänzen

## Nach dem nächsten Stream prüfen

- Chat-Ereignisse (0.4.5) und Ereignisliste/Twitch-Infos (0.5.0) mit echten Twitch-Daten:
  Rohdaten unter Verwaltung → Chat → Letzte Rohdaten
