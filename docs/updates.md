# Updates und Kanäle

## Image und Tags

Das Image ist öffentlich: `ghcr.io/ricoaeckerle/streamer.bot-alert-server` – es ist **keine Anmeldung** nötig.

| Tag | Inhalt | Für wen |
|---|---|---|
| `latest` | ausdrücklich freigegebene Version | alle (**Standard** überall: Unraid-Template, Compose, Windows-Installer, Update-Prüfung) |
| `beta` | zuletzt als nutzbar bestätigte Version | wer neue Funktionen früher möchte |
| `dev` | immer der neueste Build, ungetestet | Entwicklung und Tests |
| `0.1.0` … | eine feste Version | wer nichts automatisch aktualisieren will |

> [!NOTE]
> Solange es noch keine freigegebene Version gibt, existiert `latest` noch nicht. Dann im Template oder in der
> Compose-Datei `:beta` (bzw. `:dev`) eintragen. Der Windows-Installer und die Update-Prüfung nehmen in diesem Fall
> von selbst `beta` und wechseln nach der ersten Freigabe automatisch auf `latest`.

## Updates je System

| System | So geht's |
|---|---|
| **Unraid** | *Docker* → **Check for Updates** → **Update** |
| **Docker** | `docker compose pull && docker compose up -d` bzw. Container mit dem neuen Image neu anlegen |
| **Windows** | Verwaltung → Einrichtung → *Updates* (Abfrage oder automatisch) bzw. Startmenü → Alert-Server → *Aktualisieren* – Details: [Installation unter Windows](installation-windows.md#updates) |

Der Datenordner (`/data` bzw. `C:\AlertServer\daten`) bleibt bei jedem Update **vollständig erhalten**; ältere
Datenformate werden beim Start automatisch übernommen.

## Update-Hinweis in der Verwaltung
Die Verwaltung prüft regelmäßig, ob es im gewählten Kanal eine neuere Version gibt (*Einrichtung → Updates*).
Unter Docker/Unraid erscheint dann oben ein abschaltbarer Hinweis – aktualisiert wird wie oben in Unraid bzw. Docker.
Stelle dort denselben Kanal ein wie das Tag deines Containers. Solange es keine latest-Freigabe gibt, prüft die
Verwaltung automatisch `beta`.

---
[← Zur Doku-Übersicht](README.md)
