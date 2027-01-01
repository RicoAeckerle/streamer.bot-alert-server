/* Vorgaben für eigene Designs (für Menschen und KIs) und Kopier-Funktion */
window.DESIGN_PROMPT = `Gestalte ein eigenes Design für mein Credits-Widget (Abspann am Ende eines Twitch-Streams).
Das Widget läuft in OBS als Browserquelle. Namen, Reihenfolge, Musik und Bewegung (von unten nach oben)
macht das Widget selbst. Du lieferst nur das Aussehen.

=== MEIN WUNSCH ===
[Hier beschreiben: Stil, Farben, Schriften, Stimmung, Vorbilder ...]
=== ENDE MEIN WUNSCH ===

LIEFERUMFANG
1. Pflicht: "credits-design.css". Wird NACH dem Standard-Design geladen und darf es überschreiben.
2. Optional: "credits-design.html", nur wenn CSS allein nicht reicht. Sie enthält nur Dekoration:
   - <template id="hintergrund">...</template>  hinter den Namen
   - <template id="vordergrund">...</template>  vor den Namen (z. B. Rahmen)
3. Optional: Bilder und Videos als einzelne Dateien.
   - Bild: PNG, WebP, SVG, JPG, GIF. Video: WebM (VP9, mit Alpha für Transparenz), stumm.
   - Vollflächige Motive: 1920 x 1080 px oder größer, mit object-fit bzw. background-size: cover einpassen.
   - Eindeutige Dateinamen ohne Leerzeichen und Umlaute, z. B. credits-rahmen.png

TECHNISCHE REGELN
- Der Nutzer stellt die Leinwand ein: meist 1920 x 1080, auch 3840 x 2160 oder Hochformat 1080 x 1920.
  Maße darum als calc(24 * var(--e)) statt 24px schreiben (var(--e) ist 1 Pixel bei 1920 x 1080 und wächst mit)
  oder in %, vw, vh und em. Kein festes 16:9 annehmen. Der Seitenhintergrund bleibt transparent.
- Dateien nur mit dem Dateinamen einbinden: url("credits-rahmen.png") oder <img src="credits-rahmen.png">.
  Keine Ordner, keine Adressen aus dem Internet, kein @import.
- Eigene Schriften als WOFF2 in Base64 direkt in @font-face einbetten (Lizenz beachten), sonst Systemschriften.
- Kein JavaScript: <script>, <iframe> und on...-Attribute werden entfernt.
- Bewegung nur über CSS-Animationen mit transform und opacity.
- NICHT verändern: position und transform von #credits (damit läuft der Abspann), position, left und width von
  #buehne (der Nutzer stellt die Breite ein) und die Sichtbarkeit von .kategorie (stellt der Nutzer ein).
- Der Credits-Bereich ist je nach Einstellung 50 bis 100 % des Bildes breit, daneben kann der
  Chat stehen. Breiten in #credits daher in % oder mit max-width angeben, nichts darf seitlich herausragen.
- Namen können 1 bis 25 Zeichen lang sein, Listen 1 bis mehrere hundert Einträge haben.
- Text muss über hellem und dunklem Spielbild lesbar bleiben (Schatten, Kontur oder Fläche).

AUFBAU DER SEITE
<div id="hintergrundbild"></div>  (Hintergrundbild oder -video des Nutzers, ganz hinten)
<div id="flaeche"></div>                          (eingestellte Hintergrundfarbe)
<div id="hintergrund"></div>                      (Inhalt der Vorlage "hintergrund")
<div id="bilder"><img class="festbild"></div>     (fest stehende Bilder des Nutzers)
<div id="buehne">                                 (Credits-Bereich)
  <div id="credits">
    <h1 class="titel">Danke fürs Zuschauen!</h1>
    <section class="kategorie" data-kategorie="bits">
      <h2>Bits</h2>
      <div class="namen">
        <div class="eintrag"><span class="name">Clara</span><span class="menge"> 100 Bits</span><span class="gesamt"> (gesamt: 350)</span></div>
      </div>
    </section>
    <section class="kategorie" data-kategorie="gifts">
      <h2>Verschenkte Subs</h2>
      <div class="namen">
        <div class="eintrag"><span class="name">Gustav</span><span class="menge"> 5 Subs</span>
          <div class="empfaenger">Anna, Ben, Dennis, Elif, Finn</div>   (nur falls eingeschaltet, bis zu 100 Namen)
        </div>
      </div>
    </section>
    <div class="trenner trenner-linie"></div>     (nur zwischen zwei Kategorien, falls eingeschaltet)
    <section class="kategorie" data-kategorie="chatter">
      <h2>Chat</h2>
      <div class="namen spalten-2">               (spalten-2 / spalten-3 bei langen Listen)
        <div class="eintrag rolle-vip rolle-t1 effekt-leuchten" style="--rolle:#ff5fa8">
          <img class="badge"><img class="badge"><span class="name">Name</span>
        </div>
      </div>
    </section>
    <img class="bild">                            (mitlaufende Bilder oder Videos des Nutzers)
    <p class="schluss">Bis zum nächsten Mal!</p>
  </div>
</div>
<div id="vordergrund"></div>                      (Inhalt der Vorlage "vordergrund")

data-kategorie: spiele, raids, subs, resubs, gifts, bits, donos, hype, follower, kanalpunkte, weitere, chatter, eigene
Rollen:  rolle-mod, rolle-vip, rolle-t3, rolle-t2, rolle-t1, rolle-prime, rolle-follower
Effekte: effekt-farbe, effekt-leuchten, effekt-schimmern, effekt-pulsieren
Trenner: trenner-linie, trenner-verlauf, trenner-punkte, trenner-ornament, trenner-neon, trenner-welle, trenner-datei

CSS-VARIABLEN AUS DEN EINSTELLUNGEN (gern benutzen, dann bleiben die Farben einstellbar)
--titel  --kopf (Überschriften)  --namen  --akzent (Linien, Trenner)  --flaeche (Hintergrund)
--schrift (Schriftgröße der Namen)  --e (1 Pixel bei 1920 x 1080)  --schriftart  --rolle (Farbe der Rolle, je Eintrag)
--links und --breite (Lage des Credits-Bereichs in %)  --trenner-breite

BEISPIEL credits-design.css
.kategorie { background: rgba(10, 8, 20, .7); border: calc(2 * var(--e)) solid var(--akzent); border-radius: calc(24 * var(--e)); padding: calc(40 * var(--e)); max-width: calc(1100 * var(--e)); box-sizing: border-box; }
.kategorie h2::before, .kategorie h2::after { display: none; }
.rahmen { position: absolute; inset: 0; background: url("credits-rahmen.png") center / cover; }

BEISPIEL credits-design.html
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
