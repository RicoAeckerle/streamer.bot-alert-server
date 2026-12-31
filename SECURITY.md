# Sicherheitshinweise

> [!CAUTION]
> **Dieser Dienst ist ausschließlich für den Betrieb im eigenen, lokalen Netzwerk gedacht.**
> Stelle ihn **niemals öffentlich im Internet bereit**. Du bist selbst dafür verantwortlich,
> den Container vor unbefugtem Zugriff zu schützen.

## Warum?

| Punkt | Bedeutung |
|---|---|
| **Die Adressen für Streamer.bot, OBS und Widgets sind absichtlich ohne Passwort erreichbar** | `/alert`, `/event`, `/overlay`, `/skip`, `/clear`, `/media/…`, `/widget/…` (Start/Stopp), `/widgets/…`, `/widget-api/…` (inkl. Widget-Speicher) und `/session/…` (Stream-Protokoll). So können Streamer.bot, OBS und das Stream Deck sie ohne Anmeldung nutzen. Wer sie erreicht, kann aber Alerts und Ereignisse auslösen, Widgets starten und stoppen, die Warteschlange leeren, das Stream-Protokoll (z. B. Namen deiner Chatter) lesen oder löschen und sieht deine Medien. |
| **Keine Verschlüsselung (HTTP)** | Der Server spricht reines HTTP. Das Admin-Passwort und das Anmelde-Cookie gehen unverschlüsselt durchs Netz. |
| **Ein einziges Admin-Passwort** | Es gibt keine Benutzerverwaltung, keine Zwei-Faktor-Anmeldung und nur einen einfachen Schutz gegen Durchprobieren. |
| **Datei-Uploads** | Wer in der Verwaltung angemeldet ist, kann Dateien bis zur eingestellten Größe auf deinen Server laden. |
| **Chat-Verbindung** | Der Server verbindet sich zum WebSocket-Server von Streamer.bot. Dieser sollte nur im Heimnetz erreichbar sein (Firewall: nur privates Netzwerk); mit Passwort ist er zusätzlich geschützt. `/chat/history` (letzte Chatnachrichten) ist wie die anderen Overlay-Adressen ohne Passwort lesbar. |
| **Freigaben** | Mit „Nur freigegebene Absender“ dürfen nur freigegebene Systeme (IP) oder Schlüssel Alerts, Ereignisse, Überspringen/Leeren, Widget-Start/-Stopp und das Zurücksetzen des Stream-Protokolls auslösen. Anschauen bleibt offen. IP-Adressen lassen sich im lokalen Netz fälschen und Schlüssel gehen unverschlüsselt (HTTP) durchs Netz – die Freigaben ersetzen die Netzwerk-Empfehlungen unten nicht. |
| **Webansichten** | Standardmäßig aus. „Freie“ Ansichten kann jeder aus den erlaubten Netzen öffnen; „geschützte“ brauchen das Admin-Passwort, ein eigenes Passwort der Ansicht oder ein in der Verwaltung freigegebenes Gerät (Schlüssel im Cookie, widerrufbar). Knöpfe (Streamer.bot-Aktionen, Pause, Überspringen …) funktionieren nur in geschützten Ansichten. Die Anmeldung öffnet nie die Verwaltung. Chatdaten sind unabhängig davon über die Overlay-Adressen lesbar. |
| **KI-Zugriff (MCP)** | Standardmäßig aus. Eingeschaltet kann jedes Programm mit dem Zugangsschlüssel – je nach Stufe – Alerts, Medien, Widgets und CSS lesen, ändern oder löschen und (wenn erlaubt) Live-Aktionen auslösen. Den Schlüssel wie ein Passwort behandeln; die Verbindung ist unverschlüsselt (HTTP). Nur die Stufe freischalten, die du brauchst. |
| **Widgets und HTML-Medien führen JavaScript aus** | Ein Widget bzw. eine HTML-Datei unter *Medien* (HTML-Alert) ist eine Webseite mit beliebigem Code. Es läuft in OBS und in der Verwaltung (Vorschau) und kann alle Adressen dieses Servers aufrufen. Installiere nur Widgets aus Quellen, denen du vertraust, und sieh dir fremden oder KI-generierten Code vorher an. |

## Pflicht-Empfehlungen

1. **Keine Portfreigabe** (Port-Forwarding) im Router für den Port des Containers.
2. **Nicht** über einen öffentlich erreichbaren Reverse-Proxy, Cloudflare Tunnel o. Ä. veröffentlichen.
3. Ein **starkes, einzigartiges `ADMIN_PASSWORD`** verwenden, das du nirgendwo anders nutzt.
4. Unter **Freigaben** die Sperre „Nur freigegebene Absender“ einschalten und nur deine Systeme/Schlüssel freigeben.
5. Den eingebauten Netzwerkfilter **`ALLOWED_NETWORKS`** aktiv lassen. Standardmäßig sind nur private Netze erlaubt.
   Du kannst ihn weiter einschränken, z. B. auf `192.168.178.0/24`.
   `ALLOWED_NETWORKS=all` schaltet den Filter ab und ist **nicht empfohlen**.
6. Nur **vertrauenswürdige Widgets und HTML-Dateien** installieren bzw. hochladen – das gilt auch für alles,
   was eine KI über die MCP-Schnittstelle anlegt.
7. **KI-Zugriff** nur bei Bedarf und nur in der nötigen Stufe einschalten; bei Verdacht den Zugangsschlüssel neu erzeugen.
8. Den Ordner `/data` regelmäßig **sichern** (Verwaltung → Einrichtung → Sicherung, automatisch nach `/data/sicherungen`).
   Sicherungs-Dateien enthalten standardmäßig **Zugangsdaten** (Streamer.bot-Passwort, KI-Schlüssel,
   Absender-Schlüssel, Webansicht-Passwörter) – sicher aufbewahren, nicht weitergeben, oder „Ohne Zugangsdaten“ wählen.
   Nur Sicherungen aus vertrauenswürdiger Quelle zurückspielen: sie können Widgets und HTML-Dateien enthalten.

## Windows-Installation

- Ohne das Häkchen „Zugriff von anderen Geräten“ nimmt der Server nur Verbindungen von diesem PC an.
- Mit Häkchen gilt die Firewall-Regel **nur für das Netzwerkprofil „Privat“** – in einem öffentlichen Netz (z. B.
  fremdes WLAN) ist der Server nicht erreichbar. Das Heimnetz unter Windows auf „Privat“ stellen.
- Ohne Passwort (erster Start, „Passwort zurücksetzen“) kann es nur **am PC selbst** (`localhost`) vergeben werden.
- „Nach der Anmeldung“: Der Server läuft mit deinem Windows-Konto, ohne Administratorrechte. „Mit Windows“: als Aufgabe
  mit dem eingeschränkten Konto „Lokaler Dienst“; Programm und Einstellungen sind nur für Administratoren änderbar.
- Das Setup ist nicht digital signiert. Lade es nur von der Release-Seite dieses Repositorys und vergleiche im Zweifel
  die dort angegebene Prüfsumme (SHA256).

## Zugriff von unterwegs

Falls nötig, **nur über ein VPN** (z. B. WireGuard oder Tailscale) oder einen Reverse-Proxy **mit eigener
Anmeldung und HTTPS**, der nur für dich erreichbar ist. Tailscale-Adressen (`100.64.0.0/10`) sind im
Netzwerkfilter bereits erlaubt.

## Was der eingebaute Netzwerkfilter kann – und was nicht

- Er lehnt Anfragen von IP-Adressen außerhalb von `ALLOWED_NETWORKS` mit `403` ab.
- Er ist ein **zusätzliches Sicherheitsnetz** und **ersetzt keine Firewall**.
- Hinter einem Reverse-Proxy sieht der Server nur die IP des Proxys. Der Filter schützt dann nicht mehr.

## Haftung

Die Software wird ohne Gewähr bereitgestellt. Betrieb und Absicherung liegen in der Verantwortung
des jeweiligen Betreibers.

## Sicherheitsprobleme melden

Bitte **kein öffentliches Issue** anlegen. Nutze die private Meldefunktion von GitHub
(*Security → Report a vulnerability*) oder kontaktiere den Betreiber des Repositorys direkt.
