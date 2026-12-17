# Sicherheitshinweise

> [!CAUTION]
> **Dieser Dienst ist ausschließlich für den Betrieb im eigenen, lokalen Netzwerk gedacht.**
> Stelle ihn **niemals öffentlich im Internet bereit**. Du bist selbst dafür verantwortlich,
> den Container vor unbefugtem Zugriff zu schützen.

## Warum?

| Punkt | Bedeutung |
|---|---|
| **`/alert`, `/overlay`, `/skip`, `/clear` sind absichtlich ohne Passwort erreichbar** | So können Streamer.bot, OBS und das Stream Deck sie ohne Anmeldung nutzen. Wer diese Adressen erreicht, kann aber Alerts auslösen, überspringen oder die Warteschlange leeren und sieht deine Medien. |
| **Keine Verschlüsselung (HTTP)** | Der Server spricht reines HTTP. Das Admin-Passwort und das Anmelde-Cookie gehen unverschlüsselt durchs Netz. |
| **Ein einziges Admin-Passwort** | Es gibt keine Benutzerverwaltung, keine Zwei-Faktor-Anmeldung und nur einen einfachen Schutz gegen Durchprobieren. |
| **Datei-Uploads** | Wer in der Verwaltung angemeldet ist, kann Dateien bis zur eingestellten Größe auf deinen Server laden. |

## Pflicht-Empfehlungen

1. **Keine Portfreigabe** (Port-Forwarding) im Router für den Port des Containers.
2. **Nicht** über einen öffentlich erreichbaren Reverse-Proxy, Cloudflare Tunnel o. Ä. veröffentlichen.
3. Ein **starkes, einzigartiges `ADMIN_PASSWORD`** verwenden, das du nirgendwo anders nutzt.
4. Den eingebauten Netzwerkfilter **`ALLOWED_NETWORKS`** aktiv lassen. Standardmäßig sind nur private Netze erlaubt.
   Du kannst ihn weiter einschränken, z. B. auf `192.168.178.0/24`.
   `ALLOWED_NETWORKS=all` schaltet den Filter ab und ist **nicht empfohlen**.
5. Den Ordner `/data` regelmäßig **sichern**.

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

Bitte **kein öffentliches Issue** anlegen, sondern den Betreiber des Repositorys direkt kontaktieren.
