# Installation unter Windows (ohne Docker)

Für einen Windows-PC ohne Server – z. B. direkt auf dem Stream-PC.

**Kostenlos, Open Source (MIT), mit KI entwickelt.** Das Setup ist nicht digital signiert, siehe
[Wenn etwas klemmt](#wenn-etwas-klemmt).

## Installieren

1. Auf der [Download-Seite](https://github.com/RicoAeckerle/streamer.bot-alert-server/releases) bei der gewünschten Version **`AlertServer-Setup.exe`** herunterladen und starten.
2. Windows zeigt „Der Computer wurde durch Windows geschützt“ → *Weitere Informationen → Trotzdem ausführen*.
3. **Wann soll der Alert-Server starten?**
   - **Nach meiner Anmeldung** (empfohlen): nur für dich, ohne Administratorrechte
   - **Mit Windows**, auch ohne Anmeldung: braucht einmal Administratorrechte
4. Port (8787) und Datenordner passen fast immer, dann die Auswahl:
   - **Symbol neben der Uhr** (vorausgewählt): Status, Verwaltung öffnen, Neustart, Update-Hinweis. Ohne Symbol läuft
     der Server in einem minimierten Fenster – es zu schließen, beendet ihn
   - **Zugriff von anderen Geräten** (zweiter PC, Tablet, Handy): öffnet die Windows-Firewall für das Netzwerkprofil
     „Privat“, fragt einmal nach Administratorrechten. Ohne Häkchen ist der Server nur von diesem PC aus erreichbar
5. Am Ende öffnet sich die Verwaltung. Dort vergibst du dein **Admin-Passwort**.

Voraussetzung: Windows 10 oder 11 (64 Bit). Das Setup enthält alles (auch Node.js) und lädt nichts nach.
Sicherheitshinweise: [SECURITY.md](../SECURITY.md#windows-installation)

### Vorhandene Installation (vor 0.8.2, `C:\AlertServer`)
Das Setup erkennt sie, fragt einmal nach Administratorrechten und ersetzt sie. Port, Kanal und Daten werden
übernommen, der Datenordner bleibt an seinem Platz.

## Wenn etwas klemmt

| Meldung | Was hilft |
|---|---|
| **„Der Computer wurde durch Windows geschützt“** (SmartScreen) | *Weitere Informationen → Trotzdem ausführen.* Kommt bei unsignierten Programmen, die noch wenige geladen haben. Normale Updates lösen sie nicht aus |
| **Virenscanner meldet oder entfernt eine Datei** | Am ehesten `AlertServerTray.exe` (das Symbol neben der Uhr): freigeben oder im Setup abwählen, der Server läuft auch ohne. Fehlt die Datei, startet der Server nicht mehr von selbst – *Startmenü → Alert-Server → Starten* geht weiterhin, die Verwaltung zeigt eine Warnung |
| **Ist meine Datei das Original?** | Prüfsumme vergleichen: In PowerShell `Get-FileHash AlertServer-Setup.exe`, der Wert steht bei der Version auf der Download-Seite |
| **Windows blockiert ohne „Trotzdem ausführen“** | Die *intelligente App-Steuerung* ist aktiv (*Windows-Sicherheit → App- & Browsersteuerung*). Sie erlaubt nur signierte oder bekannte Programme |
| **Zweiter PC oder Tablet kommt nicht drauf** | Setup erneut ausführen und „Zugriff von anderen Geräten“ anhaken; das Heimnetz muss unter Windows ein **privates Netzwerk** sein |
| **Port belegt** | Im Setup einen anderen Port eintragen, z. B. 8788 |
| **Server startet nicht** | *Startmenü → Alert-Server → Protokolle anzeigen* |

## Updates

Verwaltung → Einrichtung → *Updates*: Kanal und Modus „aus“, „anzeigen und fragen“ (Standard) oder
„automatisch, wenn kein Stream läuft“ (Stream nicht online, Warteschlange leer, 30 Minuten kein Alert – ist die
Verwaltung offen, wird vorher gefragt; „Später“ erinnert nach 24 Stunden). Die neue Version wird neben die alte
entpackt; startet sie nicht, geht es automatisch zurück. Von Hand: Startmenü → *Aktualisieren*.

Ein Update tauscht nur die Server-Dateien. Ändern sich Node.js oder das Symbol neben der Uhr, steht beim Update-Hinweis
ein Link zum **neuen Setup** – einfach darüber installieren, Daten und Einstellungen bleiben.

## Einstellungen ändern

- **Port, Datenordner, Symbol, Zugriff von anderen Geräten:** Setup erneut ausführen
- **Startart** (nach der Anmeldung / mit Windows): deinstallieren, Daten behalten, neu installieren und denselben
  Datenordner angeben. Kommt dabei „kann nicht geschrieben werden“, die Daten per
  [Sicherung](sicherung.md) mitnehmen

## Ordner

| | Nach der Anmeldung | Mit Windows |
|---|---|---|
| Programm | `%LocalAppData%\Programs\AlertServer` | `C:\Program Files\AlertServer` |
| Einstellungen, Server-Versionen, Protokolle | `%LocalAppData%\AlertServer` | `C:\ProgramData\AlertServer` |
| Daten (Vorgabe) | `%LocalAppData%\AlertServer\daten` | `C:\ProgramData\AlertServer\daten` |

## Admin-Passwort

Es liegt als Hash in `config\admin.json` im Datenordner. Ändern: Startmenü → *Passwort ändern*. *Passwort zurücksetzen*
löscht es – danach lässt sich ein neues **nur am PC selbst** vergeben (`http://localhost:8787/admin`), andere Geräte
sehen einen Hinweis.

## Befehle

`AlertServer.cmd` im Programmordner mit `start | stop | neustart | status | update | kanal latest|beta|dev | passwort |
passwort-zuruecksetzen | daten | log`. Dasselbe steht im Startmenü unter *Alert-Server*.

**Deinstallieren:** Startmenü oder *Einstellungen → Apps*. Die Daten bleiben, wenn du nicht anders wählst.

## Weiter
[OBS einrichten](obs.md) → [Streamer.bot verbinden und Alerts anlegen](alerts.md)

---
[← Zur Doku-Übersicht](README.md)
