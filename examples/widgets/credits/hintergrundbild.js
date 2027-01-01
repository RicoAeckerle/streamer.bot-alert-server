/* Hintergrundbild oder -video aus den Medien, liegt ganz hinten (gleiche Datei in Intro und Credits) */
(function () {
  'use strict';
  const AS = window.AlertServer, box = document.getElementById('hintergrundbild');
  if (!AS || !box) return;
  let datei = '';

  function anwenden(S) {
    S = S || {};
    const deck = parseFloat(S.bildDeckkraft);
    box.style.opacity = isFinite(deck) ? deck / 100 : 1;
    box.classList.toggle('bereich', S.bildFlaeche === 'bereich');
    const neu = String(S.bild || '');
    if (neu === datei) return;   // Videos beim Ändern anderer Einstellungen nicht neu starten
    datei = neu;
    box.textContent = '';
    if (!neu) return;
    const video = /\.(webm|mp4|m4v|mov|ogv)$/i.test(neu);
    const m = document.createElement(video ? 'video' : 'img');
    if (video) { m.muted = true; m.loop = true; m.autoplay = true; m.playsInline = true; } else m.alt = '';
    m.onerror = () => { console.warn('[Hintergrundbild] nicht ladbar:', neu); m.remove(); };
    m.src = AS.media(neu);
    box.appendChild(m);
  }

  AS.ready((ctx) => anwenden(ctx.settings));
  AS.on('settings', anwenden);
})();
