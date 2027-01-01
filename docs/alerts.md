# Streamer.bot verbinden und Alerts anlegen

## Empfohlen: über den WebSocket (ohne Skript)
1. Streamer.bot: *Servers/Clients → WebSocket Server* → Address `0.0.0.0`, Port `8080`, *Auto Start*, *Start Server*.
2. Verwaltung → **Streamer.bot**: verbinden, **„✓ Typische Alert-Ereignisse anhaken“**.
3. Ereignisse kommen an (z. B. per *Test* in Streamer.bot) und erscheinen im Alerts-Tab unter **„Neu von Streamer.bot“**:
   **„Alert anlegen“** übernimmt Ereignis, Variablen und (wahlweise) einen anderen Alert als **Vorlage**;
   **„✓“** bestätigt (kommt nicht wieder, später unter Streamer.bot → Bestätigte Ereignisse).
   Bedingungen wie `bits ≥ 500` stellst du direkt im Alert ein – der Wert wird beim Wählen der Variable vorbelegt.
   Auf den Webansichten erscheint ein neues Ereignis 5 Sekunden groß, danach als kleines ℹ️-Symbol, bis es erledigt ist.
   Details: [Streamer.bot im Detail](streamerbot.md)

## Alternative: C#-Skript (Aktion „Alert senden“)
Für Auslöser ohne WebSocket-Ereignis (z. B. zeitgesteuerte Aktionen) oder wenn du in Streamer.bot selbst filterst.
Kommt dasselbe Ereignis über C# **und** WebSocket, erscheint eine Warnung mit beiden Möglichkeiten zum Abschalten.
1. *Actions* → **Add** → Name `Alert senden`
2. Sub-Action **Core → C# → Execute C# Code**
3. Code einfügen: In der Verwaltung unter **Einrichtung → „SendAlert.cs herunterladen“**. Dort ist die
   Server-Adresse schon eingetragen. Alternativ [`app/defaults/SendAlert.cs`](../app/defaults/SendAlert.cs) nehmen und `AlertUrl` anpassen.
4. **Referenz hinzufügen:** unten im C#-Fenster Reiter **References** → Rechtsklick in die Liste →
   **Add reference from file…** → `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\System.dll`
5. **Compile** → **Save and Compile**

Der Code schickt den Alert-Namen und **alle Variablen des Triggers** mit.

> Fehler `CS0234: The type or namespace name 'Net' does not exist in the namespace 'System'` (und Folgefehler zu
> `WebRequest`, `HttpWebRequest`, `WebException`) bedeutet: Schritt 4 fehlt. Dasselbe gilt für `SendEvent.cs`.

## Alerts verknüpfen
- **Variante A – am einfachsten:** Die Trigger (Follow, Cheer, Raid, Sub …) direkt an die Aktion „Alert senden“ hängen.
  Der Alert-Name ist dann der Trigger-Name (*Follow* → `follow`).
- **Variante B – eigene Namen:** Für jedes Ereignis eine eigene Aktion mit Trigger, darin:
  *Set Argument* `alertName` = z. B. `cheer_gross`, danach *Run Action* „Alert senden“ (✅ *Run Immediately*).
  So kannst du per *If/Else* z. B. nach Bits oder Sub-Tier unterscheiden.

## Neuen Alert anlegen – der schnellste Weg
1. In Streamer.bot den Trigger per Rechtsklick → **Test** auslösen.
2. In der Verwaltung links unter **„Empfangen, aber nicht angelegt“** auf **Anlegen** klicken.
3. In der Liste der empfangenen Variablen fügt ein Klick auf `{user}` die Variable in die Text-Vorlage ein.
4. Medien anhaken, **Vorschau** ansehen, **Speichern**. Mehrere Medien oder **„ganzer Ordner“** = bei jedem Alert eine zufällige
   Datei, beim Ordner auch später hinzugefügte ([Medien-Ordner](overlay-typen.md#ordner-in-den-medien)).

## Mehrere Alerts auf einem Link (Bedingungen)
Der **Link-Name** im Alert (unter *Auslöser*) ist der Name, mit dem Streamer.bot den Alert aufruft
(`/alert?alert=<Link-Name>` bzw. `alertName` im C#-Skript). Vorbelegt ist der Alert-Name; das Feld schlägt die schon
verwendeten Link-Namen vor. **Mehrere Alerts dürfen denselben Link-Namen haben** – dann entscheiden **Filter** über die
mitgeschickten Parameter:

- Alerts **mit Filter** spielen, wenn ihre Bedingungen passen
- ein Alert **ohne Filter** gilt als **„sonst“**: er spielt nur, wenn keiner der gefilterten passt
- passen mehrere gefilterte (oder gibt es mehrere ohne Filter), spielen alle – mit Warnung
- passt keiner und es gibt kein „sonst“, spielt nichts (Protokoll: „keine Bedingung erfüllt“)

Beispiel: Streamer.bot ruft `/alert?alert=ichbinda&user=%userName%&counter=%counter%` auf.
Alert `ichbinda-erster` (Link-Name `ichbinda`, Filter `counter = 1`) und Alert `ichbinda` (ohne Filter): beim ersten
Mal spielt `ichbinda-erster`, sonst `ichbinda`. Unter dem Feld zeigt der Editor, mit welchen Alerts der Link geteilt wird.
Das Ziel wird nie per Link übergeben – für eine andere Anzeige einen eigenen Alert anlegen.

## Variablen
Im Alert unter der Text-Vorlage stehen alle **Variablen** des Alerts:
- **automatisch** aus Text-Vorlage, HTML-Parametern und **Bedingungen**
- **von Hand** über „+ Variable“: die Auswahl zeigt alle Variablen des gewählten Streamer.bot-Ereignisses (aus der
  Ereignisbibliothek, mit Beispielwert – auch verschachtelte wie `targetUser.name`) bzw. bei Link-Alerts die zuletzt
  mitgeschickten Parameter; freie Eingabe geht auch
- je Variable **„in Text“** (fügt `{name}` an der Cursorposition ein) und **„kopieren“**
- bei Link-Alerts der **Streamer.bot-Wert** für den Link (Standard `%name%`, bei `user` `%userName%`)

Der **„Link für Streamer.bot“** enthält alle Variablen – bei geteiltem Link-Namen die **aller** beteiligten Alerts,
denn derselbe Aufruf muss alles liefern, was einer von ihnen braucht. Fehlt eine Variable im Aufruf, gilt eine
Bedingung darauf als nicht erfüllt.

## Ereignisliste der Webansichten
- **Text in der Ereignisliste:** eigener, z. B. kürzerer Text für die Ereignisliste **aller** Webansichten
  (`cheer: {user} · {bits}`). Leer = Alert-Text; „Alert-Text übernehmen“ trägt ihn zum Anpassen ein. Im Overlay ändert
  sich nichts. Gilt für neue Einträge.
- **Geld-Ereignis:** automatisch (Sub, Gift, Bits, Spende), ja oder nein – für Hervorhebung und Filter in der
  [Ereignisliste](webansichten.md#ereignisliste-alerts-und-ereignisse).

## Testen und Vorschau
Für jede Variable nimmt die Vorschau: das **Testfeld**, wenn es ausgefüllt ist – sonst die Daten des **letzten Aufrufs
dieses Alerts** – sonst (WebSocket) das **letzte Ereignis dieser Art** – sonst leer. Leere Testfelder zeigen den
übernommenen Wert grau; „Letzte echte Werte übernehmen“ trägt sie fest ein. Gilt für die automatische Vorschau,
„Vorschau“ und „Live an OBS senden“.

## Wiederholen (Verlauf)
„↻“ im Verlauf spielt den Alert mit dem **aktuellen Stand** seiner Einstellungen (Medien, Text-Vorlage, Position, Ziele)
und den **Werten von damals**. Es entsteht kein neuer Eintrag; der ursprüngliche zeigt „↻ 2× wiederholt · Uhrzeit“.
Gelöschte oder umbenannte Alerts spielen in der gespeicherten Fassung, deaktivierte trotzdem (ausdrücklich gewünscht).
Gilt auch für den Knopf „Letzten Alert wiederholen“ in den Webansichten.

## Aus dem Archiv erneut einspielen
Lädst du ein Archiv (Einrichtung → Verlauf und Archiv), haben Verlauf (Tab Warteschlange) und Ereignisspeicher
(Streamer.bot) einen Knopf **„▶ erneut einspielen“**. Die damals empfangenen Werte laufen **wie neu empfangen** durch
die **heutigen** Alerts – Link-Name bzw. Ereignis, Bedingungen, „sonst“, nur aktive Alerts. So prüfst du offstream, ob
geänderte Alerts jetzt richtig greifen. Gespielt wird live an OBS, **ohne Eintrag im Verlauf** und nur für die Alerts
(keine Widgets, Ereignisliste, Zähler oder Stream-Protokoll). Passt kein Alert, zeigt die Verwaltung die geprüften
Bedingungen.

## Ziele (auf welchen Overlays der Alert erscheint)
Jeder Alert hat **Ziele** (Standard: „Standard“, oder „alle“). Ein Overlay zeigt nur Alerts seiner Ziele – so spielt
ein Alert z. B. nur in der Pause-Szene. Einrichten: [Alert-Ziele](overlays.md#alert-ziele-welches-overlay-zeigt-welche-alerts).

## Text-Vorlagen
| Schreibweise | Bedeutung |
|---|---|
| `{user}` | Wert der Variable `user` |
| `{bits\|0}` | Wert oder `0`, falls die Variable fehlt oder leer ist |
| `**Text**` | hervorgehoben (Farbe unter *Aussehen*) |
| Enter | neue Zeile |

Sternchen in Variablen (z. B. aus Chat-Nachrichten) werden nicht als Formatierung ausgewertet.

## Ohne C# / Direktmodus
- `http://UNRAID-IP:8787/alert?alert=follow&user=%userName%` (Fetch URL). Alle weiteren Parameter werden zu Variablen.
  Fertig zum Kopieren steht der Link jedes Alerts im Alert-Editor unter **„Link für Streamer.bot“** – mit allen
  Platzhaltern der Text-Vorlage (`{bits}` → `&bits=%bits%`, `{user}` → `&user=%userName%`). Die Adresse darin stellst du
  unter **Verwaltung → Einrichtung → Adresse dieses Servers** ein (bei der ersten Anmeldung aus dem Browser übernommen).
- Ist kein Alert angelegt, gehen auch `video` + `text` direkt: `/alert?video=datei.webm&text=Hallo`
  (optional `duration` in Sekunden, `volume`, `style`)

## HTML-Alerts (eigene Animationen)
Eine HTML-Datei, die z. B. ein Video abspielt und Name und Zählerstand darüber zeichnet:
1. HTML-Datei (und ggf. das zugehörige Video) unter **Medien** hochladen.
2. Im Alert die **HTML-Datei** anhaken. Darunter erscheint **HTML-Parameter**, z. B. `name={user}&count={count}` –
   die Werte aus Streamer.bot werden so an die Datei übergeben (wie `Datei.html?name=…&count=…`).
3. Mit **▶** neben der Datei oder **Vorschau** testen, Position und Größe in der Vorschau einstellen.

Der Alert endet, wenn das Video im HTML zu Ende ist (wird automatisch erkannt) oder das HTML `AlertServer.done()`
aufruft. Ohne Video gilt die eingestellte Dauer. Details: [Anforderungen an Medien](overlay-typen.md#html-alert).

## Stream Deck / Hotkeys (ohne Passwort)
`http://UNRAID-IP:8787/skip` (aktuellen Alert überspringen) · `http://UNRAID-IP:8787/clear` (Warteschlange leeren)

## Ereignisse ohne Anzeige (z. B. alle Chatter)
Für Dinge, die nur gezählt bzw. gesammelt werden sollen, gibt es eine zweite Aktion **„Event senden“**
(*Einrichtung → SendEvent.cs herunterladen*). Typischer Trigger: *Twitch → Chat → First Words*.
Die Ereignisse landen im **Stream-Protokoll** und bei allen Widgets.
Zurücksetzen beim Streamstart: `http://UNRAID-IP:8787/session/reset` (z. B. Trigger *Stream Online* → *Fetch URL*).

## Wer darf Alerts auslösen? (Freigaben)

Unter **⚙ Verwaltung → Freigaben** legst du fest, wer Alerts auslösen darf: ein **System** (IP-Adresse, z. B. der
Gaming-PC) oder ein **Schlüssel** (`&key=…` am Link bzw. `AlertKey` im C#-Skript). Unbekannte Absender erscheinen
dort und lassen sich mit einem Klick freigeben. Nach dem Update auf 0.6.0 ist die Sperre zunächst **aus** – erst
freigeben, dann einschalten.

## Videos vorbereiten

- **Mit Transparenz:** WebM (VP9 mit Alpha-Kanal), z. B. aus ProRes 4444:
  ```bash
  ffmpeg -i input.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M -auto-alt-ref 0 -c:a libopus -b:a 128k output.webm
  ```
- **Ohne Transparenz:** MP4 mit H.264 + AAC
- **Nicht unterstützt:** H.265/HEVC und ProRes. Die Verwaltung warnt mit ⚠️.

Ausführlich: [Anforderungen an Medien](overlay-typen.md)

---
[← Zur Doku-Übersicht](README.md)
