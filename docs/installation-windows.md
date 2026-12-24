# Installation unter Windows (ohne Docker)

Für einen Windows-PC ohne Server – z. B. direkt auf dem Stream-PC.

## Voraussetzungen
- Windows 10 oder 11, Administratorrechte für die Installation
- Internet während der Installation (Node.js und der Server werden von GitHub bzw. nodejs.org geladen)
- Kein Docker, kein WSL nötig

Sicherheitshinweise zur Windows-Installation: [SECURITY.md](../SECURITY.md#windows-installation)

## Installieren

1. **[`AlertServer-Installieren.cmd`](../windows/AlertServer-Installieren.cmd)** herunterladen (hängt auch an jedem
   Release) und doppelklicken. Windows fragt nach Administratorrechten; beim ersten Mal kommt die SmartScreen-Warnung
   „Unbekannter Herausgeber“ → *Weitere Informationen → Trotzdem ausführen* (das Skript ist nicht signiert).
2. Der Installer lädt das aktuelle Installationsskript von GitHub und fragt **Kanal** (`latest` = Standard, `beta`
   oder `dev`; ohne latest-Freigabe wird vorerst `beta` installiert), **Port** (8787), **Datenordner** (`C:\AlertServer\daten`) und das **Admin-Passwort** (leer = eines erzeugen).
3. Er installiert ein **portables Node.js 22** (kein Docker, kein WSL), die Version des Kanals, eine **Windows-Aufgabe**
   (startet beim Systemstart, schon vor der Anmeldung, Neustart bei Absturz), eine **Firewall-Regel** für die
   gewählten Netzwerkprofile (Vorgabe: nur **„Privat“**; „Domäne“ und „Öffentlich“ fragt er einzeln, Vorgabe Nein) und
   Verknüpfungen: Desktop „Alert-Server Verwaltung“, Startmenü „Alert-Server“ mit
   Aktualisieren, Starten, Stoppen, Neu starten, Status, Passwort ändern/zurücksetzen, Protokolle, Deinstallieren.
4. Erneut ausführen = reparieren/aktualisieren – Daten und Einstellungen bleiben.

## Updates

Verwaltung → Einrichtung → *Updates*: Kanal und Modus „aus“, „anzeigen und fragen“ (Standard) oder
„automatisch, wenn kein Stream läuft“ (Stream nicht online, Warteschlange leer, 30 Minuten kein Alert – ist die
Verwaltung offen, wird vorher gefragt; „Später“ erinnert nach 24 Stunden). Die neue Version wird neben die alte
entpackt; startet sie nicht, geht es automatisch zurück. Von Hand: Startmenü → *Aktualisieren*.

## Admin-Passwort

Es liegt als Hash in `daten\config\admin.json`. Ändern: Startmenü → *Passwort ändern* bzw.
`C:\AlertServer\AlertServer.cmd passwort`. *Passwort zurücksetzen* löscht es – danach lässt sich ein neues **nur am PC
selbst** vergeben (`http://localhost:8787/admin`), andere Geräte sehen einen Hinweis.

## Befehle

`C:\AlertServer\AlertServer.cmd` mit `start | stop | neustart | status | update | kanal latest|beta|dev | passwort |
passwort-zuruecksetzen | log | deinstallieren` (Deinstallieren behält die Daten, wenn du nicht anders wählst).

## Weiter
[OBS einrichten](obs.md) → [Streamer.bot verbinden und Alerts anlegen](alerts.md)

---
[← Zur Doku-Übersicht](README.md)
