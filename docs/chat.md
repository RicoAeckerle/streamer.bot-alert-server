# Chat-Overlay (aus Streamer.bot)

Der Alert-Server holt den Twitch-Chat über den **WebSocket-Server von Streamer.bot** und zeigt ihn mit dem
eingebauten Widget **„Chat“** an – mit Abzeichen, Twitch-, 7TV-, BTTV- und FFZ-Emotes, GIFs und Filtern.
Für verschiedene Szenen gibt es **Overlays** (z. B. Chat klein im Gameplay, groß im Just-Chatting).

```
Gaming-PC                          Unraid                                   Stream-PC (OBS)
Streamer.bot WebSocket :8080  ◄──  Alert-Server (eine Verbindung)  ──SSE──►  /overlay/gameplay       (Chat klein)
                                   bereitet auf, merkt sich Verlauf          /overlay/just-chatting  (Chat groß)
```

## Einrichten

1. **Streamer.bot** (Gaming-PC): *Servers/Clients → WebSocket Server*
   - Address `0.0.0.0` (bei `127.0.0.1` ist er nur auf dem Gaming-PC selbst erreichbar), Port `8080`, Endpoint `/`
   - ✅ *Auto Start*, dann *Start Server*
   - Optional *Authentication* mit Passwort
   - Fragt die Windows-Firewall: Zugriff im **privaten** Netzwerk erlauben
2. **Verwaltung → Chat**: Adresse des Gaming-PCs, Port und ggf. Passwort eintragen, „Chat aus Streamer.bot holen“
   anhaken, speichern. Der Status springt auf **verbunden**.
3. **Verwaltung → Overlays**: den Chat in ein Overlay einfügen (z. B. „standard“ oder ein eigenes je Szene),
   Größe, Position und Aussehen einstellen, speichern.
4. **OBS**: Browserquelle in Größe der Leinwand (Standard 1920 × 1080, *Einrichtung → Leinwand*) mit der Adresse des Overlays, z. B. `http://UNRAID-IP:8787/overlay/gameplay`.
   Nur der Chat allein (Standard-Einstellungen): `http://UNRAID-IP:8787/widget/chat/view`.

Der Chat läuft immer (kein Starten nötig) und erscheint in jedem Overlay, in das du ihn einfügst.

## Verschiedene Größen je Szene

Leg pro Szene ein **Overlay** an (Verwaltung → Overlays), füge dort den Chat ein und stell Position und Größe für
diese Szene ein. Die Einstellungen erbt er vom Widget „Chat“; abweichende Werte (z. B. größere Schrift) überschreibst
du im Overlay feldweise. In OBS bekommt jede Szene ihre eigene Browserquelle:

| Szene | Browserquelle |
|---|---|
| Gameplay | `…/overlay/gameplay` |
| Just Chatting | `…/overlay/just-chatting` |

**Warum eigene Quellen statt Umschalten per Streamer.bot-Trigger?** Das Umschalten passiert in OBS sofort und ohne
Umweg, Szenenübergänge bleiben sauber, und es braucht keine OBS-Verbindung in Streamer.bot. Mit
✅ *Quelle herunterfahren, wenn nicht sichtbar* läuft immer nur die sichtbare Quelle – beim Einblenden schickt der
Server die letzten Nachrichten sofort mit, der Chat ist also nie leer.

## Einstellungen (im Widget, pro Overlay einzeln überschreibbar)

Die Einstellungen sind in ausklappbare Gruppen sortiert (Anzeige, Schrift & Text, Namen & Abzeichen,
Emotes/GIFs/Links, Filter, Hintergrund & Hervorhebung, Chat-Ereignisse). Welche Gruppen offen sind, merkt sich der Browser.

| Bereich | Einstellungen |
|---|---|
| Anzeige | Anzeigezeit pro Nachricht (Sekunden, 0 = immer), maximale Anzahl, neue Nachrichten unten/oben, angeheftet (automatisch/oben/unten – z. B. neue unten, älteste oben angeheftet, Rest rutscht weich nach), Textausrichtung, Breite/Höhe des Bereichs |
| Schrift | Größe, Schriftart (Auswahl oder eigener Name, optional von Google Fonts), fett, Farbe, Kontur, Abstand |
| Namen | anzeigen, Twitch-Farbe oder eigene, Nachricht unter dem Namen |
| Abzeichen | einzeln: Broadcaster, Moderator, VIP, Sub/Founder (deine Sub-Badges), andere |
| Emotes | Twitch, 7TV, BTTV, FFZ einzeln, animiert ja/nein, Größe |
| GIFs | im Chat anzeigen oder nicht (dann z. B. nur im Widget „Chat-GIFs“); Text-Platzhalter von Twitch-GIFs („[… GIF by …]“) ausblenden; Bild-Links als Bild von niemandem / Mods+VIPs / Subs / allen |
| Filter | `!`-Befehle (*nur* reine Befehle wie `!lurk` / *immer* wenn die Nachricht mit einem Befehl beginnt / *nie*), Bots (Liste, vorbelegt), bestimmte Nutzer, bestimmte Wörter |
| Look | Hintergrund keiner / Box pro Nachricht / Box um den Chat, Farbe, Deckkraft, Rundung; Einblend-Animation; Erstnachrichten hervorheben |
| Chat-Ereignisse | je Ereignis *Kopfzeile + Nachricht* / *nur die Nachricht* / *ausblenden* und der Text der Kopfzeile; auch ohne eigene Nachricht zeigen; Farbe; Ankündigungen in Twitch-Farbe |

## Chat-Ereignisse (Serie, Abo, Ankündigung …)

Manche Twitch-Meldungen sind keine normalen Chat-Nachrichten, obwohl der Zuschauer etwas dazuschreiben kann.
Der Chat zeigt sie mit einer **Kopfzeile** über der Nachricht:

| Ereignis | Streamer.bot-Ereignis | Standard-Kopfzeile | Twitch-Original |
|---|---|---|---|
| Zuschauer-Serie | `Twitch.WatchStreak` | 🔥 {name} schaut seit {anzahl} Streams ohne Unterbrechung zu! | „Tommi3006 watched 5 consecutive streams this month and sparked a watch streak!“ |
| Neues Abo | `Twitch.Sub` | ⭐ {name} hat abonniert[ ({stufe})]! | „Tommi3006 subscribed at Tier 1.“ |
| Resub | `Twitch.ReSub` | ⭐ {name} ist seit {monate} Monaten dabei[ – {serie} Monate am Stück]! | „… They've subscribed for 12 months, currently on a 5 month streak!“ |
| Ankündigung | `Twitch.Announcement` | 📣 Ankündigung | „Announcement“ (farbig) |
| Bits-Abzeichen | `Twitch.BitsBadgeTier` | 💎 {name} hat das {stufe}-Bits-Abzeichen freigeschaltet! | „Tommi3006 just earned a new 1K Bits badge!“ |
| Kanalpunkte mit Text | `Twitch.RewardRedemption` | 🎁 {name} löst „{belohnung}“ ein[ ({kosten} Punkte)] | „Tommi3006 redeemed Lied wünschen 500“ |
| Cheer | (Chat-Nachricht mit Bits) | 💎 {name} cheert {bits} Bits! | – („Cheer100“ in der Nachricht) |

- Texte, Platzhalter und Schalter: **Widgets → Chat → Chat-Ereignisse** (pro Overlay überschreibbar). In der
  Beschreibung jedes Felds steht der Original-Text von Twitch mit Beispieldaten. `[ … ]` erscheint nur, wenn alle
  Platzhalter darin einen Wert haben (z. B. die Serie bei Resubs nur, wenn der Zuschauer sie teilt).
- Kanalpunkte-Einlösungen mit Text schickt Twitch zusätzlich als Chat-Nachricht – beide werden zu **einer**
  Nachricht zusammengeführt. Einlösungen ohne Text erscheinen nicht im Chat (wie bei Twitch).
- Testen: **Verwaltung → Chat → Test → Art**.

> [!NOTE]
> Die Ereignisse wurden mit den Feldern aus der Streamer.bot-Dokumentation umgesetzt, aber noch nicht mit echten
> Twitch-Daten geprüft. Stimmt eine Zahl oder ein Name nicht: **Verwaltung → Chat → Letzte Rohdaten** kopieren.

Gelöschte Nachrichten, Timeouts, Bans und `/clear` entfernen die Nachrichten automatisch.

## GIFs separat: Widget „Chat-GIFs“

GIFs aus dem Chat (z. B. von Tier-2/3-Subs) lassen sich getrennt vom Chat anzeigen – frei positioniert, mit
eigener Anzeigezeit, Anzahl gleichzeitig und Warteschlange: Browserquelle `…/widget/chat-gifs/view`.
Im Chat-Widget dann „GIFs: nicht im Chat“ wählen.

> [!NOTE]
> Wie Streamer.bot Twitch-GIFs genau überträgt, ließ sich bei der Entwicklung nicht live prüfen. Der Server sucht
> in den Ereignisdaten nach Bild-Adressen (Felder wie `gif`, `image`, `media`, `sticker`, `attachment`).
> Erscheint ein GIF nicht: **Verwaltung → Chat → Letzte Rohdaten** zeigt das Ereignis – diese Daten helfen beim Anpassen.

## Emotes

- **Twitch-Emotes** kommen direkt von Streamer.bot.
- **7TV, BTTV, FFZ** lädt der Alert-Server selbst (globale + Kanal-Emotes) und aktualisiert sie alle 30 Minuten.
  Dafür braucht der Server Internet. Die Kanal-ID holt er von Streamer.bot (oder sie wird in der Verwaltung eingetragen).
- „Emotes animiert: aus“ zeigt Twitch- und 7TV-Emotes als Standbild.

## Für eigene Widgets

Jedes Widget kann den Chat nutzen (siehe [widgets.md](widgets.md#chat-in-eigenen-widgets)):
`AlertServer.on('chat', fn)`, `AlertServer.on('chat-delete', fn)`, `AlertServer.chat.history()`.

## Fehlersuche

| Problem | Lösung |
|---|---|
| Status „getrennt … nicht erreichbar“ | WebSocket-Server in Streamer.bot gestartet? Address `0.0.0.0`? Firewall? IP des Gaming-PCs richtig? |
| „Passwort falsch“ | Passwort in Streamer.bot (*WebSocket Server → Authentication*) und in der Verwaltung vergleichen |
| Chat leer, Status verbunden | In Twitch schreiben – oder unter *Chat → Test* eine Testnachricht senden. Filter (Bots, `!`) prüfen |
| 7TV/BTTV/FFZ fehlen | Unter *Chat* steht, wie viele geladen sind und ob ein Fehler auftrat (Internet am Server?) |
| Quelle zeigt falsche Größe | Adresse prüfen (`/overlay/<name>`); die Einstellungen gelten pro Overlay |
