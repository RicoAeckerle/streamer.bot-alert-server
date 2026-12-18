# Chat-Overlay (aus Streamer.bot)

Der Alert-Server holt den Twitch-Chat über den **WebSocket-Server von Streamer.bot** und zeigt ihn mit dem
eingebauten Widget **„Chat“** an – mit Abzeichen, Twitch-, 7TV-, BTTV- und FFZ-Emotes, GIFs und Filtern.
Für verschiedene Szenen gibt es **Profile** (z. B. „klein“ im Gameplay, „gross“ im Just-Chatting).

```
Gaming-PC                          Unraid                                   Stream-PC (OBS)
Streamer.bot WebSocket :8080  ◄──  Alert-Server (eine Verbindung)  ──SSE──►  /widget/chat/view?profil=klein
                                   bereitet auf, merkt sich Verlauf          /widget/chat/view?profil=gross
```

## Einrichten

1. **Streamer.bot** (Gaming-PC): *Servers/Clients → WebSocket Server*
   - Address `0.0.0.0` (bei `127.0.0.1` ist er nur auf dem Gaming-PC selbst erreichbar), Port `8080`, Endpoint `/`
   - ✅ *Auto Start*, dann *Start Server*
   - Optional *Authentication* mit Passwort
   - Fragt die Windows-Firewall: Zugriff im **privaten** Netzwerk erlauben
2. **Verwaltung → Chat**: Adresse des Gaming-PCs, Port und ggf. Passwort eintragen, „Chat aus Streamer.bot holen“
   anhaken, speichern. Der Status springt auf **verbunden**.
3. **OBS**: Browserquelle 1920 × 1080 mit `http://UNRAID-IP:8787/widget/chat/view?profil=standard`.
4. Aussehen einstellen: **Verwaltung → Widgets → Chat** (Einstellungen, Position per Maus in der Vorschau).

Der Chat läuft immer (kein Starten nötig) und erscheint standardmäßig **nicht** im Haupt-Overlay – er wird
über eigene Browserquellen eingebunden. Wer ihn im Haupt-Overlay will, schaltet dort „im Haupt-Overlay anzeigen“ ein.

## Profile: verschiedene Größen je Szene

Im Widget-Editor oben **Profil → „+ Neu“** (Kopie des gewählten Profils), z. B. `gross`. Einstellungen und
Position unten gelten dann für dieses Profil. In OBS bekommt jede Szene ihre eigene Browserquelle:

| Szene | Browserquelle |
|---|---|
| Gameplay | `…/widget/chat/view?profil=standard` |
| Just Chatting | `…/widget/chat/view?profil=gross` |

**Warum eigene Quellen statt Umschalten per Streamer.bot-Trigger?** Das Umschalten passiert in OBS sofort und ohne
Umweg, Szenenübergänge bleiben sauber, und es braucht keine OBS-Verbindung in Streamer.bot. Mit
✅ *Quelle herunterfahren, wenn nicht sichtbar* läuft immer nur die sichtbare Quelle – beim Einblenden schickt der
Server die letzten Nachrichten sofort mit, der Chat ist also nie leer.

Wer trotzdem lieber **eine** Quelle umschaltet: `GET /widget/chat/profil?name=gross` setzt das Profil des
Haupt-Overlays (z. B. per Streamer.bot *Fetch URL* bei einem Szenenwechsel-Trigger).

## Einstellungen (pro Profil)

| Bereich | Einstellungen |
|---|---|
| Anzeige | Anzeigezeit pro Nachricht (Sekunden, 0 = immer), maximale Anzahl, neue Nachrichten unten/oben, Textausrichtung, Breite/Höhe des Bereichs |
| Schrift | Größe, Schriftart (Auswahl oder eigener Name, optional von Google Fonts), fett, Farbe, Kontur, Abstand |
| Namen | anzeigen, Twitch-Farbe oder eigene, Nachricht unter dem Namen |
| Abzeichen | einzeln: Broadcaster, Moderator, VIP, Sub/Founder (deine Sub-Badges), andere |
| Emotes | Twitch, 7TV, BTTV, FFZ einzeln, animiert ja/nein, Größe |
| GIFs | im Chat anzeigen oder nicht (dann z. B. nur im Widget „Chat-GIFs“); Bild-Links als Bild von niemandem / Mods+VIPs / Subs / allen |
| Filter | `!`-Befehle (*nur* reine Befehle wie `!lurk` / *immer* wenn die Nachricht mit einem Befehl beginnt / *nie*), Bots (Liste, vorbelegt), bestimmte Nutzer, bestimmte Wörter |
| Look | Hintergrund keiner / Box pro Nachricht / Box um den Chat, Farbe, Deckkraft, Rundung; Einblend-Animation; Erstnachrichten hervorheben |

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
| Quelle zeigt falsche Größe | Adresse mit `?profil=…` prüfen; ohne Profil gilt das aktive Profil |
