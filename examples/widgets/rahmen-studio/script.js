/*
 * Rahmen-Studio: Rahmen für das ganze Bild oder eine Kamera, für den Streamer.bot-Alert-Server (ab 0.7.1).
 * Der Rahmen wird nur bei Änderungen berechnet. Dauernd gezeichnet werden allein die Effekte, mit begrenzter
 * Bildrate; ohne Effekte steht alles still. Verdeckte Browserquellen zeichnen gar nicht.
 */
(function () {
  'use strict';
  const AS = window.AlertServer, R = window.R;
  const { min, max, abs, sin, cos, PI, ceil, floor, round, sqrt, atan2, hypot } = Math, { klemm } = R;
  const $ = (id) => document.getElementById(id);
  const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
  const warn = (...a) => console.warn('[Rahmen-Studio]', ...a);

  let S = {}, vorschau = false;
  let K = null;            // wirksame Werte aus Einstellungen und Vorlage
  let U = null;            // berechneter Rahmen, siehe effekte.js
  let effekte = [], reaktionen = [], raf = 0, letzte = 0, bildNr = 0;
  let bauWert = '', eckenWert = '', textWert = '', effektWert = '';

  /* ===================== Einstellungen ===================== */

  const an = (l) => (l || []).filter((x) => x.enabled !== false);

  function konfig() {
    const V = R.vorlage(S.vorlage), w = (feld, v) => (!S[feld] || S[feld] === 'vorlage' ? v : S[feld]);
    const vw = window.innerWidth, vh = window.innerHeight, e = min(vw, vh) / 1080 || 1;
    const ab = max(0, num(S.abstand, 0)) * e, bw = num(S.breite, 0) || vw, bh = num(S.hoehe, 0) || vh;
    const b = { w: max(40, bw - 2 * ab), h: max(40, bh - 2 * ab) };
    b.x = (vw - b.w) / 2; b.y = (vh - b.h) / 2;
    const klein = klemm(sqrt(min(b.w, b.h) / (1080 * e)), 0.42, 1);   // Vorlagen passen sich kleinen Rahmen an
    const W = min(min(b.w, b.h) / 2.2, max(1.5, (num(S.dicke, 0) || V.d * klein) * e)), ton = num(S.farbton, 0), f = (h) => R.drehe(R.rgb(h), ton);
    const modus = S.farbModus || 'vorlage';
    let fa = V.fa, vl = V.vl, rep = V.rep, wa = V.wa, wi = V.wi;
    if (modus === 'einfarbig') { fa = [S.farbe1]; vl = 'umlauf'; rep = 1; wa = 0; }
    if (modus === 'verlauf') { fa = an(S.farben).map((x) => x.values.farbe); vl = S.verlauf; rep = num(S.wiederholen, 1); wa = num(S.wandern, 0); wi = num(S.winkel, 45); }
    if (!fa.length) fa = ['#9146ff'];
    const farben = fa.map(f), mittel = farben.reduce((a, c) => R.misch(a, c, 0.5), farben[0]), hell = mittel[0] * 0.3 + mittel[1] * 0.59 + mittel[2] * 0.11 > 125;
    const gegen = [R.misch(mittel, hell ? [0, 0, 0] : [255, 255, 255], 0.55), R.misch(mittel, hell ? [255, 255, 255] : [0, 0, 0], 0.5), R.misch(mittel, [255, 255, 255], 0.75), [255, 255, 255]];
    const ableiten = (c) => [c, R.misch(c, [0, 0, 0], 0.4), R.misch(c, [255, 255, 255], 0.5), [255, 255, 255]];
    const mu = w('muster', V.mu), wieVorlage = mu === V.mu && V.mf;
    const lkAus = S.leuchten === 'aus', lk = lkAus ? 0 : (S.leuchten === 'an' ? V.lk || 0.8 : V.lk) * num(S.leuchtStaerke, 100) / 100;
    const zl = w('zierlinie', V.zl);
    return {
      V, e, b, ab, W, ton, farben, vl, rep, wa: wa / 100, wi, klein,
      form: w('form', V.form), ecke: (num(S.eckgroesse, 0) || V.ecke * klein) * e, teile: S.teile || 'alle', laenge: num(S.teileLaenge, 30) / 100, auslauf: !!S.teileAuslauf,
      ob: w('oberflaeche', V.ob), st: w('struktur', V.st), sts: V.sts * num(S.strukturStaerke, 100) / 100, profil: w('profil', V.profil), ps: num(S.profilStaerke, 100) / 100, licht: num(S.licht, 315),
      mu, mw: w('musterWirkung', V.mw), mg: (mu === V.mu ? V.mg : 1) * num(S.musterGroesse, 100) / 100, ma: (mu === V.mu ? V.ma : 1) * num(S.musterAbstand, 100) / 100, md: num(S.musterDeckkraft, 100) / 100,
      mf: S.musterFarbModus === 'eigene' ? ableiten(f(S.musterFarbe)) : wieVorlage ? V.mf.map(f) : V.mf && S.musterFarbModus !== 'auto' && modus === 'vorlage' ? V.mf.map(f) : gegen,
      lk, lg: V.lg * num(S.leuchtGroesse, 100) / 100 * e, lf: S.leuchtFarbModus === 'eigene' ? f(S.leuchtFarbe) : V.lf ? f(V.lf) : null, ls: S.leuchtSeite || 'beide',
      sc: num(S.schatten, 35) / 100, vi: num(S.innenschatten, 0) / 100, fl: num(S.flaecheDeckkraft, 0) / 100, flf: f(S.flaecheFarbe || '#000000'),
      zl, zf: S.zierlinie && S.zierlinie !== 'vorlage' ? f(S.zierFarbe) : V.zf ? f(V.zf) : null, deck: num(S.deckkraft, 100) / 100
    };
  }

  /** Farbangabe eines Effekts: rahmen, weiss, bunt, #rrggbb, liste:…, verlauf:… → (u, nr) => [r,g,b] */
  function farbwahl(art) {
    const ton = K.ton, l = (t) => t.split(':')[1].split(',').map((h) => R.drehe(R.rgb(h), ton));
    if (art === 'weiss') return () => [255, 255, 255];
    if (art === 'bunt') { const f = R.BUNT.map(R.rgb); return (u, nr) => f[(nr ?? floor(u * 97)) % f.length]; }
    if (/^liste:/.test(art)) { const f = l(art); return (u, nr) => f[(nr ?? floor(u * 97)) % f.length]; }
    if (/^verlauf:/.test(art)) { const f = l(art); return (u) => R.palette(f, u); }
    if (/^#/.test(art)) { const f = R.drehe(R.rgb(art), ton); return () => f; }
    const f = K.farben.map((c) => R.misch(c, [255, 255, 255], 0.25));
    return (u) => R.palette(f, u, true);
  }

  /* ===================== Rahmen bauen ===================== */

  /** Welche Teile des Rahmens sind zu sehen? 0..1 je Bildpunkt */
  function sichtbarkeit() {
    const { b, W, teile, laenge, auslauf, ecke } = K;
    if (teile === 'alle') return () => 1;
    if (teile === 'ecken') { const l = max(W, laenge * min(b.w, b.h)); return (x, y) => { const d = max(min(x - b.x, b.x + b.w - x), min(y - b.y, b.y + b.h - y)); return auslauf ? klemm((l - d) / (l * 0.6)) : klemm(l - d); }; }
    const t = max(W * 1.6, ecke * 1.05), hat = (n) => teile.includes(n), o = hat('oben'), u = hat('unten'), l = hat('links'), r = hat('rechts');
    return (x, y) => {
      const dx = min(x - b.x, b.x + b.w - x), dy = min(y - b.y, b.y + b.h - y), h = auslauf ? klemm(dx / (b.w * 0.2)) : 1, v = auslauf ? klemm(dy / (b.h * 0.2)) : 1;
      return max((o && y - b.y < t) || (u && b.y + b.h - y < t) ? h : 0, (l && x - b.x < t) || (r && b.x + b.w - x < t) ? v : 0);
    };
  }

  function farbverlauf(L) {
    const { b, farben, vl, rep, wi } = K, cx = b.x + b.w / 2, cy = b.y + b.h / 2, a = (wi * PI) / 180, c = cos(a), s = sin(a), weite = abs(b.w * c) + abs(b.h * s), n = farben.length, rund = rep > 1 || K.wa !== 0;
    if (n < 2) return () => farben[0];
    if (vl === 'hart') return (x, y, t) => R.palette(farben, t * rep, true, true);
    if (vl === 'linear') return (x, y) => R.palette(farben, (((x - cx) * c + (y - cy) * s) / weite + 0.5) * rep, rund);
    if (vl === 'radial') return (x, y) => R.palette(farben, (hypot(x - cx, y - cy) / hypot(b.w / 2, b.h / 2)) * rep, rund);
    if (vl === 'quer') return (x, y, t, v) => R.palette(farben, v * rep, rep > 1);
    if (vl === 'seiten') return (x, y) => { const d = [y - b.y, b.x + b.w - x, b.y + b.h - y, x - b.x]; return farben[d.indexOf(min(...d)) % n]; };
    if (vl === 'ecken') return (x, y) => { const u = klemm((x - b.x) / b.w), v = klemm((y - b.y) / b.h); return R.misch(R.misch(farben[0], farben[1], u), R.misch(farben[3 % n], farben[2 % n], u), v); };
    return (x, y, t) => R.palette(farben, t * rep, true);
  }

  function setzen(c, w, h, g) { c.width = max(1, ceil(w)); c.height = max(1, ceil(h)); Object.assign(c.style, { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px' }); return c.getContext('2d'); }

  function rahmenBauen(luecken) {
    const t0 = performance.now(), { b, W, e } = K, H = W * 0.86 * K.mg;
    // Zeichenfläche: Rahmen mit Rand für Leuchten und überstehende Muster, höchstens die Leinwand
    const rand = ceil(max(K.lk ? K.lg * 2.4 : 0, H * 0.7 - W / 2, K.sc ? 26 * e : 0, 60 * e)), x0 = max(0, floor(b.x - rand)), y0 = max(0, floor(b.y - rand));
    const g = { x: x0, y: y0 }; g.w = min(window.innerWidth, ceil(b.x + b.w + rand)) - x0; g.h = min(window.innerHeight, ceil(b.y + b.h + rand)) - y0;
    const p = R.umriss(K.form, b, K.ecke, W), mitte = R.umriss(K.form, b, K.ecke, W, W / 2), bahn = R.bahn(p), sichtbar = sichtbarkeit();
    const farbe = farbverlauf(bahn.L), beweglich = K.wa !== 0 && K.farben.length > 1 && ['umlauf', 'hart', 'linear', 'radial'].includes(K.vl);
    const k = R.koerper({ g, p, W, e, oberflaeche: K.ob, struktur: K.st, strukturStaerke: K.sts, profil: K.profil, profilStaerke: K.ps, licht: K.licht, sichtbar, farbe });

    // Oberseite: Licht und Schatten, Zierlinien, Muster
    const oben = R.leinwand(g.w, g.h), innen = R.leinwand(g.w, g.h), O = oben.x, I = innen.x;
    [O, I].forEach((x) => x.translate(-g.x, -g.y));
    O.drawImage(k.schatten, g.x, g.y);
    let muster = null, kacheln = [];
    if (K.mu !== 'keins' && R.MUSTER[K.mu]) {
      const gebunden = ['streifen', 'karo', 'zuckerstange', 'seil', 'flammen'].includes(K.mu), li = ((K.licht - 90) * PI) / 180, vx = cos(li) * 1.4 * e, vy = sin(li) * 1.4 * e, art = K.mw;
      const f = K.mf.map((c) => R.css(c)), mb = R.bahn(mitte), M = R.leinwand(g.w, g.h);
      M.x.translate(-g.x, -g.y);
      if (art === 'leuchtend') { M.x.shadowBlur = 12 * e; M.x.shadowColor = f[0]; }
      kacheln = R.musterZeichnen(M.x, K.mu, mb, H, K.ma, f, sichtbar, (malen) => {
        if (art === 'erhaben') { malen('rgba(0,0,0,.6)', -vx * 1.5, -vy * 1.5); malen('rgba(255,255,255,.55)', vx * 0.7, vy * 0.7); malen(); }
        else if (art === 'graviert') { malen('rgba(255,255,255,.4)', -vx, -vy); malen('rgba(0,0,0,.75)', vx * 0.6, vy * 0.6); malen(R.css(R.misch(K.mf[0], [0, 0, 0], 0.45))); }
        else malen();
      });
      if (art === 'ausgeschnitten') {
        [k.maske, k.schatten].forEach((c) => { c.x.globalCompositeOperation = 'destination-out'; c.x.drawImage(M, 0, 0); c.x.globalCompositeOperation = 'source-over'; });
        O.clearRect(g.x, g.y, g.w, g.h); O.drawImage(k.schatten, g.x, g.y);
      } else { const z = gebunden ? I : O; z.globalAlpha = K.md; z.drawImage(M, g.x, g.y); if (art === 'leuchtend') z.drawImage(M, g.x, g.y); z.globalAlpha = 1; }
      muster = M;
    }
    if (K.zl !== 'keine') {
      I.lineWidth = max(1.2 * e, W * 0.055); I.lineJoin = 'round'; I.strokeStyle = R.css(K.zf || K.mf[0]);
      [['innen', 0.88], ['aussen', 0.12]].forEach(([n, v]) => { if (K.zl === n || K.zl === 'beide') { R.pfad(I, R.umriss(K.form, b, K.ecke, W, W * v)); I.stroke(); } });
    }
    I.globalCompositeOperation = 'destination-in'; I.drawImage(k.maske, g.x, g.y);
    O.drawImage(innen, g.x, g.y);
    luecken.forEach((l) => [k.maske.x, O, muster && muster.x].forEach((x, i) => { if (!x) return; const q = i ? 0 : 1; x.globalCompositeOperation = 'destination-out'; x.shadowBlur = 0; x.fillStyle = '#000'; x.fillRect(l.x - (q ? g.x : 0), l.y - (q ? g.y : 0), l.w, l.h); x.globalCompositeOperation = 'source-over'; }));

    const kc = $('koerper'), kx = setzen(kc, g.w, g.h, g), q = klemm(floor(K.lg / 4), 1, 8), lx = setzen($('leuchten'), K.lk ? g.w / q : 1, K.lk ? g.h / q : 1, g);
    setzen($('effekt'), g.w, g.h, g);
    const flaechen = new Path2D();
    k.kacheln.forEach((r) => flaechen.rect(...r));
    kx.clip(flaechen);

    U = { g, b, W, e, bahn, muster, kacheln, bild: () => kc, maske: k.maske, flaechen, beweglich,
      kachel(x, c, a) { if (a < 0.03) return; const r = c.r, sx = max(0, c.x - r - g.x), sy = max(0, c.y - r - g.y), sw = min(g.w - sx, 2 * r), sh = min(g.h - sy, 2 * r); if (sw < 1 || sh < 1) return; x.globalAlpha = min(1, a); x.drawImage(muster, sx, sy, sw, sh, g.x + sx, g.y + sy, sw, sh); x.globalAlpha = 1; } };

    const proben = Array.from({ length: 240 }, (_, i) => { const m = bahn.an((i / 240) * bahn.L); return atan2(m[1] - b.y - b.h / 2, m[0] - b.x - b.w / 2); }), w0 = proben[0];
    let vor = 0;
    const winkel = proben.map((w) => { w = (w - w0) / (2 * PI); w -= floor(w); if (w < vor - 0.5 || w < vor) w = vor; vor = w; return w; });
    const cx = b.x + b.w / 2 - g.x, cy = b.y + b.h / 2 - g.y;
    /** Farbe, Leuchten und Oberseite zusammensetzen. t nur bei wandernden Farben */
    U.malen = (t = 0, leuchten = true) => {
      kx.globalCompositeOperation = 'source-over';
      kx.clearRect(0, 0, g.w, g.h);
      if (beweglich) {
        const v = t * K.wa * 0.35, hart = K.vl === 'hart', a = (K.wi * PI) / 180, z = (abs(b.w * cos(a)) + abs(b.h * sin(a))) / 2;
        const f = K.vl === 'linear' ? kx.createLinearGradient(cx - cos(a) * z, cy - sin(a) * z, cx + cos(a) * z, cy + sin(a) * z) : K.vl === 'radial' ? kx.createRadialGradient(cx, cy, 0, cx, cy, hypot(b.w, b.h) / 2) : kx.createConicGradient(w0, cx, cy);
        const rund = K.vl === 'umlauf' || hart, n = rund ? 240 : 64;
        for (let i = 0; i <= n; i++) f.addColorStop(rund ? (i < n ? winkel[i] : 1) : i / n, R.css(R.palette(K.farben, (i / n) * K.rep - v, true, hart)));
        kx.fillStyle = f; kx.fillRect(0, 0, g.w, g.h);
      } else kx.drawImage(k.farbe, 0, 0);
      kx.globalCompositeOperation = 'destination-in'; kx.drawImage(k.maske, 0, 0); kx.globalCompositeOperation = 'source-over';
      if (K.lk && leuchten) leuchtenMalen(lx, kc, g, q, p);
      kx.drawImage(oben, 0, 0);
    };
    U.malen(performance.now() / 1000);

    // Schlagschatten, in kleiner Auflösung
    const sx = setzen($('schatten'), K.sc ? g.w / 4 : 1, K.sc ? g.h / 4 : 1, g);
    if (K.sc) { sx.filter = `blur(${max(0.8, 2.2 * e)}px)`; sx.drawImage(k.maske, 0, (5 * e) / 4, g.w / 4, g.h / 4); sx.filter = 'none'; sx.globalCompositeOperation = 'source-in'; sx.fillStyle = `rgba(0,0,0,${min(1, K.sc * 1.3)})`; sx.fillRect(0, 0, g.w, g.h); }

    // Fläche und Schatten innerhalb des Rahmens
    const fl = $('flaeche'), fi = fl.firstElementChild;
    fl.hidden = !K.fl && !K.vi;
    fl.style.clipPath = `polygon(${mitte.map((a) => a[0].toFixed(1) + 'px ' + a[1].toFixed(1) + 'px').join()})`;
    Object.assign(fi.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px', background: R.css(K.flf, K.fl), boxShadow: K.vi ? `inset 0 0 ${W + 130 * e * K.klein}px ${W * 0.6}px rgba(0,0,0,${K.vi})` : 'none' });
    if (vorschau) console.log(`[Rahmen-Studio] berechnet in ${round(performance.now() - t0)} ms`);
  }

  function leuchtenMalen(x, quelle, g, q, p) {
    const w = g.w / q, h = g.h / q, mal = K.lk * 1.3;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, w + 1, h + 1);
    x.globalCompositeOperation = 'lighter';
    [[1, 0.9], [0.45, 0.8]].forEach(([r, a]) => { x.filter = `blur(${max(0.6, (K.lg * r) / q)}px)`; for (let i = mal * a; i > 0; i--) { x.globalAlpha = min(1, i); x.drawImage(quelle, 0, 0, w, h); } });
    x.filter = 'none'; x.globalAlpha = 1;
    if (K.lf) { x.globalCompositeOperation = 'source-in'; x.fillStyle = R.css(K.lf); x.fillRect(0, 0, w + 1, h + 1); }
    if (K.ls !== 'beide') { x.globalCompositeOperation = K.ls === 'innen' ? 'destination-in' : 'destination-out'; x.scale(1 / q, 1 / q); x.translate(-g.x, -g.y); R.pfad(x, p); x.fillStyle = '#000'; x.fill(); }
  }

  /* ===================== Ecken ===================== */

  const SEITEN = [['ol', 1, 1], ['or', -1, 1], ['ur', -1, -1], ['ul', 1, -1]];   // Name, Richtung nach innen

  function eckenBauen() {
    const l = [], V = K.V, art = S.ecken || 'vorlage';
    if (art === 'vorlage' && V.ec) {
      const [form, o] = V.ec, zier = !R.MUSTER[form];
      const g = o.g * K.klein * K.e, platz = min(K.b.x, K.b.y) + (o.bezug === 'innen' ? K.W : o.bezug === 'mitte' ? K.W / 2 : 0);   // nichts über den Bildrand hinaus
      const da = sichtbarkeit();
      SEITEN.filter(([, x, y]) => da(x > 0 ? K.b.x + 1 : K.b.x + K.b.w - 1, y > 0 ? K.b.y + 1 : K.b.y + K.b.h - 1) > 0).forEach((s) => l.push({ s, form, farben: o.f.map((h) => R.drehe(R.rgb(h), K.ton)), g, sitz: max(o.sitz ?? 40, 100 * (1 - (2 * platz) / g)), bezug: o.bezug || 'aussen', ebene: 'vorn', spiegeln: o.dreh || (zier && o.anim !== 'drehen' && form !== 'edelstein' ? 'beide' : 'seitlich'), drehung: 0, deck: 1, anim: o.anim || 'keine', tempo: o.tempo || 1 }));
    }
    const eintrag = (v, s) => l.push({ s, form: v.quelle === 'medien' ? null : v.form, datei: v.quelle === 'medien' ? v.datei : '', farben: v.farbModus === 'eigene' ? [R.rgb(v.farbe), R.rgb(v.farbe2), R.misch(R.rgb(v.farbe), [255, 255, 255], 0.6), [255, 255, 255]] : K.mf, g: num(v.groesse, 160) * K.e, sitz: num(v.sitz, 50), bezug: v.bezug, ebene: v.ebene, spiegeln: v.spiegeln, drehung: num(v.drehung, 0), deck: num(v.deckkraft, 100) / 100, anim: v.animation, tempo: num(v.tempo, 100) / 100 });
    if (art === 'gleich') an(S.eckenGleich).slice(0, 1).forEach((x) => SEITEN.forEach((s) => eintrag(x.values, s)));
    if (art === 'einzeln') an(S.eckenEinzeln).forEach((x) => { const s = SEITEN.find((y) => y[0] === x.id); if (s) eintrag(x.values, s); });
    const wert = JSON.stringify([l, K.b, K.W, K.form, K.ecke]);
    if (wert === eckenWert) return;
    eckenWert = wert;
    $('hinten').textContent = $('vorn').textContent = '';
    const videos = new Map(), { b, W } = K;
    /** Ecke des Rahmens; ohne echte Ecke (Oval, Sechseck) der nächste Punkt der Form */
    const punkt = (rx, ry, i) => {
      const e = [rx > 0 ? b.x + i : b.x + b.w - i, ry > 0 ? b.y + i : b.y + b.h - i];
      if (K.form !== 'oval' && K.form !== 'sechseck') return e;
      const n = (p) => hypot((p[0] - e[0]) / b.w, (p[1] - e[1]) / b.h);
      return R.umriss(K.form, b, K.ecke, W, i).reduce((a, p) => (n(p) < n(a) ? p : a));
    };
    l.forEach((o) => {
      if (!o.form && !o.datei) return;
      const [, rx, ry] = o.s, i = o.bezug === 'innen' ? W : o.bezug === 'mitte' ? W / 2 : 0, f = klemm(o.sitz / 100) * 50, [px, py] = punkt(rx, ry, i), dreh = o.spiegeln === 'drehen' ? (rx < 0 ? (ry < 0 ? 180 : 90) : ry < 0 ? 270 : 0) : 0;
      const a = document.createElement('div'), m = document.createElement('div'), n = document.createElement('div');
      a.className = 'ecke';
      // Mitte des Bildes sitzt in der Ecke (0) bis Ränder bündig (100)
      Object.assign(a.style, { left: px + 'px', top: py + 'px', width: o.g + 'px', opacity: o.deck, transform: `translate(${-50 + rx * f}%, ${-50 + ry * f}%)` });
      const sx = (o.spiegeln === 'beide' || o.spiegeln === 'seitlich') && rx < 0 ? -1 : 1, sy = o.spiegeln === 'beide' && ry < 0 ? -1 : 1;
      m.style.transform = `rotate(${dreh}deg) scale(${sx}, ${sy}) rotate(${o.drehung}deg)`;
      if (o.anim && o.anim !== 'keine') { n.className = 'a-' + o.anim; n.style.setProperty('--t', max(0.05, o.tempo)); }
      n.appendChild(o.form ? R.eckbild(o.form, o.g, o.farben.map((c) => R.css(c)), 0) : medium(o.datei, o.g, videos));
      m.appendChild(n); a.appendChild(m); $(o.ebene === 'hinten' ? 'hinten' : 'vorn').appendChild(a);
    });
    videos.forEach((v) => {
      if (!v.kopien.length) return;
      const kopieren = () => { v.kopien.forEach((c) => { if (c.width !== c.soll) { c.width = c.soll; c.height = max(1, round((c.soll * v.el.videoHeight) / v.el.videoWidth)); } c.x.clearRect(0, 0, c.width, c.height); c.x.drawImage(v.el, 0, 0, c.width, c.height); }); if (v.el.isConnected) v.el.requestVideoFrameCallback(kopieren); };
      v.el.requestVideoFrameCallback(kopieren);
    });
  }

  /** Bild oder Video. Dasselbe Video in mehreren Ecken wird nur einmal abgespielt und kopiert. */
  function medium(name, breite, videos) {
    if (!/\.(webm|mp4|m4v|mov|ogv)$/i.test(name)) { const i = new Image(); i.alt = ''; i.onerror = () => { warn('Bild nicht ladbar:', name); i.remove(); }; i.src = AS.media(name); return i; }
    const da = videos.get(name);
    if (da && da.el.requestVideoFrameCallback) { const c = R.leinwand(2, 1); c.soll = ceil(breite); da.kopien.push(c); return c; }
    const v = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true });
    v.onerror = () => { warn('Video nicht ladbar:', name); v.remove(); };
    v.src = AS.media(name); v.play().catch(() => {});
    videos.set(name, { el: v, kopien: [] });
    return v;
  }

  /* ===================== Texte ===================== */

  const LETZTE = { follower: /^follow/, sub: /^(sub|resub)/, gift: /gift/, raid: /^raid/, bits: /^(cheer|bits)/, dono: /(dona|tip|spende)/ };
  const werte = {};
  const platzhalter = (t) => String(t || '').replace(/\{(\w+)\}/g, (a, n) => { n = n.toLowerCase(); const d = new Date(); return n === 'uhrzeit' ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : n === 'datum' ? d.toLocaleDateString('de-DE') : n in LETZTE ? werte[n] || (vorschau ? 'Beispielname' : '–') : a; });
  function merken(ev) { const t = String((ev && ev.type) || '').toLowerCase(), d = (ev && ev.data) || {}, n = d.user || d.userName || d.displayName; if (!n || typeof n !== 'string') return false; let neu = false; for (const k in LETZTE) if (LETZTE[k].test(t) && !(k === 'sub' && /gift/.test(t))) { werte[k] = n; neu = true; } return neu; }

  /** Texte setzen; liefert die Lücken, die sie im Rahmen brauchen */
  function texteBauen() {
    const l = an(S.texte).filter((x) => String(x.values.text || '').trim()), wert = JSON.stringify([l, K.b, K.W, K.farben, vorschau]), box = $('texte'), { b, W, e } = K;
    if (wert !== textWert) {
      textWert = wert;
      box.textContent = '';
      l.forEach(({ values: v }) => {
        const a = document.createElement('div'), m = document.createElement('div'), f = document.createElement('span'), seit = v.seite === 'links' || v.seite === 'rechts', gr = num(v.groesse, 32) * e, st = a.style, t = max(0.05, num(v.tempo, 100) / 100);
        a.className = `text s-${v.stil} g-${v.grund} t-${v.animation}`;
        f.className = 'fluss';
        m.appendChild(f); a.appendChild(m); box.appendChild(a);
        Object.assign(st, { fontSize: gr + 'px', color: v.farbe, opacity: num(v.deckkraft, 100) / 100, fontWeight: v.fett ? 800 : 400, fontStyle: v.kursiv ? 'italic' : 'normal', letterSpacing: num(v.sperrung, 0) / 100 + 'em', textTransform: v.gross ? 'uppercase' : 'none' });
        st.fontFamily = `"${String(v.eigeneSchrift || v.schriftart || 'Segoe UI').replace(/["\\;{}]/g, '')}", "Segoe UI", Arial, sans-serif`;
        st.setProperty('--grund', v.grundFarbe); st.setProperty('--t', t);
        st.setProperty('--verlauf', `linear-gradient(90deg, ${[...K.farben, K.farben[0]].map((c) => R.css(R.misch(c, [255, 255, 255], 0.3))).join()})`);
        const teile = String(v.text).split('|').map((x) => x.trim()).filter(Boolean);
        a.setzen = (nr) => {
          const s = platzhalter(teile[nr % teile.length]);
          if (a.steht === s) return;
          a.steht = s;
          f.textContent = '';
          if (v.animation === 'welle') [...s].forEach((c, i, l) => { const q = document.createElement('i'); q.textContent = c; if (v.stil === 'verlauf') q.style.color = R.css(R.misch(R.palette(K.farben, i / l.length, true), [255, 255, 255], 0.3)); q.style.animationDelay = i * 0.07 / t + 's'; f.appendChild(q); });
          else f.textContent = s;
          st.setProperty('--n', max(1, s.length));
          if (v.animation === 'lauf') { const weg = (seit ? b.h : b.w) * 0.86 - 2 * W; m.style.width = weg + 'px'; st.setProperty('--weg', weg + 'px'); st.setProperty('--dauer', (weg + f.offsetWidth) / (110 * e * t) + 's'); }
        };
        a.setzen(0); a.v = v; a.nr = 0; a.teile = teile.length; a.wechsel = performance.now(); a.seit = seit;
        // Platz auf der Seite: 0 % = Anfang, 100 % = Ende, immer innerhalb des Rahmens
        const p = klemm(num(v.position, 50) / 100), dreh = seit && v.drehen !== 'aufrecht' ? (v.seite === 'links' ? -90 : 90) * (v.drehen === 'gegen' ? -1 : 1) : 0, br = m.offsetWidth, ho = m.offsetHeight, qw = dreh ? ho : br, qh = dreh ? br : ho;
        const tief = (seit ? qw : qh) / 2, quer = (v.lage === 'innen' ? W + tief + 4 * e : v.lage === 'aussen' ? -tief - 4 * e : W / 2) + num(v.versatz, 0) * e, rand = W + 6 * e;
        const x = seit ? (v.seite === 'links' ? b.x + quer : b.x + b.w - quer) : b.x + rand + qw / 2 + p * max(0, b.w - 2 * rand - qw), y = seit ? b.y + rand + qh / 2 + p * max(0, b.h - 2 * rand - qh) : v.seite === 'oben' ? b.y + quer : b.y + b.h - quer;
        Object.assign(st, { left: x + 'px', top: y + 'px', transform: `translate(-50%, -50%) rotate(${dreh}deg)` });
        a.luecke = v.grund === 'aussparung' && v.lage === 'auf' ? { x: round(x - (seit ? W : qw / 2)), y: round(y - (seit ? qh / 2 : W)), w: round(seit ? 2 * W : qw), h: round(seit ? qh : 2 * W) } : null;
      });
    }
    return [...box.children].map((a) => a.luecke).filter(Boolean);
  }
  let geladen = false;
  /** letzte Namen einmal aus dem Stream-Protokoll holen, sobald ein Text sie braucht */
  async function namenLaden() {
    if (geladen || !/\{(follower|sub|gift|raid|bits|dono)\}/i.test(JSON.stringify(S.texte || ''))) return;
    geladen = true;
    try { (await AS.session.events({ limit: 1000 })).sort((a, b) => a.at - b.at).forEach(merken); texteAuffrischen(); } catch (e) { warn('Stream-Protokoll nicht lesbar'); }
  }
  function texteAuffrischen() {
    [...$('texte').children].forEach((a) => {
      const w = num(a.v.wechsel, 8) * 1000;
      if (a.teile > 1 && performance.now() - a.wechsel > w) { a.wechsel = performance.now(); a.nr++; const m = a.firstElementChild; m.style.opacity = 0; setTimeout(() => { a.setzen(a.nr); m.style.opacity = 1; }, 500); } else if (a.firstElementChild.style.opacity !== '0') a.setzen(a.nr);
    });
  }

  /* ===================== Effekte und Reaktionen ===================== */

  function effekt(art, o) {
    const f = R.EFFEKTE[art];
    if (!f) return null;
    const w = { farbe: farbwahl(o.farbe || 'rahmen'), tempo: (o.tempo ?? 1) * num(S.tempo, 100) / 100, staerke: (o.staerke ?? 1) * num(S.helligkeit, 100) / 100, groesse: max(0.05, o.groesse ?? 1), anzahl: o.anzahl || 0, richtung: o.richtung ?? 1 };
    w.tempo = max(0.02, w.tempo);
    const r = f(w, U);
    r.o = w; r.voll = w.staerke;
    return r;
  }

  function effekteBauen() {
    const art = S.animation || 'vorlage';
    let l = [];
    if (art === 'vorlage') l = K.V.ef;
    if (art === 'eigene') l = an(S.effekte).map(({ values: v }) => [v.art, { farbe: v.farbModus === 'eigene' ? v.farbe : v.farbModus, tempo: num(v.tempo, 100) / 100, staerke: num(v.staerke, 100) / 100, groesse: num(v.groesse, 100) / 100, anzahl: num(v.anzahl, 0), richtung: v.richtung === 'gegen' ? -1 : v.richtung === 'pendeln' ? 0 : 1 }]);
    const wert = JSON.stringify([l, S.tempo, S.helligkeit, bauWert]);
    if (wert === effektWert) return;
    effektWert = wert;
    effekte = l.map(([a, o]) => effekt(a, o)).filter(Boolean);
  }

  const lichtsaum = (o) => (x) => { const n = floor(U.bahn.L / (70 * U.e)), c = o.farbe(0); x.globalCompositeOperation = 'lighter'; x.lineJoin = 'round'; [[40, 0.1], [22, 0.16], [8, 0.3]].forEach(([w, a]) => { x.beginPath(); for (let i = 0; i <= n * 4; i++) { const q = U.bahn.an((i / (n * 4)) * U.bahn.L * 0.99999); i ? x.lineTo(q[0] + (q[2] * U.W) / 2, q[1] + (q[3] * U.W) / 2) : x.moveTo(q[0] + (q[2] * U.W) / 2, q[1] + (q[3] * U.W) / 2); } x.closePath(); x.lineWidth = U.W + w * U.e; x.strokeStyle = R.css(c, klemm(a * o.staerke)); x.stroke(); }); };

  function reagieren(v, bis) {
    if (!U || !K) return;
    const o = { farbe: v.farbe, tempo: 1, staerke: 1.3 }, d = num(v.dauer, 3) || 60;
    const ueber = (deck) => { const w = { farbe: farbwahl(v.farbe), staerke: 1 }; return { o: w, voll: 1, auf: (x) => { x.fillStyle = R.css(w.farbe(0), klemm(deck * w.staerke)); x.fillRect(U.g.x, U.g.y, U.g.w, U.g.h); }, frei: lichtsaum(w) }; };
    const l = { aufleuchten: () => [ueber(0.55)], farbe: () => [ueber(0.92)], blitzen: () => { const e = ueber(0.9); e.takt = 1; return [e]; }, lauflicht: () => [effekt('lauflicht', { ...o, tempo: 4, anzahl: 4 })], funken: () => [effekt('funkeln', { ...o, anzahl: 90, groesse: 1.4 }), effekt('glut', { ...o, anzahl: 90 })], konfetti: () => [effekt('konfetti', { ...o, farbe: 'bunt', anzahl: 110, groesse: 1.6, tempo: 1.6 })], feuerwerk: () => [effekt('feuerwerk', { ...o, anzahl: 7 })], blitze: () => [effekt('blitze', { ...o, anzahl: 6, tempo: 3 })], wackeln: () => [] }[v.wirkung];
    if (!l) return;
    if (reaktionen.length > 4) reaktionen.shift();
    reaktionen.push({ ef: l(), t0: performance.now() / 1000, d, bis, wackeln: v.wirkung === 'wackeln' });
    anlaufen();
  }
  const ausloesen = (test, bis) => (S.reaktionen || []).forEach((r) => { if (r.enabled !== false && test(r)) reagieren(r.values, bis); });

  /* ===================== Zeichnen ===================== */

  const anlaufen = () => { if (!raf && U && (effekte.length || reaktionen.length || U.beweglich)) raf = requestAnimationFrame(bild); };

  function bild() {
    raf = 0;
    const jetzt = performance.now(), takt = 1000 / num(S.bildrate, 30);
    if (jetzt - letzte < takt - 3) { raf = requestAnimationFrame(bild); return; }
    const t = jetzt / 1000, dt = min(0.1, (jetzt - letzte) / 1000), { g } = U, x = $('effekt').getContext('2d');
    letzte = jetzt - (jetzt - letzte < 2 * takt ? (jetzt - letzte) % takt : 0);
    bildNr++;
    reaktionen = reaktionen.filter((r) => t - r.t0 < r.d);
    $('buehne').classList.toggle('wackeln', reaktionen.some((r) => r.wackeln));
    if (U.beweglich) U.malen(t, bildNr % 2 === 0);

    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, g.w, g.h);
    x.translate(-g.x, -g.y);
    const alle = effekte.slice();
    reaktionen.forEach((r) => { const a = t - r.t0, h = klemm(min(a / 0.25, (r.d - a) / min(0.8, r.d / 2))); r.ef.forEach((f) => { if (!f) return; f.o.staerke = f.voll * h * (f.takt ? 0.5 - 0.5 * cos(a * 2 * PI * 2.2) : 1); alle.push(f); }); });
    if (alle.some((f) => f.auf)) {
      x.save();
      x.translate(g.x, g.y); x.clip(U.flaechen); x.translate(-g.x, -g.y);
      alle.forEach((f) => { if (f.auf) { x.save(); f.auf(x, t, dt); x.restore(); } });
      x.globalCompositeOperation = 'destination-in'; x.drawImage(U.maske, g.x, g.y);
      x.restore();
    }
    let hell = 1;
    alle.forEach((f) => { if (f.frei) { x.save(); f.frei(x, t, dt); x.restore(); } if (f.leucht) hell *= f.leucht(t); });
    $('leuchten').style.opacity = klemm(0.77 * hell).toFixed(3);
    if (effekte.length || reaktionen.length || U.beweglich) raf = requestAnimationFrame(bild);
    else x.clearRect(g.x, g.y, g.w, g.h);
  }

  /* ===================== Ablauf ===================== */

  function anwenden() {
    K = konfig();
    const { b, ab } = K;   // die Verwaltung misst die eingestellte Größe, also samt Abstand
    Object.assign($('kasten').style, { left: b.x - ab + 'px', top: b.y - ab + 'px', width: b.w + 2 * ab + 'px', height: b.h + 2 * ab + 'px' });
    $('rahmen').style.opacity = K.deck;
    const luecken = texteBauen(), wert = JSON.stringify([{ ...K, V: 0, deck: 0 }, luecken, window.innerWidth, window.innerHeight]);
    if (wert !== bauWert) { bauWert = wert; rahmenBauen(luecken); reaktionen = []; }
    effekteBauen();
    try { eckenBauen(); } catch (e) { warn('Ecken nicht gezeichnet:', e); }
    if (!effekte.length && !U.beweglich && !reaktionen.length) { const c = $('effekt'); c.getContext('2d').setTransform(1, 0, 0, 1, 0, 0); c.getContext('2d').clearRect(0, 0, c.width, c.height); $('leuchten').style.opacity = 0.77; }
    anlaufen();
    namenLaden();
  }
  let geplant = 0;
  /** Beim Ziehen an Reglern höchstens so oft neu berechnen, wie es der Rechner schafft */
  const planen = () => { clearTimeout(geplant); geplant = setTimeout(() => { try { anwenden(); } catch (e) { warn('Rahmen nicht gezeichnet:', e); } }, 40); };

  if (!AS) { warn('SDK des Alert-Servers fehlt.'); return; }
  AS.ready((ctx) => {
    vorschau = !!ctx.preview;
    S = ctx.settings || {};
    if (S.auftritt && S.auftritt !== 'keiner') { const c = $('buehne'); c.classList.add('auf-' + S.auftritt); c.addEventListener('animationend', (ev) => { if (ev.target === c) c.classList.remove('auf-' + S.auftritt, 'auf-blenden', 'auf-zoomen', 'auf-aufziehen', 'auf-fallen'); }); }
    try { anwenden(); } catch (e) { warn('Rahmen nicht gezeichnet:', e); }
  });
  AS.on('settings', (s) => { S = s || {}; planen(); });
  window.addEventListener('resize', planen);
  AS.on('alert-playing', (a) => ausloesen((r) => r.type === 'alert', a && a.id));
  AS.on('alert-finished', (a) => { const t = performance.now() / 1000; reaktionen.forEach((r) => { if (r.bis && a && r.bis === a.id && r.d === 60) r.d = t - r.t0 + 0.8; }); });
  AS.on('chat', () => ausloesen((r) => r.type === 'chat'));
  const passt = (ev) => (r) => r.type === 'ereignis' && String(r.values.ereignis || '').toLowerCase() === String((ev && ev.type) || '').toLowerCase();
  AS.on('event', (ev) => { if (merken(ev)) texteAuffrischen(); ausloesen(passt(ev)); });
  AS.on('streamerbot', (ev) => ausloesen(passt(ev)));
  AS.on('stop', () => $('buehne').classList.add('weg'));
  setInterval(texteAuffrischen, 1000);
  let tag = new Date().getDate();
  setInterval(() => { const d = new Date().getDate(); if (d !== tag) { tag = d; if (S.vorlage === 'auto') planen(); } }, 60000);
})();
