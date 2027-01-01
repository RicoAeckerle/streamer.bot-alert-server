# KI-Zugriff (MCP)

Der Alert-Server hat eine **MCP-Schnittstelle** ([Model Context Protocol](https://modelcontextprotocol.io)).
Damit können KI-Programme auf deinen Rechnern im Heimnetz – z. B. **Claude Code**, **Claude Desktop**, Cursor,
VS Code oder LM Studio – Alerts, Medien, Widgets und das Aussehen lesen und, wenn du es erlaubst, anlegen,
ändern und löschen. Beispiele:

- „Leg für alle empfangenen Ereignisse passende Alerts an.“
- „Bau mir einen HTML-Alert für Check-ins mit Name und Zähler und richte ihn ein.“
- „Mach den Text vom Follow-Alert größer und schieb ihn nach oben.“
- „Bau ein Widget, das unten eine Laufschrift mit den letzten Followern zeigt.“

> [!IMPORTANT]
> Die Schnittstelle ist **nur im Heimnetz** erreichbar (wie der ganze Server, siehe [SECURITY.md](../SECURITY.md))
> und braucht einen **Zugangsschlüssel**. Claude im Browser (claude.ai) kann deshalb **nicht** zugreifen – nutze
> Claude Code oder Claude Desktop auf einem PC im selben Netz.

## Einschalten

Verwaltung → **KI-Zugriff**:

| Stufe | Die KI darf … |
|---|---|
| **Aus** | nichts (Standard) |
| **Lesen** | Alerts, Medien, Widgets, CSS, Verlauf, Stream-Protokoll lesen |
| **Anlegen** | zusätzlich Neues anlegen: Alerts, HTML-/SVG-Dateien, Uploads (bis 20 MB), Widgets – Bestehendes bleibt unangetastet |
| **Bearbeiten** | zusätzlich Bestehendes ändern: Alerts, Dateien, Widgets, Einstellungen, Position, CSS – ohne Löschen |
| **Bearbeiten + Löschen** | zusätzlich Alerts, Dateien und Widgets löschen |

Zusätzlich, unabhängig von der Stufe: **Live-Aktionen erlauben** – Test-Alerts an OBS senden, Ereignisse senden,
Widgets starten/stoppen, Pausieren, Überspringen. Das wirkt sofort im Stream und ist standardmäßig aus.

Werkzeuge, die die Stufe nicht erlaubt, werden der KI gar nicht erst angeboten (und auf dem Server zusätzlich
abgelehnt). Änderungen der Stufe gelten sofort.

### Sicherheitsnetz

- **Sicherungen:** Vor jeder Änderung durch die KI wird der bisherige Stand der betroffenen Dateien gesichert
  (die letzten 20, `config/backups/`). In der Verwaltung setzt **Wiederherstellen** genau diesen Stand zurück –
  auch Dinge, die die KI neu angelegt hat, verschwinden dann wieder. Dateien über 50 MB (z. B. große Videos)
  werden beim Löschen nicht mitgesichert; die Verwaltung markiert das mit ⚠️.
- **Protokoll:** Jede ändernde Aktion und jede abgelehnte Aktion steht im Protokoll (Verwaltung) und im Container-Log.
- **Zugangsschlüssel** neu erzeugen sperrt alle bisher verbundenen Programme aus.

## Verbinden

Die Verwaltung zeigt unter **KI-Zugriff → Verbinden** alle Befehle mit Adresse und Schlüssel zum Kopieren.

### Claude Code

Claude Code installieren (Windows, Mac, Linux): <https://code.claude.com/docs/en/setup>. Dann im
Terminal (unter Windows z. B. PowerShell) einmal:

```bash
claude mcp add --transport http --scope user alert-server http://UNRAID-IP:8787/mcp --header "Authorization: Bearer DEIN_SCHLÜSSEL"
```

Prüfen mit `claude mcp list` bzw. in Claude Code mit `/mcp`. `--scope user` macht den Server in allen
Projekten verfügbar.

### Claude Desktop

Claude Desktop startet MCP-Server nur lokal. Deshalb gibt es eine kleine **Erweiterung** als Brücke:

1. Verwaltung → KI-Zugriff → **Erweiterung herunterladen (.mcpb)** – die Adresse des Servers ist vorbelegt.
2. Datei doppelklicken (oder in *Einstellungen → Erweiterungen* ziehen) → *Installieren*.
3. Den **Zugangsschlüssel** eintragen und die Erweiterung aktivieren.

Die Erweiterung braucht kein separates Node.js (Claude Desktop bringt es mit). Alternativ mit installiertem
Node.js: `alert-server-mcp-bridge.js` aus der Verwaltung herunterladen und in `claude_desktop_config.json`
eintragen (Beispiel steht in der Verwaltung).

### Andere Programme

Transport **Streamable HTTP**, Adresse `http://UNRAID-IP:8787/mcp`, Header `Authorization: Bearer <Schlüssel>`:

```json
{
  "mcpServers": {
    "alert-server": {
      "type": "http",
      "url": "http://UNRAID-IP:8787/mcp",
      "headers": { "Authorization": "Bearer DEIN_SCHLÜSSEL" }
    }
  }
}
```

Programme, die nur stdio können, nutzen die Brücke (`ALERT_SERVER_URL` und `ALERT_SERVER_TOKEN` als
Umgebungsvariablen, `node alert-server-mcp-bridge.js`).

## Für die KI: Arbeitsweise

Diese Infos bekommt der KI-Client beim Verbinden auch direkt vom Server (MCP-`instructions`, Ressourcen und Prompts).

1. Zuerst **`server_info`** aufrufen: Version, Leinwand (Standard 1920 × 1080), freigeschaltete Stufe, Live-Aktionen.
2. Vor dem Bauen von Widgets oder HTML-Alerts die **Ressourcen** lesen:
   - `alertserver://docs/overlay-typen` – Anforderungen an Video, Audio, Bild, Text, HTML-Alert und Widget
   - `alertserver://docs/widgets` – `widget.json`, SDK (`/widget-sdk.js`), Ereignisse, Stream-Protokoll
   - `alertserver://docs/ki-prompt-widget` – verbindliche Vorgaben für generierte Widgets und HTML-Alerts
   - `alertserver://sdk/widget-sdk.js` – Quelltext des SDK
3. Fertige **Prompts**: `html_alert_bauen`, `widget_bauen`, `alert_einrichten`.
4. Begriffe:
   - **Alert** = Medium (Video/Sound/Bild/HTML) + Text-Vorlage (`{user}`, `{user|Ersatz}`, `**hervorheben**`), läuft
     in einer **Warteschlange**. Name = `alertName` aus Streamer.bot.
   - **HTML-Alert** = HTML-Datei in den Medien, im Alert angehakt; Werte über `htmlParams`
     (`name={user}&count={count}` → `datei.html?name=…&count=…`) oder `AlertServer.vars`.
   - **Widget** = HTML/JS-Ordner mit `index.html` (+ `widget.json`), läuft parallel in den Ebenen `background`
     oder `persistent` unter den Alerts.
   - **Position:** `x`/`y` = Mittelpunkt in Pixeln auf der Leinwand (`server_info.canvas`, Standard 1920 × 1080),
     `scale` in Prozent; Medien im Overlay auch `w`/`h` in Pixeln. Dynamische Widgets (`size` in widget.json,
     z. B. Chat) ändern ihre Größe über die Größenfelder statt über `scale`.
   - **Zeiten** in Sekunden.
5. Live-Aktionen (`send_test_alert`, `start_widget` …) nur auf ausdrücklichen Wunsch des Nutzers.

## Werkzeuge

| Werkzeug | Stufe | Zweck |
|---|---|---|
| `server_info` | Lesen | Version, Leinwand, Stufe, Anzahl, Hinweise |
| `list_alerts`, `get_alert` | Lesen | Alerts mit Vorlagen, Medien, Position, empfangenen Variablen |
| `render_alert` | Lesen | Variablen einsetzen und Ergebnis zeigen (spielt nichts ab) |
| `list_unknown_alerts` | Lesen | von Streamer.bot empfangene, noch nicht angelegte Alerts mit Variablen |
| `list_media`, `read_media_text` | Lesen | Medien und Ordner (Name = Pfad, z. B. `Raids/raid.webm`); Inhalt von HTML-/SVG-Dateien |
| `list_widgets`, `get_widget`, `read_widget_file` | Lesen | Widgets, Manifest, Einstellungen, Dateien |
| `get_css` | Lesen | eigenes CSS |
| `get_session_events`, `get_queue` | Lesen | Stream-Protokoll, Warteschlange und Verlauf |
| `get_chat` | Lesen | Status der Streamer.bot-Verbindung, letzte Chatnachrichten |
| `create_alert` | Anlegen | neuer Alert |
| `create_media_text` | Anlegen | neue HTML-/SVG-Datei (z. B. HTML-Alert) |
| `upload_media` | Anlegen | Datei als Base64 hochladen (max. 20 MB; Überschreiben nur mit Stufe Bearbeiten) |
| `create_widget` | Anlegen | neues Widget aus Dateien |
| `list_overlays`, `get_overlay` | Lesen | Overlays (Zusammenstellungen je Browserquelle) mit ihren Widget-Instanzen und Alert-Zielen |
| `list_alert_targets` | Lesen | Alert-Ziele (welche Overlays welche Alerts zeigen) |
| `create_overlay` | Anlegen | neues Overlay (leer oder als Kopie), Adresse `/overlay/<name>` |
| `list_sb_events` | Lesen | Ereignisbibliothek: Streamer.bot-Ereignisarten und ihre Variablen (für WebSocket-Alerts) |
| `get_credits` | Lesen | Credits aus Streamer.bot |
| `list_views`, `get_view` | Lesen | Webansichten (Monitoring, `/ansicht/<link>`) mit Elementen und den verfügbaren Elementtypen |
| `create_view` | Anlegen | neue Webansicht (Name, Größe, Zugriff, Alerts, Elemente) |
| `update_view`, `set_views_enabled` | Bearbeiten | Webansicht ändern (Elementliste ersetzen), Funktion ein-/ausschalten |
| `update_alert` | Bearbeiten | Felder ändern (Position und Testwerte werden zusammengeführt), umbenennen |
| `write_media_text`, `rename_media` | Bearbeiten | HTML/SVG überschreiben, Dateien umbenennen (Alerts werden angepasst) |
| `write_widget_files`, `update_widget_settings`, `update_widget_display` | Bearbeiten | Widget-Dateien, Standard-Einstellungen und Position der Einzelansicht |
| `add_overlay_widget`, `update_overlay_widget`, `update_overlay` | Bearbeiten | Widget in ein Overlay einfügen, Instanz positionieren, einzelne Einstellungen überschreiben bzw. wieder erben (`inherit`), Alert-Ziele (`alertTargets`) bzw. Alerts an/aus, umbenennen |
| `manage_alert_targets` | Bearbeiten | Alert-Ziele anlegen, umbenennen, löschen |
| `set_css` | Bearbeiten | CSS ersetzen |
| `delete_alert`, `delete_media`, `delete_widget`, `delete_widget_file`, `remove_overlay_widget`, `delete_overlay`, `delete_view` | Löschen | Löschen |
| `send_test_alert`, `send_event`, `start_widget`, `stop_widget`, `set_paused`, `skip_current_alert` | Live | wirkt sofort im Stream |

Jede ändernde Antwort enthält eine `backupId` (die zugehörige Sicherung in der Verwaltung).

## Technik

- Endpunkt `POST /mcp`, JSON-RPC 2.0, Antworten als `application/json` (kein Server-Stream; `GET` → 405).
- Protokollversionen 2024-11-05 bis 2025-11-25.
- Anfragen mit fremdem `Origin`-Header werden abgelehnt (Schutz gegen Webseiten im Browser).
- Nach 10 falschen Schlüsseln wird die IP für eine Minute gesperrt.
- Einstellungen: `config/mcp.json`, Protokoll: `config/mcp-log.json`, Sicherungen: `config/backups/`.
- Umgebungsvariablen: `MCP_MAX_UPLOAD_MB` (20), `BACKUPS_MAX` (20), `BACKUP_FILE_MAX_MB` (50).
