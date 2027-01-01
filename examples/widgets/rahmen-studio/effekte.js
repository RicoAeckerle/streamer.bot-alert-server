/*
 * Rahmen-Studio: Effekte. Jeder Effekt ist eine Funktion (o, U) => { auf, frei, leucht }
 *   auf(x, t, dt)   zeichnet auf den Rahmen (wird mit seiner Form ausgeschnitten)
 *   frei(x, t, dt)  zeichnet darüber, darf über den Rahmen hinaus
 *   leucht(t)       Helligkeit des Leuchtens, 1 = normal
 * o: farbe(u) => [r,g,b], tempo, staerke, groesse, anzahl, richtung (1, -1, 0 = hin und her)
 * U: bahn, W (Dicke), e (1 px bei 1920 x 1080), b (Rahmen), g (Zeichenfläche), bild() (fertiger Rahmen), muster, kacheln
 */
(function () {
  'use strict';
  const R = window.R, { sin, cos, PI, max, min, abs, floor, random, pow } = Math, { klemm, css, rau } = R;

  const merker = new Map();
  /** weicher Lichtpunkt als fertiges Bild (schnell zu zeichnen) */
  function punkt(c) {
    const k = c.map((v) => v >> 4).join();
    if (!merker.has(k)) {
      if (merker.size > 150) merker.clear();
      const p = R.leinwand(64, 64), v = p.x.createRadialGradient(32, 32, 0, 32, 32, 32);
      v.addColorStop(0, css(R.misch(c, [255, 255, 255], 0.8))); v.addColorStop(0.18, css(R.misch(c, [255, 255, 255], 0.35), 0.75)); v.addColorStop(0.45, css(c, 0.25)); v.addColorStop(1, css(c, 0));
      p.x.fillStyle = v; p.x.fillRect(0, 0, 64, 64);
      merker.set(k, p);
    }
    return merker.get(k);
  }
  const licht = (x, c, a, px, py, r) => { if (a <= 0.01) return; x.globalAlpha = min(1, a); x.drawImage(punkt(c), px - r, py - r, 2 * r, 2 * r); x.globalAlpha = 1; };
  /** Stück des Rahmens als Linie */
  const stueck = (x, U, a, b, v = 0) => { x.beginPath(); for (let s = a, n = 0; n < 400; n++, s += 14) { const z = s >= b, q = U.bahn.an(z ? b : s); n ? x.lineTo(q[0] + q[2] * v, q[1] + q[3] * v) : x.moveTo(q[0] + q[2] * v, q[1] + q[3] * v); if (z) break; } };
  const auto = (o, n) => (o.anzahl > 0 ? o.anzahl : n);

  /** Teilchen: neu() liefert { x, y, vx, vy, l (Lebenszeit), ... }, malen(x, p, k) mit k = Alter 0..1 */
  function teilchen(anzahl, neu, malen, schwere = 0) {
    const l = [];
    return (x, t, dt) => {
      if (!l.length) for (let i = 0; i < anzahl; i++) { const p = neu(t); p.a = random() * p.l; p.x += p.vx * p.a; p.y += p.vy * p.a; l.push(p); }
      for (let i = 0; i < l.length; i++) {
        let p = l[i];
        p.a += dt;
        if (p.a >= p.l) { p = l[i] = neu(t); p.a = 0; }
        p.vy += schwere * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        malen(x, p, p.a / p.l, t);
      }
    };
  }

  const FALL = {
    schnee: (x, p, c) => { licht(x, c, p.h * 0.9, p.x, p.y, p.r * 1.7); },
    blaetter: (x, p, c) => { x.scale(cos(p.w * 1.7), 1); x.beginPath(); x.moveTo(-p.r, 0); x.quadraticCurveTo(0, -p.r * 0.9, p.r, 0); x.quadraticCurveTo(0, p.r * 0.9, -p.r, 0); x.fill(); },
    blueten: (x, p) => { x.scale(1, 0.4 + 0.6 * abs(cos(p.w * 1.3))); x.beginPath(); x.ellipse(0, 0, p.r * 0.9, p.r * 0.55, 0, 0, 7); x.fill(); },
    konfetti: (x, p) => { x.scale(1, cos(p.w * 3)); x.fillRect(-p.r * 0.7, -p.r * 0.4, p.r * 1.4, p.r * 0.8); },
    herzen: (x, p) => { const r = p.r; x.rotate(-p.w * 0.8); x.beginPath(); x.moveTo(0, r); x.bezierCurveTo(-r * 1.6, -r * 0.2, -r * 0.8, -r * 1.3, 0, -r * 0.4); x.bezierCurveTo(r * 0.8, -r * 1.3, r * 1.6, -r * 0.2, 0, r); x.fill(); },
    blasen: (x, p) => { x.lineWidth = max(1, p.r * 0.14); x.beginPath(); x.arc(0, 0, p.r, 0, 7); x.stroke(); x.beginPath(); x.arc(-p.r * 0.35, -p.r * 0.35, p.r * 0.2, 0, 7); x.fill(); }
  };
  /** Fallendes (oder Aufsteigendes) entlang der oberen bzw. unteren Seite */
  const fall = (art, hoch) => (o, U) => {
    const { b, W, e } = U, tief = min(b.h, (70 + 180 * o.groesse) * e), v0 = (hoch ? -34 : 46) * o.tempo * e, n = min(160, auto(o, Math.round(b.w / (55 * e)) + 4));
    return {
      frei: teilchen(n, () => {
        const vy = v0 * (0.6 + random() * 0.8);
        return { x: b.x + random() * b.w, y: hoch ? b.y + b.h - W * random() : b.y + W * random(), vx: (random() - 0.5) * 22 * e, vy, l: tief / abs(vy), r: (3 + random() * 6) * e * (0.6 + o.groesse * 0.4), w: random() * 6, dw: (random() - 0.5) * 3, c: o.farbe(random()) };
      }, (x, p, k, t) => {
        x.save();
        x.globalAlpha = p.h = klemm(min(k * 6, (1 - k) * 2.2)) * min(1, o.staerke);
        x.fillStyle = x.strokeStyle = css(p.c);
        p.w += p.dw / 40;
        if (art === 'schnee') { p.x += sin(t + p.w * 5) * 0.25 * e; FALL.schnee(x, p, p.c); } else { x.translate(p.x + sin(t * 1.3 + p.w) * 8 * e, p.y); x.rotate(p.w); FALL[art](x, p, p.c); }
        x.restore();
      })
    };
  };

  R.EFFEKTE = {
    /** Lichter laufen um den Rahmen */
    lauflicht: (o, U) => {
      const { bahn, W, e } = U, L = bahn.L, n = auto(o, 2), lang = min(L / n, L * 0.16 * o.groesse), v = 260 * o.tempo * e;
      const orte = (t) => Array.from({ length: n }, (_, i) => (i * L) / n + (o.richtung ? o.richtung * t * v : sin((t * v) / L * 3) * L * 0.25));
      const ri = (t) => o.richtung || (cos((t * v) / L * 3) < 0 ? -1 : 1);
      return {
        auf: (x, t) => { x.lineCap = 'butt'; x.lineWidth = W * 1.3; const r = ri(t), T = 64; orte(t).forEach((s, i) => { const c = o.farbe(i / n); for (let k = 0; k < T; k++) { const a = s - r * (lang * (k + 1)) / T, b = s - r * (lang * k) / T; x.strokeStyle = css(R.misch(c, [255, 255, 255], 0.75 * pow(1 - k / T, 2)), klemm(pow(1 - k / T, 1.6) * min(1, (k + 0.5) / 7) * o.staerke)); stueck(x, U, min(a, b), max(a, b), W / 2); x.stroke(); } }); },
        frei: (x, t) => { x.globalCompositeOperation = 'lighter'; const r = ri(t); orte(t).forEach((s, i) => { const c = o.farbe(i / n); for (let k = 0; k < 5; k++) { const q = bahn.an(s - (r * lang * k) / 14); licht(x, c, 0.5 * (1 - k / 5) * o.staerke, q[0] + (q[2] * W) / 2, q[1] + (q[3] * W) / 2, W * 1.1 + 20 * e); } }); }
      };
    },
    /** Glanzstreifen zieht schräg über den ganzen Rahmen */
    schimmer: (o, U) => {
      const { b } = U, br = (90 + 160 * o.groesse) * U.e, weite = b.w + b.h + 2 * br, dauer = 3.2 / o.tempo, pause = 1.6 / o.tempo;
      return { auf: (x, t) => { let k = (t % (dauer + pause)) / dauer; if (k > 1) return; if (o.richtung < 0) k = 1 - k; const m = -br + k * weite, a = b.x + (m - br) / 2, c = b.y + (m - br) / 2, v = x.createLinearGradient(a, c, a + br, c + br), f = R.misch(o.farbe(0), [255, 255, 255], 0.45); v.addColorStop(0, css(f, 0)); v.addColorStop(0.5, css(f, klemm(0.85 * o.staerke))); v.addColorStop(1, css(f, 0)); x.fillStyle = v; x.fillRect(b.x - 50, b.y - 50, b.w + 100, b.h + 100); } };
    },
    /** Rahmen atmet */
    puls: (o, U) => ({
      auf: (x, t) => { x.fillStyle = css(R.misch(o.farbe(0), [255, 255, 255], 0.3), klemm((0.5 - 0.5 * cos(t * 2.2 * o.tempo)) * 0.38 * o.staerke)); x.fillRect(U.g.x, U.g.y, U.g.w, U.g.h); },
      leucht: (t) => 1 + 0.75 * o.staerke * (0.5 - 0.5 * cos(t * 2.2 * o.tempo)) - 0.35 * min(1, o.staerke)
    }),
    /** kaputte Neonröhre */
    flackern: (o, U) => {
      let bis = 0, wert = 1;
      const h = (t) => { if (t > bis) { const aus = random() < 0.3 && wert === 1; wert = aus ? 0.25 + random() * 0.5 : 1; bis = t + (aus ? 0.05 + random() * 0.12 : (0.08 + random() * 1.8) / o.tempo); } return 1 - (1 - wert) * min(1, o.staerke); };
      return { auf: (x, t) => { x.fillStyle = `rgba(0,0,0,${(1 - h(t)) * 0.75})`; x.fillRect(U.g.x, U.g.y, U.g.w, U.g.h); }, leucht: h };
    },
    /** helle Wellen fließen durch den Rahmen */
    energie: (o, U) => {
      const { bahn, W, e } = U, sch = max(7 * e, bahn.L / 700);
      return { auf: (x, t) => { x.lineWidth = W * 1.3; const r = o.richtung || 1; for (let s = 0; s < bahn.L; s += sch) { const f = 0.008 / o.groesse / e, a = pow(rau(((s * f - r * t * o.tempo * 1.3) % 256 + 256) % 256, t * 0.5 * o.tempo), 2.2) * 1.8 * o.staerke; if (a < 0.05) continue; x.strokeStyle = css(R.misch(o.farbe(s / bahn.L), [255, 255, 255], klemm(a - 0.5)), klemm(a)); stueck(x, U, s, min(bahn.L, s + sch), W / 2); x.stroke(); } } };
    },
    /** kleine Lichtblitze */
    funkeln: (o, U) => {
      const { bahn, W, e } = U, n = min(120, auto(o, Math.round(bahn.L / (130 * e)) + 3));
      return { frei: teilchen(n, () => { const q = bahn.an(random() * bahn.L), v = random() * W; return { x: q[0] + q[2] * v, y: q[1] + q[3] * v, vx: 0, vy: 0, l: (0.5 + random() * 1.6) / o.tempo, r: (7 + random() * 15) * e * o.groesse, c: o.farbe(random()) }; }, (x, p, k) => {
        const a = sin(k * PI) * o.staerke, r = p.r * sin(k * PI);
        x.globalCompositeOperation = 'lighter'; licht(x, p.c, a, p.x, p.y, r);
        x.globalAlpha = klemm(a); x.fillStyle = css(R.misch(p.c, [255, 255, 255], 0.7)); const d = r * 0.07; x.beginPath(); x.moveTo(p.x - r, p.y); x.lineTo(p.x, p.y - d); x.lineTo(p.x + r, p.y); x.lineTo(p.x, p.y + d); x.moveTo(p.x, p.y - r); x.lineTo(p.x + d, p.y); x.lineTo(p.x, p.y + r); x.lineTo(p.x - d, p.y); x.fill(); x.globalAlpha = 1;
      }) };
    },
    /** aufsteigende Glut */
    glut: (o, U) => {
      const { bahn, W, e } = U, n = min(160, auto(o, Math.round(bahn.L / (75 * e)) + 4));
      return { frei: teilchen(n, () => { const q = bahn.an(random() * bahn.L), v = random() * W; return { x: q[0] + q[2] * v, y: q[1] + q[3] * v, vx: (random() - 0.5) * 26 * e, vy: -(18 + random() * 50) * e * o.tempo, l: (1 + random() * 2.2) * o.groesse, r: (4 + random() * 9) * e, c: o.farbe(random()), w: random() * 9 }; }, (x, p, k, t) => { x.globalCompositeOperation = 'lighter'; licht(x, p.c, (k < 0.15 ? k / 0.15 : 1 - k) * o.staerke * (0.7 + 0.3 * sin(t * 9 + p.w)), p.x + sin(t * 2 + p.w) * 6 * e, p.y, p.r * (1.2 - k * 0.5)); }) };
    },
    /** Flammen züngeln am Rahmen */
    feuer: (o, U) => {
      const { bahn, W, e } = U, n = min(320, auto(o, Math.round(bahn.L / (20 * e))));
      return { frei: teilchen(n, () => { const q = bahn.an(random() * bahn.L), v = W * (0.2 + random() * 0.6), u = random(); return { x: q[0] + q[2] * v, y: q[1] + q[3] * v, vx: (random() - 0.5) * 14 * e, vy: -(40 + random() * 55) * e * o.tempo, l: ((0.35 + random() * 0.6) * o.groesse) / o.tempo, r: (13 + random() * 16) * e * (0.5 + o.groesse * 0.5), u }; }, (x, p, k) => { x.globalCompositeOperation = 'lighter'; licht(x, o.farbe(klemm(k * 0.8 + p.u * 0.2) * 0.999), 0.42 * (1 - k) * min(1, k * 8) * o.staerke, p.x, p.y, p.r * (1 - k * 0.6)); }) };
    },
    /** Blitze springen am Rahmen entlang */
    blitze: (o, U) => {
      const { bahn, W, e } = U, L = bahn.L, n = min(8, auto(o, 2)), l = Array.from({ length: n }, () => ({ bis: 0, ab: random() * 2 }));
      return { frei: (x, t) => l.forEach((b) => {
        if (t > b.bis + b.ab) { const s = random() * L, w = min(L * 0.3, (180 + random() * 420) * e * o.groesse), z = []; for (let i = 0; i <= 26; i++) { const q = bahn.an(s + (w * i) / 26), v = W / 2 + (random() - 0.5) * (W * 1.2 + 26 * e) * sin((i / 26) * PI); z.push([q[0] + q[2] * v, q[1] + q[3] * v]); } b.z = z; b.c = o.farbe(random()); b.t = t; b.bis = t + 0.12 + random() * 0.16; b.ab = (0.1 + random() * 1.8) / o.tempo; }
        if (t > b.bis || !b.z) return;
        x.globalCompositeOperation = 'lighter'; x.lineJoin = 'round'; x.beginPath(); b.z.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])));
        const a = klemm((1 - (t - b.t) / (b.bis - b.t)) * 1.4) * o.staerke;
        [[13, 0.12], [6, 0.3], [2.2, 1]].forEach(([w, h], i) => { x.lineWidth = w * e; x.strokeStyle = css(i === 2 ? R.misch(b.c, [255, 255, 255], 0.75) : b.c, klemm(a * h)); x.stroke(); });
      }) };
    },
    /** Muster leuchtet der Reihe nach auf */
    glimmen: (o, U) => ({ auf: null, frei: (x, t) => { if (!U.muster) return; const n = auto(o, 3); x.globalCompositeOperation = 'lighter'; U.kacheln.forEach((k) => { const p = k.s / U.bahn.L * n - (o.richtung || 1) * t * 0.35 * o.tempo, a = pow(0.5 + 0.5 * cos((p - floor(p)) * 2 * PI), 3 / o.groesse) * o.staerke; U.kachel(x, k, a); }); } }),
    /** Muster blinkt durcheinander (Lichterkette) */
    blinken: (o, U) => ({ frei: (x, t) => { if (!U.muster) return; x.globalCompositeOperation = 'lighter'; const z = t * 1.3 * o.tempo; U.kacheln.forEach((k) => { const w = rau(k.nr * 7.3 + 0.5, z + k.nr * 3.1); U.kachel(x, k, klemm((w - 0.35) * 3) * o.staerke); }); } }),
    /** bunte Lämpchen an der Innenkante */
    lichterkette: (o, U) => {
      const { bahn, W, e } = U, ab = max(26, 62 / o.groesse) * e, n = o.anzahl > 0 ? o.anzahl : floor(bahn.L / ab);
      return { frei: (x, t) => { for (let i = 0; i < n; i++) { const q = bahn.an(((i + 0.5) * bahn.L) / n), v = W * 0.92, a = 0.35 + 0.65 * klemm((rau(i * 5.7, t * 1.1 * o.tempo + i * 2.3) - 0.3) * 3), c = o.farbe((i % 7) / 7, i), px = q[0] + q[2] * v, py = q[1] + q[3] * v; x.globalCompositeOperation = 'source-over'; x.fillStyle = css(R.misch(c, [255, 255, 255], a * 0.35)); x.beginPath(); x.arc(px, py, 5.5 * e * o.groesse, 0, 7); x.fill(); x.globalCompositeOperation = 'lighter'; licht(x, c, a * o.staerke, px, py, 24 * e * o.groesse); } } };
    },
    /** Raketen am Rahmen */
    feuerwerk: (o, U) => {
      const { bahn, W, e } = U, n = min(10, auto(o, 3)), l = Array.from({ length: n }, () => ({ a: 0, l: random() * 1.5, f: [] }));
      return { frei: (x, t, dt) => l.forEach((b) => {
        b.a += dt;
        if (b.a > b.l) { const q = bahn.an(random() * bahn.L), c = o.farbe(random()), m = 26; b.a = 0; b.l = (1.1 + random() * 0.9) / o.tempo; b.c = c; b.f = Array.from({ length: m }, (_, i) => { const w = (i / m) * 2 * PI, v = (70 + random() * 90) * e * o.groesse; return [q[0] + (q[2] * W) / 2, q[1] + (q[3] * W) / 2, cos(w) * v, sin(w) * v]; }); }
        const k = b.a / b.l; x.globalCompositeOperation = 'lighter';
        b.f.forEach((f, i) => { const z = (1 - pow(1 - k, 2.4)) * 1.1; licht(x, b.c, pow(1 - k, 1.3) * o.staerke * (k > 0.5 ? 0.6 + 0.4 * sin(t * 30 + i) : 1), f[0] + f[2] * z, f[1] + f[3] * z + 40 * e * k * k, 9 * e * (1.2 - k * 0.6)); });
      }) };
    },
    /** Balken schlagen wie bei Musik nach innen aus (ohne echten Ton) */
    pegel: (o, U) => {
      const { bahn, W, e } = U, br = max(9 * e, bahn.L / 420), n = floor(bahn.L / br);
      return { frei: (x, t) => { for (let i = 0; i < n; i++) { const w = rau(i * 0.35, t * 3.2 * o.tempo) * rau(i * 1.7 + 9, t * 5 * o.tempo + 40), h = pow(w, 1.4) * 95 * e * o.groesse; if (h < 2) continue; const q = bahn.an((i + 0.5) * br); x.strokeStyle = css(o.farbe(i / n), klemm(0.9 * o.staerke)); x.lineCap = 'butt'; x.lineWidth = br * 0.62; x.beginPath(); x.moveTo(q[0] + q[2] * W, q[1] + q[3] * W); x.lineTo(q[0] + q[2] * (W + h), q[1] + q[3] * (W + h)); x.stroke(); } } };
    },
    /** Bildstörung */
    stoerung: (o, U) => {
      let ab = 1, bis = 0, s = [];
      return { frei: (x, t) => {
        if (t > ab) { bis = t + 0.12 + random() * 0.25; ab = bis + (0.5 + random() * 2.6) / o.tempo; }
        if (t > bis) return;
        const { g, e } = U;
        if (random() < 0.5 || !s.length) s = Array.from({ length: auto(o, 7) }, () => [random() * g.h, (6 + random() * 46) * e, (random() - 0.5) * 70 * e * o.groesse, random()]);
        x.globalAlpha = klemm(0.9 * o.staerke);
        s.forEach(([y, h, d, c]) => { h = min(h, g.h - y); if (h < 1) return; x.drawImage(U.bild(), 0, y, g.w, h, g.x + d, g.y + y, g.w, h); if (c < 0.6) { x.fillStyle = css(o.farbe(c), 0.5); x.fillRect(g.x + (c * 1.6) * g.w - 40 * e, g.y + y, 90 * e, min(h, 5 * e)); } });
        x.globalAlpha = 1;
      } };
    },
    schnee: fall('schnee'), blaetter: fall('blaetter'), blueten: fall('blueten'), konfetti: fall('konfetti'), herzen: fall('herzen', 1), blasen: fall('blasen', 1)
  };
})();
