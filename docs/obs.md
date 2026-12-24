# OBS einrichten (Stream-PC)

1. Neue Szene **„Alerts“** anlegen, darin eine **Browser**-Quelle:
   - URL: `http://UNRAID-IP:8787/overlay`
   - Breite/Höhe = die **Leinwand** aus *Einrichtung → Leinwand* (Standard 1920 × 1080, sollte zur OBS-Canvas passen)
   - ✅ **Audio über OBS steuern**
   - ❌ Quelle deaktivieren, wenn nicht sichtbar · ❌ Browser aktualisieren, wenn Szene aktiv wird
2. Die **Szene** „Alerts“ in allen anderen Szenen als Quelle einfügen, ganz oben.
   ⚠️ Die Browserquelle selbst nicht duplizieren, sonst ist der Ton doppelt.
3. Selbst mithören: *Erweiterte Audioeigenschaften* → Browserquelle → „Monitor und Ausgabe“.

Oben in der Verwaltung zeigt die Anzeige **„OBS verbunden“**, ob alles läuft.

## Mehrere Szenen
Für verschiedene Szenen (z. B. Gameplay mit kleinem Chat, Pause mit Countdown) legst du **Overlays** an – jedes ist
eine eigene Browserquelle `http://UNRAID-IP:8787/overlay/<name>`. Siehe [Overlays und Leinwand](overlays.md).

## Leinwand
Die Größe der Browserquelle muss zur **Leinwand** passen (*Verwaltung → Einrichtung → Leinwand*). Wer in 2560 × 1440
oder 3840 × 2160 streamt, stellt dort die Auflösung um – siehe [Overlays und Leinwand](overlays.md#leinwand-auflösung).

---
[← Zur Doku-Übersicht](README.md)
