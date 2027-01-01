/* Vorgaben für eigene Designs (für Menschen und KIs) und Kopier-Funktion */
window.DESIGN_PROMPT = `Gestalte ein eigenes Design für mein Intro-Widget (Countdown vor dem Start eines Twitch-Streams).
Das Widget läuft in OBS als Browserquelle. Texte, Timer und Musik macht das Widget selbst.
Du lieferst nur das Aussehen.

=== MEIN WUNSCH ===
[Hier beschreiben: Stil, Farben, Schriften, Stimmung, Vorbilder ...]
=== ENDE MEIN WUNSCH ===

LIEFERUMFANG
1. Pflicht: "intro-design.css". Wird NACH dem Standard-Design geladen und darf es überschreiben.
2. Optional: "intro-design.html", nur wenn CSS allein nicht reicht. Sie enthält nur Dekoration:
   - <template id="hintergrund">...</template>  hinter dem Timer
   - <template id="vordergrund">...</template>  vor dem Timer (z. B. Rahmen)
3. Optional: Bilder und Videos als einzelne Dateien.
   - Bild: PNG, WebP, SVG, JPG, GIF. Video: WebM (VP9, mit Alpha für Transparenz), stumm.
   - Vollflächige Motive: 1920 x 1080 px oder größer, mit object-fit bzw. background-size: cover einpassen.
   - Eindeutige Dateinamen ohne Leerzeichen und Umlaute, z. B. intro-rahmen.png

TECHNISCHE REGELN
- Der Nutzer stellt die Leinwand ein: meist 1920 x 1080, auch 3840 x 2160 oder Hochformat 1080 x 1920.
  Maße darum als calc(24 * var(--e)) statt 24px schreiben (var(--e) ist 1 Pixel bei 1920 x 1080 und wächst mit)
  oder in %, vw, vh und em. Kein festes 16:9 annehmen. Der Seitenhintergrund bleibt transparent.
- Dateien nur mit dem Dateinamen einbinden: url("intro-rahmen.png") oder <img src="intro-rahmen.png">.
  Keine Ordner, keine Adressen aus dem Internet, kein @import.
- Eigene Schriften als WOFF2 in Base64 direkt in @font-face einbetten (Lizenz beachten), sonst Systemschriften.
- Kein JavaScript: <script>, <iframe> und on...-Attribute werden entfernt.
- Bewegung nur über CSS-Animationen mit transform und opacity.
- NICHT verändern: position, left und width von #buehne (der Nutzer stellt die Breite ein) sowie position, left, top,
  max-width und transform von .zaehler, .text, .timer und .ende (der Nutzer kann sie verschieben).
- Der Intro-Bereich ist je nach Einstellung 50 bis 100 % des Bildes breit, daneben kann der
  Chat stehen. Nichts in #intro darf seitlich herausragen.
- Der Timer zeigt 0:05, 4:59, 12:30 oder 1:05:00. Ziffern gleich breit halten (font-variant-numeric: tabular-nums).
- Beide Texte sind frei einstellbar und können leer oder lang sein.
- Text muss über hellem und dunklem Bild lesbar bleiben (Schatten, Kontur oder Fläche).

AUFBAU DER SEITE
<div id="hintergrundbild"></div>  (Hintergrundbild oder -video des Nutzers, ganz hinten)
<div id="flaeche"></div>                 (eingestellte Hintergrundfarbe)
<div id="hintergrund"></div>             (Inhalt der Vorlage "hintergrund")
<div id="buehne">                        (Intro-Bereich)
  <div id="intro" class="timer-balken">  (timer-balken, timer-ring oder timer-ziffern; nach Ablauf zusätzlich "fertig")
    <div class="zaehler">                (sichtbar, solange der Timer läuft)
      <h1 class="text">Der Stream startet in</h1>
      <div class="timer">                (Uhr und Balken)
      <div class="uhr">                  (zusätzlich "lang" ab 6 Zeichen, z. B. 1:05:00)
        <svg class="ring" viewBox="0 0 100 100"><circle class="spur"/><circle class="rest" pathLength="1"/></svg>
        <span class="ziffern">4:59</span>
      </div>
      <div class="balken"><i></i></div>
      </div>
    </div>
    <p class="ende">Gleich geht's los …</p>   (sichtbar nach Ablauf, liegt im selben Rasterfeld)
  </div>
</div>
Verschiebt der Nutzer frei, bekommt body die Klasse "frei". Verschiebt er einzeln, hat #intro zusätzlich "einzeln":
Dann füllt .zaehler das ganze Bild, Kästen und Rahmen gehören deshalb an .text, .timer und .ende.
Ausrichtung: a-links oder a-rechts an .zaehler, .text, .timer oder .ende (ohne Klasse: mittig).
<div id="vordergrund"></div>             (Inhalt der Vorlage "vordergrund")

CSS-VARIABLEN AUS DEN EINSTELLUNGEN (gern benutzen, dann bleiben die Farben einstellbar)
--kopf (Text über dem Timer)  --titel (Ziffern, Text nach Ablauf)  --akzent (Linien, Balken, Ring)
--flaeche (Hintergrund)  --schrift (Größe der Ziffern)  --schrift-text  --schrift-ende  --schriftart  --e (1 Pixel bei 1920 x 1080)
--links und --breite (Lage des Intro-Bereichs in %)
--rest (nur in #intro: verbleibende Zeit von 1 bis 0, läuft ständig mit, z. B. transform: scaleX(var(--rest)))

BEISPIEL intro-design.css
.timer { background: rgba(10, 8, 20, .7); border: calc(2 * var(--e)) solid var(--akzent); border-radius: calc(24 * var(--e)); padding: calc(20 * var(--e)) calc(60 * var(--e)); }
.text::before, .text::after { display: none; }
.rahmen { position: absolute; inset: 0; background: url("intro-rahmen.png") center / cover; }

BEISPIEL intro-design.html
<template id="vordergrund"><div class="rahmen"></div></template>

Gib jede Textdatei vollständig aus und nenne am Ende alle Dateien, die ich hochladen muss.`;

/** Text kopieren; navigator.clipboard gibt es über http im Heimnetz nicht, daher der Umweg über ein Textfeld */
window.designPromptKopieren = async function () {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(window.DESIGN_PROMPT); return true; }
  } catch (e) { /* unten weiter */ }
  const t = document.createElement('textarea');
  t.value = window.DESIGN_PROMPT;
  t.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
  document.body.appendChild(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* nicht erlaubt */ }
  t.remove();
  return ok;
};
