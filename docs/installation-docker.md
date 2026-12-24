# Installation mit Docker (andere Systeme)

Getestet ist der Container auf **Unraid**. Er läuft aber auf jedem Linux-Docker-Host (amd64), z. B. Synology,
TrueNAS, ein Mini-PC oder Docker Desktop.

**docker compose:** [`docker-compose.yml`](../docker-compose.yml) herunterladen, Passwort, Tag und Pfad anpassen, dann:
```bash
docker compose up -d
```

**docker run:**
```bash
docker run -d --name streamerbot-alert-server --restart unless-stopped -p 8787:8787 -e ADMIN_PASSWORD=bitte-aendern -e PUID=1000 -e PGID=1000 -e TZ=Europe/Berlin -v /pfad/zu/alert-daten:/data ghcr.io/ricoaeckerle/streamer.bot-alert-server:latest
```

- `PUID`/`PGID`: Benutzer, dem die Dateien im Datenordner gehören sollen (`id` zeigt sie an; Unraid: 99/100).
- Der Datenordner (`/data`) enthält **alles**, was du sichern musst.
- **Update:** `docker compose pull && docker compose up -d` bzw. Container mit dem neuen Image neu anlegen.
  Der Datenordner bleibt erhalten.
- Port **nicht** ins Internet freigeben, siehe [SECURITY.md](../SECURITY.md).

> [!NOTE]
> Solange es noch keine freigegebene Version gibt, existiert `:latest` noch nicht – dann `:beta` verwenden
> (siehe [Updates und Kanäle](updates.md)).

Alle Einstellungen per Umgebungsvariable: [Einstellungen](konfiguration.md)

## Weiter
[OBS einrichten](obs.md) → [Streamer.bot verbinden und Alerts anlegen](alerts.md)

---
[← Zur Doku-Übersicht](README.md)
