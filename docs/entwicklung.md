# Entwicklung

- **Versionierung:** `MAJOR.MINOR.PATCH` (aktuell 0.x = Entwicklungsphase). Die Version steht in `package.json`.
- **Build nur auf ausdrückliche Anforderung:** Normale Commits bauen nichts. Gebaut wird nur, wenn ausdrücklich
  angestoßen – über einen von drei „Auslöse-Branches“ oder einen Versions-Tag:

  | Aktion | Befehl | Ergebnis |
  |---|---|---|
  | **Bauen** | `git push origin main:release` | Version aus `package.json` → `:<version>` + `:dev`, Tag `v<version>` und GitHub-Release (Vorabversion) werden automatisch angelegt |
  | **Als Beta freigeben** | `git push origin main:beta` | `:beta` zeigt auf die Version aus `package.json` (ohne neuen Build) |
  | **Freigeben** | `git push origin main:latest` | `:latest` zeigt auf die Version, GitHub-Release wird als „Latest“ markiert |

  1. Vorher Version in `package.json` erhöhen und `CHANGELOG.md` ergänzen, dann nach `main` pushen.
  2. Eine schon gebaute Version wird nicht erneut gebaut (der Lauf bricht mit Hinweis ab).
  3. Eine ältere Version freigeben: deren Tag pushen, z. B. `git push -f origin v0.1.0^{commit}:refs/heads/beta`,
     oder unter *Actions → „Version freigeben“ → Run workflow* Version und Kanal wählen.
  4. Alternativ zum Branch `release`: auf GitHub unter *Releases → Draft a new release* den Tag `v<version>` anlegen.
- **Lokal starten:** `ADMIN_PASSWORD=test npm start` (Daten landen in `./data/`), Syntaxprüfung: `npm run check`
- **Datenformat:** Die JSON-Dateien in `config/` haben ein Feld `version`. Formatänderungen werden beim Start
  automatisch migriert, damit Updates keine Daten verlieren.

Planung und Ablauf: [PLANUNG.md](../PLANUNG.md) · Änderungen: [CHANGELOG.md](../CHANGELOG.md)

---
[← Zur Doku-Übersicht](README.md)
