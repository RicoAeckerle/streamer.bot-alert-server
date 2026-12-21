# Streamer.bot: zentrale Verbindung, Ereignisse und Alerts per WebSocket

Der Alert-Server verbindet sich **einmal** mit dem WebSocket-Server von Streamer.bot. Darüber laufen Chat,
Webansichten (Ereignisliste, Zähler), Alerts mit Quelle „WebSocket“, die Konsole und die Credits.
Eingerichtet unter **Verwaltung → ⚙ Streamer.bot**.

## Verbindung

Streamer.bot: *Servers/Clients → WebSocket Server* → Address `0.0.0.0`, Port `8080`, *Auto Start*, *Start Server*
(optional mit Passwort). In der Verwaltung Adresse des Gaming-PCs, Port und ggf. Passwort eintragen,
„Mit Streamer.bot verbinden“ anhaken, speichern.

## Quellen

Ganz oben unter **Quellen** wählst du, welche Plattformen, Programme und Integrationen überhaupt verarbeitet werden
(Twitch, YouTube, Kick, OBS, Allgemein, Custom, VTube Studio, Elgato …). **Nicht angehakte Quellen ignoriert der Server
vollständig:** keine Abos, kein Speicher, keine Bibliothek, keine Ereignis-Infos, nicht in der Ereignisliste und
nicht im Alert-Editor. Quellen, die gebraucht werden (z. B. Twitch für den Chat), sind grau und lassen sich nicht
abwählen. Bietet Streamer.bot eine ganz neue Quelle an, kommt **eine** Ereignis-Info „Neue Quelle verfügbar“ – die
Quelle bleibt aus, bis du sie anhakst. Daten abgewählter Quellen bleiben erhalten, werden aber ausgeblendet.

## Ereignisse auswählen

Die Liste zeigt alle Ereignisse, die dein Streamer.bot anbietet – nach Plattform gruppiert (Twitch, YouTube, Kick,
Allgemein …). **Angehakte Ereignisse werden abonniert und gespeichert, sonst passiert damit nichts.**

Grau angehakt sind Ereignisse, die gebraucht werden – mit Angabe von wem:
**Chat** (Chatnachrichten, Löschen, Bans, Chat-Ereignisse), **Webansichten** (Ereignisliste, Zähler) und
**Alerts** mit Quelle WebSocket. Sie werden automatisch abonniert, solange sie gebraucht werden.

## Ereignisspeicher und Ereignisbibliothek

- **Ereignisspeicher:** die letzten **2000** Ereignisse mit Rohdaten (bleiben bei Neustart und Update erhalten,
  Knopf „Leeren“).
- **Ereignisbibliothek:** je Ereignisart **ein** Eintrag mit allen Variablen und dem Aufbau der Daten, in dem die Werte
  durch die Variablennamen ersetzt sind, z. B. `{ "bits": "{bits}", "user": { "name": "{user.name}" } }`.
  Jede Variable ist gekennzeichnet: **Doku** (laut Streamer.bot-Doku / offizieller Client-Bibliothek) und/oder
  **gesehen** (kam bei dir an, mit Beispielwert). Die Bibliothek bleibt erhalten, wenn der Speicher geleert wird.

Die Doku-Variablen werden vor jedem Build mit `tools/update-sb-docs.js` neu abgeglichen
(Streamer.bot-Doku + `@streamerbot/client`). Der WebSocket-Datenaufbau ist dort nicht für alle Ereignisse
beschrieben – verlässlich ist, was bei dir „gesehen“ wurde.

## Alerts per WebSocket

Im Alert-Editor unter **Auslöser**:

| Auslöser | Bedeutung |
|---|---|
| Link / C#-Skript | wie bisher: Streamer.bot ruft `/alert?alert=…` auf |
| Streamer.bot-WebSocket | der Server löst den Alert selbst aus, wenn das gewählte Ereignis kommt und der Filter passt |
| beides | beide Wege |

- **Ereignis** wählen, z. B. `Twitch.Cheer`. Darunter erscheinen alle Variablen des Ereignisses – Klick fügt sie als
  `{bits}` oder `{user.name}` in die Text-Vorlage ein.
- **Filter:** Bedingungen über die Variablen – gleich, ungleich, enthält, beginnt mit, >, ≥, <, ≤, ist leer,
  ist nicht leer. Verknüpfung **UND** oder **ODER**, Schalter **„alles außer“** kehrt den Filter um.
  Zahlen werden als Zahlen verglichen, Text ohne Groß-/Kleinschreibung.
- **„▶ Mit Beispiel testen“:** nimmt das zuletzt angekommene Ereignis dieser Art (sonst Beispielwerte), zeigt
  „würde auslösen / würde nicht auslösen“ mit jeder Bedingung und spielt den Alert in der Vorschau.
- Ein Alert mit Quelle „nur WebSocket“ ignoriert Aufrufe per Link.

## Warnungen und Ereignis-Infos

Oben in der Verwaltung erscheint ein Knopf, bis die Meldung bestätigt ist:

- **⚠ Warnungen** – zusätzlich 2 Sekunden auf den Webansichten:
  - beim Speichern: zwei Alerts hören auf dasselbe Ereignis und ihre Filter schließen sich nicht aus
    (z. B. `bits ≥ 100` und `bits ≥ 500`)
  - im Betrieb: ein Ereignis traf mehrere Alerts (alle werden gespielt) oder derselbe Alert kam innerhalb von
    5 Sekunden per Link **und** per WebSocket (doppelt verknüpft)
- **ℹ Ereignis-Infos** (nicht auf den Webansichten):
  - **neues Ereignis** (Streamer.bot bietet es neu an, es kam erstmals an oder steht neu in der Doku) →
    „Alert dafür anlegen“ öffnet einen neuen Alert mit Quelle WebSocket und dem Ereignis
  - **geändertes Ereignis** (Variablen neu / weggefallen / umbenannt) → „Alert … anpassen“ öffnet jeden betroffenen
    Alert: umbenannte Variablen sind in Vorlage und Filter ersetzt, neue und weggefallene markiert.
    **Speichern bestätigt** die Info (bei mehreren Alerts nach dem letzten), Verwerfen lässt sie offen.

## Konsole

- **Status abfragen** – Version, Instanz, verbundene Plattformen
- **Aktionen auflisten** – mit Suche, je Aktion „Auslösen“ (mit Sicherheitsabfrage); oder Name/ID eingeben
- **Credits abrufen / Testdaten / zurücksetzen** – „Testdaten“ füllt die Credits in Streamer.bot mit Beispielen und
  **überschreibt die gesammelten Credits** – nicht während des Streams

## Ereignisse in Widgets

Ein Widget meldet in seiner `widget.json` an, welche Ereignisse es braucht – sie werden dann automatisch abonniert
(grau mit „benötigt von: Widget …“):

```json
{ "name": "Abspann", "streamerbot": ["Twitch.Follow", "Twitch.Raid", "Twitch.Cheer"] }
```

```js
// live (nur angemeldete Arten)
AlertServer.on('streamerbot', (e) => {
  e.type;   // "Twitch.Follow"
  e.data;   // Rohdaten von Streamer.bot
  e.vars;   // flach: { "user_name": "Anna", "user.name": … } – wie im Alert-Editor
});
// Rückblick aus dem Ereignisspeicher (nur angemeldete Arten)
const follows = await AlertServer.streamerbot.events({ type: 'Twitch.Follow', limit: 100 });
```

## Credits in Widgets

Widgets holen die Credits mit `AlertServer.credits()` (z. B. für einen Abspann):

```js
const { credits } = await AlertServer.credits();
credits.events.follows;   // ["Anna", "Bob"]
credits.users.users;      // alle Chatter
credits.top.allBits;      // Top-Bits
```
