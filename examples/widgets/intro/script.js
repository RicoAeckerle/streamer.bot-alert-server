/*
 * Intro-Widget für den Streamer.bot-Alert-Server (ab 0.6.3): Countdown mit Lied, danach ein Schlusstext.
 *
 * Start: /widget/intro/start?lied=intro.mp3&zeit=300 (beides optional)
 *   ohne Zeit: der Timer läuft so lang wie das Lied
 *   mit Zeit (Sekunden): der Timer läuft so lang, ein kürzeres Lied wiederholt sich und wird am Ende ausgeblendet
 *   kein Lied: Einstellung "musik", sonst Intro.mp3 aus den Medien oder dem Widget (musik/Intro.mp3)
 * Der Schlusstext bleibt stehen, bis das Widget gestoppt wird: /widget/intro/stop
 */
(function () {
  'use strict';

  const AS = window.AlertServer;
  const STANDARD_LIED = 'Intro.mp3';
  const ZEIT_OHNE_LIED = 300;   // s, falls gar kein Lied geladen werden kann
  const STOP_MS = 1400;         // passend zu fadeOut in widget.json

  const $ = (id) => document.getElementById(id);
  const intro = $('intro');
  const teil = (klasse) => intro.querySelector('.' + klasse);

  let S = {};                   // Einstellungen
  let lauf = { runId: null, lied: '', zeit: 0 };
  let vorschau = false;
  let speicherKey = 'lauf';
  let audio = null;
  let audioWert = null;
  let audioNr = 0;
  let designNr = 0;
  let start = null;             // performance.now() bei Timerbeginn
  let stopZeit = null;
  let raf = 0;

  const log = (...a) => console.log('[Intro]', ...a);
  const warn = (...a) => console.warn('[Intro]', ...a);
  const num = (v, ersatz) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : ersatz; };
  const versuch = (p, ersatz) => Promise.resolve().then(p).catch((e) => { warn('Speicher nicht erreichbar:', e && e.message); return ersatz; });

  /* ===================== Design ===================== */

  function farbeMitDeckkraft(hex, prozent) {
    const n = parseInt(String(hex).slice(1), 16);
    return /^#[0-9a-f]{6}$/i.test(hex) ? `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${num(prozent, 100) / 100})` : 'transparent';
  }

  /** Dateinamen ohne Pfad liegen in den Medien */
  const medienAdresse = (u) => (/^(data:|blob:|https?:|\/|#)/i.test(u.trim()) ? u : AS.media(u.trim()));
  const urlsAnpassen = (css) => css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")]*))\s*\)/g, (_, a, b, c) => `url("${medienAdresse(a ?? b ?? c)}")`);

  async function mediumText(name) {
    if (!name) return '';
    try {
      const r = await fetch(AS.media(name), { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { warn('Design-Datei nicht ladbar:', name, e && e.message); return ''; }
  }

  /** Dekoration aus <template id="..."> der HTML-Datei, ohne Skripte */
  function vorlage(doc, id) {
    const t = doc.querySelector('template#' + id);
    if (!t) return [];
    t.content.querySelectorAll('script, iframe, object, embed, link, style, base, meta').forEach((x) => x.remove());
    t.content.querySelectorAll('*').forEach((x) => [...x.attributes].forEach((at) => {
      if (/^on/i.test(at.name) || /^\s*javascript:/i.test(at.value)) x.removeAttribute(at.name);
      else if (/^(src|poster)$/i.test(at.name)) x.setAttribute(at.name, medienAdresse(at.value));
      else if (/^style$/i.test(at.name)) x.setAttribute('style', urlsAnpassen(at.value));
    }));
    return [...document.importNode(t.content, true).childNodes];
  }

  /** Text, Timer und Schlusstext an die eingestellte Stelle setzen (Prozent der Leinwand) */
  function lageAnwenden() {
    const art = S.position === 'gemeinsam' || S.position === 'einzeln' ? S.position : '';
    document.body.classList.toggle('frei', !!art);
    intro.classList.toggle('einzeln', art === 'einzeln');
    const ziele = art === 'gemeinsam' ? { zaehler: 'pos', ende: 'pos' } : art === 'einzeln' ? { text: 'text', timer: 'timer', ende: 'ende' } : {};
    ['zaehler', 'text', 'timer', 'ende'].forEach((k) => {
      const e = teil(k), f = ziele[k], a = f ? S[f + 'Ausrichtung'] || 'mitte' : 'mitte';
      e.classList.toggle('verschoben', !!f);
      e.classList.toggle('a-links', a === 'links');
      e.classList.toggle('a-rechts', a === 'rechts');
      if (!f) { ['left', 'top', 'max-width', '--lage'].forEach((n) => e.style.removeProperty(n)); return; }
      const x = num(S[f + 'X'], 50), y = num(S[f + 'Y'], 50);
      // so breit, wie bis zum Bildrand Platz ist, danach bricht der Text um
      const platz = a === 'links' ? 100 - x : a === 'rechts' ? x : 2 * Math.min(x, 100 - x);
      e.style.left = x + '%';
      e.style.top = y + '%';
      e.style.maxWidth = k === 'timer' ? 'none' : Math.max(25, platz) + '%';
      e.style.setProperty('--lage', `translate(${a === 'links' ? 0 : a === 'rechts' ? -100 : -50}%, -50%)`);
    });
  }

  const freiBeschriften = () => [...$('frei').children].forEach((d) => { d.textContent = Math.round((d.dataset.breite * window.innerWidth) / 100) + ' px frei'; });
  window.addEventListener('resize', freiBeschriften);

  async function designAnwenden() {
    const nr = ++designNr;
    const breite = Math.min(100, Math.max(50, num(S.breite, 100))), rest = 100 - breite;
    const links = S.andocken === 'rechts' ? rest : S.andocken === 'mitte' ? rest / 2 : 0;
    const st = document.documentElement.style;
    // Größen gelten für 1920x1080, --e rechnet sie auf die Leinwand um (style.css)
    [['--schrift', S.schrift, 240], ['--schrift-text', S.schriftText, 58], ['--schrift-ende', S.schriftEnde, 120]]
      .forEach(([n, v, std]) => st.setProperty(n, `calc(${num(v, std)} * var(--e))`));
    st.setProperty('--schriftart', `"${String(S.schriftart || 'Segoe UI').replace(/["\\;{}]/g, '')}", "Segoe UI", Roboto, Arial, sans-serif`);
    st.setProperty('--titel', S.farbeTitel || '#ffffff');
    st.setProperty('--kopf', S.farbeKopf || '#b18cff');
    st.setProperty('--akzent', S.farbeAkzent || '#9146ff');
    st.setProperty('--links', links + '%');
    st.setProperty('--breite', breite + '%');
    st.setProperty('--flaeche', S.hintergrund === 'bereich' || S.hintergrund === 'ganz' ? farbeMitDeckkraft(S.hintergrundFarbe, S.hintergrundDeckkraft) : 'transparent');
    $('flaeche').className = S.hintergrund === 'bereich' ? 'bereich' : '';

    ['balken', 'ring', 'ziffern'].forEach((a) => intro.classList.toggle('timer-' + a, a === (S.timerArt || 'balken')));
    teil('text').textContent = String(S.text ?? '').trim();
    teil('ende').textContent = String(S.textEnde ?? '').trim();
    lageAnwenden();
    st.setProperty('--platz', (document.body.classList.contains('frei') ? 100 : breite) + 'vw');

    // Vorschau: freien Platz mit Pixelbreite markieren 
    $('frei').textContent = '';
    if (vorschau) [[0, links], [links + breite, rest - links]].filter(([, w]) => w > 0).forEach(([l, w]) => {
      const d = document.createElement('div');
      d.dataset.breite = w;
      d.style.left = l + '%';
      d.style.width = w + '%';
      $('frei').appendChild(d);
    });
    freiBeschriften();

    let css = '', hinten = [], vorne = [];
    if (S.designModus === 'erweitert') {
      const [c, h] = await Promise.all([mediumText(S.designCss), mediumText(S.designHtml)]);
      if (nr !== designNr) return;
      const doc = new DOMParser().parseFromString(h, 'text/html');
      css = urlsAnpassen([c, ...[...doc.querySelectorAll('style')].map((s) => s.textContent)].join('\n'));
      hinten = vorlage(doc, 'hintergrund');
      vorne = vorlage(doc, 'vordergrund');
    }
    $('eigenes-design').textContent = css;
    $('hintergrund').replaceChildren(...hinten);
    $('vordergrund').replaceChildren(...vorne);
  }

  /* ===================== Lied ===================== */

  function startdaten(sd) {
    sd = sd && typeof sd === 'object' ? sd : {};
    // nicht ersetzte Streamer.bot-Variablen wie %rawInput% zählen als leer
    const text = (...k) => { for (const x of k) { const v = String(sd[x] ?? '').trim(); if (v && !/^%.*%$/.test(v)) return v; } return ''; };
    return { lied: text('lied', 'song'), zeit: Math.max(0, num(text('zeit', 'dauer', 'sekunden'), 0)) };
  }

  function audioLaden(url) {
    return new Promise((ok) => {
      const a = document.createElement('audio');
      let t = 0;
      const ende = (gut) => { clearTimeout(t); a.onloadedmetadata = a.onerror = null; if (!gut) a.removeAttribute('src'); ok(gut ? a : null); };
      t = setTimeout(() => ende(false), 8000);
      a.preload = 'auto';
      a.volume = 0;
      a.onloadedmetadata = () => ende(isFinite(a.duration) && a.duration > 0);
      a.onerror = () => ende(false);
      a.src = url;
    });
  }

  function liedAdressen() {
    const ausMedien = (n) => (/\.[a-z0-9]{2,4}$/i.test(n) ? [n] : [n + '.mp3', n + '.ogg', n + '.wav', n + '.m4a']).map((x) => AS.media(x));
    return [
      ...(lauf.lied ? ausMedien(lauf.lied) : []),
      ...(S.musik ? ausMedien(S.musik) : []),
      AS.media(STANDARD_LIED),
      'musik/' + STANDARD_LIED
    ];
  }

  /** Lied laden, falls es sich geändert hat; true = neues Lied bereit */
  async function liedLaden() {
    const adressen = liedAdressen();
    if (adressen.join() === audioWert) return false;
    audioWert = adressen.join();
    const nr = ++audioNr;
    let neu = null;
    for (const u of adressen) {
      neu = await audioLaden(u);
      if (nr !== audioNr) return false;
      if (neu) { log('Lied:', decodeURIComponent(u), Math.round(neu.duration) + ' s'); break; }
      warn('Lied nicht abspielbar:', decodeURIComponent(u));
    }
    liedAus();
    audio = neu;
    if (audio) document.body.appendChild(audio);   // im Dokument, damit Stumm und Pause der Vorschau wirken
    return !!neu;
  }

  function liedAus() {
    if (!audio) return;
    audio.pause();
    audio.remove();
  }

  function liedStarten() {
    const v = (performance.now() - start) / 1000;
    if (!audio || start == null || (!vorschau && v >= laufzeit())) return;
    const a = audio;
    if (!a.isConnected) document.body.appendChild(a);
    a.loop = lauf.zeit > 0 || vorschau;
    a.currentTime = a.loop ? v % a.duration : Math.min(v, a.duration);
    a.play().catch(() => {
      log('Ton startet nach einem Klick (Autoplay-Sperre des Browsers, in OBS nicht nötig).');
      // Das Overlay leitet Klicks nicht ans Widget weiter, darum auch dort zuhören
      const seiten = [document];
      try { if (window.parent !== window) seiten.push(window.parent.document); } catch (e) { /* fremde Seite */ }
      const klick = () => {
        seiten.forEach((d) => d.removeEventListener('pointerdown', klick));
        if (audio === a) liedStarten();
      };
      seiten.forEach((d) => d.addEventListener('pointerdown', klick));
    });
  }

  /* ===================== Timer ===================== */

  const laufzeit = () => lauf.zeit || (audio ? audio.duration : ZEIT_OHNE_LIED);

  function zeitText(sek) {
    const s = Math.max(0, Math.ceil(sek)), h = Math.floor(s / 3600), zwei = (n) => String(n).padStart(2, '0');
    return (h ? h + ':' + zwei(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + zwei(s % 60);
  }

  function zeichnen() {
    if (start == null) return;
    const gesamt = laufzeit();
    let t = Math.max(0, (performance.now() - start) / 1000);
    if (vorschau) {   // Schleife: 8 s Anfang, die letzten 7 s, 5 s Schlusstext
      t %= 20;
      if (t >= 15) t = gesamt;
      else if (t >= 8) t = Math.max(0, gesamt - 15 + t);
    }
    const fertig = t >= gesamt;
    const text = zeitText(gesamt - t), z = teil('ziffern');
    if (z.textContent !== text) {
      z.textContent = text;
      // ungefähre Breite in em, damit der Timer auch in schmale Bereiche passt
      teil('uhr').style.setProperty('--zeichen', (text.replace(/:/g, '').length * 0.66 + (text.split(':').length - 1) * 0.36).toFixed(2));
    }
    teil('uhr').classList.toggle('lang', text.length > 5);
    intro.style.setProperty('--rest', Math.max(0, 1 - t / gesamt).toFixed(5));
    if (fertig && !intro.classList.contains('fertig')) log('Timer abgelaufen.');
    intro.classList.toggle('fertig', fertig);

    if (!audio) return;
    if (fertig && !vorschau) { if (!audio.paused) audio.pause(); return; }
    let f = 1;
    // Mit Zeitvorgabe Lied am Ende ausblenden; ohne endet es zusammen mit dem Timer
    const aus = num(S.ausblendzeit, 5);
    if (lauf.zeit && !vorschau && aus > 0) f = Math.min(1, (gesamt - t) / aus);
    if (stopZeit != null) f *= Math.max(0, 1 - (performance.now() - stopZeit) / STOP_MS);
    audio.volume = Math.max(0, Math.min(1, (num(S.lautstaerke, 40) / 100) * f));
  }

  function bild() {
    raf = requestAnimationFrame(bild);
    zeichnen();
  }

  /* ===================== Ablauf ===================== */

  const startSpeichern = () => vorschau || versuch(() => AS.storage.set(speicherKey, { runId: lauf.runId, start: Date.now() - (performance.now() - start) }));

  async function los(ctx) {
    cancelAnimationFrame(raf);
    document.body.classList.remove('ausblenden');
    vorschau = !!ctx.preview;
    S = ctx.settings || {};
    speicherKey = 'lauf-' + (ctx.instance || 'einzeln');
    lauf = Object.assign({ runId: ctx.runId }, startdaten(ctx.startData));
    stopZeit = null; start = null;

    await Promise.all([designAnwenden(), liedLaden()]);

    // Nach einem Neuladen in OBS an derselben Stelle weiterlaufen
    const alt = vorschau ? null : await versuch(() => AS.storage.get(speicherKey), null);
    const weiter = alt && alt.runId && alt.runId === lauf.runId;
    start = performance.now() - (weiter ? Date.now() - alt.start : 0);
    if (!weiter) startSpeichern();
    bild();
    liedStarten();
    log('Laufzeit:', laufzeit().toFixed(1) + ' s', lauf.zeit ? '(Zeitvorgabe)' : audio ? '(Liedlänge)' : '(ohne Lied)');
  }

  async function geaendert(neu) {
    S = neu || {};
    const anteil = start == null ? 0 : (performance.now() - start) / 1000 / laufzeit();
    const [, lied] = await Promise.all([designAnwenden(), liedLaden()]);
    if (!lied || start == null) return;
    if (!lauf.zeit && !vorschau) {   // andere Liedlänge: an derselben Stelle weiterlaufen statt springen
      start = performance.now() - anteil * laufzeit() * 1000;
      startSpeichern();
    }
    liedStarten();
  }

  // Verdeckte Quellen zeichnen keine Bilder: Timer und Ton trotzdem weiterführen
  setInterval(zeichnen, 500);

  if (!AS) { warn('SDK des Alert-Servers fehlt.'); return; }
  AS.ready((ctx) => los(ctx).catch((e) => warn('Start fehlgeschlagen:', e)));
  AS.on('settings', (s) => geaendert(s).catch((e) => warn('Einstellungen nicht übernommen:', e)));
  AS.on('stop', () => {
    if (stopZeit != null) return;
    stopZeit = performance.now();
    document.body.classList.add('ausblenden');
    setTimeout(liedAus, STOP_MS + 50);
  });
})();
