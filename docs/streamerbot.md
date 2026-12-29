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

## Empfohlener Weg: neue Ereignisse direkt als Alert

1. Unter **Ereignisse** „✓ Typische Alert-Ereignisse anhaken“ (Follow, Cheer, Sub, ReSub, GiftSub, GiftBomb, Raid,
   Belohnung, Hype-Train, Shoutout … der erlaubten Quellen – ohne Chat, Zuschauerzahlen und Commands).
2. Kommt ein angehaktes Ereignis an, das **kein Alert, Widget oder Overlay** verwendet, erscheint es im Alerts-Tab
   unter **„Neu von Streamer.bot“** (mit letzten Daten, Anzahl, Zeitpunkt) und oben als Knopf „ℹ️ … neue Ereignisse“.
   Auf den Webansichten: 5 Sekunden gut sichtbar (nur beim ersten Empfang), danach ein kleines ℹ️-Symbol mit Anzahl,
   bis alles erledigt ist. Chat und die Ereignisliste der Webansichten zählen dabei nicht als „verwendet“ – sie
   zeigen das Ereignis nur an. Ein **deaktivierter** Alert zählt dagegen als Zuordnung (spielt aber nicht); unter
   „verwendet von“ steht dann „Alert „x“ (deaktiviert)“.
3. **„Alert anlegen“**: Quelle WebSocket, Ereignis gewählt, Variablen als Testwerte, Name aus dem Ereignis
   (`follow`, ist er vergeben `twitch-follow`). Über **„Vorlage“** übernimmst du Aussehen und Ablauf eines anderen
   Alerts (Medien, Sound, Text, Stil, Position, Dauer, Lautstärke, Ende-Regel) – Name, Variablen und Auslöser bleiben
   vom Ereignis. Bedingung hinzufügen → beim Wählen der Variable wird ihr Wert eingetragen.
4. **„✓ Bestätigen“**: kommt nicht wieder. Liste unter **Streamer.bot → Bestätigte Ereignisse** (dort „Alert anlegen“
   oder „Entfernen“ – dann ist es beim nächsten Empfang wieder neu). Die Daten bestätigter Ereignisse werden höchstens
   alle 24 Stunden aufgefrischt.

Dasselbe gilt für **„Empfangen, aber nicht angelegt“** (Alert-Namen vom C#-Skript bzw. Link). Stellst du dort einen
Alert auf „WebSocket“ um, wählt der Editor das passende Ereignis aus `__source`/`triggerName` bzw. dem Namen
(„automatisch gewählt – bitte prüfen“). Kommt dasselbe Ereignis über C# **und** WebSocket (innerhalb von 5 s), erscheint
eine Warnung: entweder den Trigger aus der Aktion „Alert senden“ entfernen oder das Abo abwählen – Letzteres, wenn in
Streamer.bot noch gefiltert wird.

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
  **gesehen** (kam bei dir an, mit Beispielwert). Kommt ein Wert später dazu (z. B. Antworten, weitere Emotes oder
  Abzeichen), steht dabei, seit wann es ihn gibt, und 7 Tage lang **neu** – ohne eigene Meldung. Was schon vor 0.8.1
  bekannt war, hat kein Datum. Die Bibliothek bleibt erhalten, wenn der Speicher geleert wird.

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
- **Mehrere Alerts auf ein Ereignis – „wenn …, sonst …“:** Alerts **mit Filter** spielen, wenn ihre Bedingungen passen.
  Ein Alert **ohne Filter** gilt als **„sonst“** und spielt nur, wenn keiner der gefilterten passt – z. B. `Twitch.Cheer`:
  „ab 1000 Bits“ (Filter `bits ≥ 1000`) und „normal“ (ohne Filter). Passen mehrere gefilterte oder gibt es mehrere ohne
  Filter, spielen alle – mit Warnung. Dasselbe gilt für Link-Alerts mit gleichem **Link-Name**
  ([Alerts](alerts.md#mehrere-alerts-auf-einem-link-bedingungen)).

## Warnungen und Ereignis-Infos

Oben in der Verwaltung erscheint ein Knopf, solange es offene Meldungen gibt. **Bestätigte Meldungen verschwinden.**
Warnungen prüft der Server bei jeder Änderung (Alerts, Abos, Einstellungen) und alle 5 Minuten neu – ist die Ursache
behoben (Filter schließen sich jetzt aus, Alert hat nur noch eine Quelle, Ereignis nicht mehr abonniert …),
verschwindet die Warnung von selbst. Tritt die Ursache wieder auf, kommt sie neu.

- **⚠ Warnungen** – zusätzlich 2 Sekunden auf den Webansichten:
  - beim Speichern: zwei Alerts hören auf dasselbe Ereignis und ihre Filter schließen sich nicht aus
    (z. B. `bits ≥ 100` und `bits ≥ 500`)
  - im Betrieb: ein Ereignis traf mehrere Alerts (alle werden gespielt) oder derselbe Alert kam innerhalb von
    5 Sekunden per Link **und** per WebSocket (doppelt verknüpft)
- **ℹ Ereignis-Infos** (nicht auf den Webansichten):
  - neue Ereignisarten erscheinen seit 0.6.4 nicht mehr hier, sondern unter „Neu von Streamer.bot“ (siehe oben)
  - **neue Quelle** in Streamer.bot (siehe oben)
  - **geändertes Ereignis** – nur, wenn laut Streamer.bot-Doku eine Variable weggefallen oder umbenannt ist, **die einer
    deiner Alerts benutzt** → „Alert … anpassen“ öffnet den Alert: umbenannte Variablen sind in Vorlage und Filter
    ersetzt, weggefallene markiert. Benutzt kein Alert sie mehr, verschwindet die Info von selbst.
    Neue Werte melden sich nicht, sie stehen in der Ereignisbibliothek.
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
