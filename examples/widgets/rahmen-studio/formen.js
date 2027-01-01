/* Rahmen-Studio: Umrisse, Farben und Oberflächen. Der Rahmen wird einmal Pixel für Pixel berechnet und bleibt dann als fertiges Bild stehen. */
(function () {
  'use strict';
  const R = (window.R = {});
  const { min, max, abs, sin, cos, sqrt, floor, ceil, round, PI, hypot, pow } = Math;
  const klemm = (R.klemm = (v, a = 0, b = 1) => min(b, max(a, v)));
  const weich = (a, b, v) => { v = klemm((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  R.zufall = (n) => () => { n = (n + 0x6d2b79f5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  R.leinwand = (w, h, lesen) => { const c = document.createElement('canvas'); c.width = max(1, ceil(w)); c.height = max(1, ceil(h)); c.x = c.getContext('2d', lesen ? { willReadFrequently: true } : undefined); return c; };

  /* ===================== Farben ===================== */

  R.rgb = (hex) => { const n = parseInt(String(hex).slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; };
  R.misch = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  R.css = (c, a = 1) => `rgba(${c.map(round).join()},${a})`;
  /** Farbton drehen (wie CSS hue-rotate) */
  R.drehe = (c, grad) => {
    if (!grad) return c;
    const a = (grad * PI) / 180, k = cos(a), s = sin(a), [r, g, b] = c;
    return [
      r * (0.213 + k * 0.787 - s * 0.213) + g * (0.715 - k * 0.715 - s * 0.715) + b * (0.072 - k * 0.072 + s * 0.928),
      r * (0.213 - k * 0.213 + s * 0.143) + g * (0.715 + k * 0.285 + s * 0.14) + b * (0.072 - k * 0.072 - s * 0.283),
      r * (0.213 - k * 0.213 - s * 0.787) + g * (0.715 - k * 0.715 + s * 0.715) + b * (0.072 + k * 0.928 + s * 0.072)
    ].map((x) => klemm(x, 0, 255));
  };
  /** Farbe an Stelle t; rund = letzte Farbe geht in die erste über, hart = ohne Übergang */
  R.palette = (farben, t, rund, hart) => {
    const n = farben.length;
    if (n < 2) return farben[0];
    t = rund ? (t - floor(t)) * n : klemm(t) * (hart ? n - 1e-6 : n - 1);
    const i = floor(t) % n;
    return hart ? farben[i] : R.misch(farben[i], farben[rund ? (i + 1) % n : min(i + 1, n - 1)], t - floor(t));
  };

  /* ===================== Umrisse ===================== */

  /** Eckpunkte im Uhrzeigersinn. i = Versatz nach innen */
  R.umriss = (form, b, r, W, i = 0) => {
    const { w, h } = b, p = [], z = R.zufall(7);
    r = min(r, min(w, h) / 2);
    const bogen = (cx, cy, rx, ry, a0, a1, n) => { for (let j = 0; j <= n; j++) { const a = (a0 + ((a1 - a0) * j) / n) * PI; p.push([cx + rx * cos(a), cy + ry * sin(a)]); } };
    let innen = i;
    if (form === 'rund') {
      const q = max(r - i, 0), n = q < 1 ? 1 : klemm(ceil(q / 4), 6, 30);
      bogen(i + q, i + q, q, q, 1, 1.5, n); bogen(w - i - q, i + q, q, q, 1.5, 2, n); bogen(w - i - q, h - i - q, q, q, 0, 0.5, n); bogen(i + q, h - i - q, q, q, 0.5, 1, n);
      innen = 0;
    } else if (form === 'oval') bogen(w / 2, h / 2, w / 2, h / 2, 1, 3, 180);
    else if (form === 'schraeg') p.push([0, r], [r, 0], [w - r, 0], [w, r], [w, h - r], [w - r, h], [r, h], [0, h - r]);
    else if (form === 'kerbe') p.push([r, 0], [w - r, 0], [w - r, r], [w, r], [w, h - r], [w - r, h - r], [w - r, h], [r, h], [r, h - r], [0, h - r], [0, r], [r, r]);
    else if (form === 'ticket') { bogen(0, 0, r, r, 0.5, 0, 14); bogen(w, 0, r, r, 1, 0.5, 14); bogen(w, h, r, r, 1.5, 1, 14); bogen(0, h, r, r, 2, 1.5, 14); }
    else if (form === 'tech') {
      const k = min(W * 0.55, h / 8), a = w * 0.3, c = r * 0.45, v = h * 0.34;
      p.push([0, r], [r, 0], [a, 0], [a + k, k], [w - a - k, k], [w - a, 0], [w - c, 0], [w, c], [w, v], [w - k, v + k], [w - k, h - v - k], [w, h - v], [w, h - r], [w - r, h], [w - a, h], [w - a - k, h - k], [a + k, h - k], [a, h], [c, h], [0, h - c], [0, h - v], [k, h - v - k], [k, v + k], [0, v]);
    } else if (form === 'sechseck') { const c = min(w / 4, h * 0.29); p.push([c, 0], [w - c, 0], [w, h / 2], [w - c, h], [c, h], [0, h / 2]); }
    else if (form === 'krakelig') {
      const a = min(W * 0.55 + r * 0.1, min(w, h) / 6), nx = max(3, round(w / (W * 4 + 40))), ny = max(3, round(h / (W * 4 + 40))), v = () => z() * a;
      for (let j = 0; j < nx; j++) p.push([(w * j) / nx + (j ? 0 : v()), v()]);
      for (let j = 0; j < ny; j++) p.push([w - v(), (h * j) / ny + (j ? 0 : v())]);
      for (let j = 0; j < nx; j++) p.push([w - (w * j) / nx - (j ? 0 : v()), h - v()]);
      for (let j = 0; j < ny; j++) p.push([v(), h - (h * j) / ny - (j ? 0 : v())]);
    } else if (form === 'wolke') {
      const q = klemm(r, 12, min(w, h) / 6), nx = max(2, round((w - q) / (2 * q))), ny = max(2, round((h - q) / (2 * q))), sx = (w - q) / nx / 2, sy = (h - q) / ny / 2, o = q / 2;
      for (let j = 0; j < nx; j++) bogen(o + sx * (2 * j + 1), o, sx, o, 1, 2, 10);
      for (let j = 0; j < ny; j++) bogen(w - o, o + sy * (2 * j + 1), o, sy, 1.5, 2.5, 10);
      for (let j = nx; j--;) bogen(o + sx * (2 * j + 1), h - o, sx, o, 0, 1, 10);
      for (let j = ny; j--;) bogen(o, o + sy * (2 * j + 1), o, sy, 0.5, 1.5, 10);
    } else p.push([0, 0], [w, 0], [w, h], [0, h]);
    let q = p.filter((a, j) => { const v = p[(j + p.length - 1) % p.length]; return hypot(a[0] - v[0], a[1] - v[1]) > 0.05; });
    if (innen) {
      const n = q.map((a, j) => { const c = q[(j + 1) % q.length], l = hypot(c[0] - a[0], c[1] - a[1]); return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; });
      q = q.map((a, j) => { const u = n[(j + q.length - 1) % q.length], v = n[j], f = innen / max(0.35, 1 + u[0] * v[0] + u[1] * v[1]); return [a[0] + (u[0] + v[0]) * f, a[1] + (u[1] + v[1]) * f]; });
    }
    return q.map((a) => [a[0] + b.x, a[1] + b.y]);
  };

  R.pfad = (x, p) => { x.beginPath(); p.forEach((a, i) => (i ? x.lineTo(a[0], a[1]) : x.moveTo(a[0], a[1]))); x.closePath(); };

  /** Weg am Rahmen entlang: an(s) = [x, y, nx, ny] mit Normale nach innen */
  R.bahn = (p) => {
    const k = [];
    let L = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = hypot(dx, dy); if (l > 0.01) { k.push({ x: a[0], y: a[1], dx: dx / l, dy: dy / l, l, s: L }); L += l; } });
    const tab = new Uint16Array(ceil(L / 8) + 2);
    for (let i = 0, j = 0; i < tab.length; i++) { while (j < k.length - 1 && k[j + 1].s <= i * 8) j++; tab[i] = j; }
    const an = (s) => { s -= floor(s / L) * L; let j = tab[floor(s / 8)]; while (j < k.length - 1 && k[j + 1].s <= s) j++; const e = k[j], t = s - e.s; return [e.x + e.dx * t, e.y + e.dy * t, -e.dy, e.dx]; };
    return { k, L, an };
  };
  /** Gerade Stücke zwischen scharfen Ecken, damit Muster sauber an den Ecken enden */
  R.laeufe = (b) => {
    const l = [];
    b.k.forEach((e, i) => { const v = b.k[(i + b.k.length - 1) % b.k.length]; if (v.dx * e.dx + v.dy * e.dy < 0.93) l.push(e.s); });
    return l.length ? l.map((s, i) => ({ s, l: (i + 1 < l.length ? l[i + 1] : l[0] + b.L) - s })) : [{ s: 0, l: b.L }];
  };

  /* ===================== Rauschen und Strukturen ===================== */

  const TAB = new Float32Array(65536), zr = R.zufall(42);
  for (let i = 0; i < 65536; i++) TAB[i] = zr();
  const rau = (x, y) => {
    const i = floor(x), j = floor(y);
    let u = x - i, v = y - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = ((j & 255) << 8), b = (((j + 1) & 255) << 8), k = i & 255, l = (i + 1) & 255;
    return (TAB[a + k] * (1 - u) + TAB[a + l] * u) * (1 - v) + (TAB[b + k] * (1 - u) + TAB[b + l] * u) * v;
  };
  R.rau = rau;
  const viel = (x, y) => rau(x, y) * 0.53 + rau(x * 2.1, y * 2.1) * 0.27 + rau(x * 4.3, y * 4.3) * 0.13 + rau(x * 8.7, y * 8.7) * 0.07;
  const ader = (v) => 1 - abs(v * 2 - 1);

  /** Helligkeit um 1. u = Weg entlang des Rahmens, q = Tiefe, x/y = Bild (alles in Pixeln bei 1920 x 1080) */
  const STRUKTUR = {
    gebuerstet: (u, q) => 0.8 + 0.28 * rau(u * 0.012, q * 1.7) + 0.16 * rau(u * 0.09, q * 3.1),
    holz: (u, q) => { const t = q * 0.16 + viel(u * 0.004, q * 0.035) * 9; return 0.62 + 0.3 * abs(sin(t * 1.6)) + 0.3 * rau(u * 0.012, q * 1.3) - 0.35 * weich(0.86, 0.95, ader(viel(u * 0.003 + 9, q * 0.05))); },
    stein: (u, q, x, y) => { const n = viel(x * 0.035, y * 0.035); return 0.55 + 0.75 * n + 0.18 * (rau(x * 0.7, y * 0.7) - 0.5) - 0.5 * weich(0.95, 0.995, ader(viel(x * 0.012 + 40, y * 0.012))); },
    karbon: (u, q, x, y) => { const a = floor(x / 6), b = floor(y / 6), h = (((a + b) % 4) + 4) % 4 < 2; return h ? 0.62 + 0.5 * (1 - abs(((x / 6) % 1) * 2 - 1)) : 0.45 + 0.3 * (1 - abs(((y / 6) % 1) * 2 - 1)); },
    leder: (u, q, x, y) => 0.72 + 0.5 * weich(0.1, 0.55, abs(viel(x * 0.16, y * 0.16) - 0.5) * 5) * (0.75 + 0.4 * rau(x * 0.05, y * 0.05)),
    rost: (u, q, x, y) => { const n = viel(x * 0.03, y * 0.03); return 1 - 0.55 * weich(0.48, 0.62, n) * (0.6 + 0.6 * rau(x * 0.5, y * 0.5)) + 0.1 * rau(x * 0.9, y * 0.9); },
    marmor: (u, q, x, y) => { const n = viel(x * 0.008, y * 0.008); return 1.04 - 0.55 * pow(ader((n * 5 + x * 0.002) % 1), 9) - 0.18 * viel(x * 0.02 + 7, y * 0.02); },
    eis: (u, q, x, y) => 0.88 + 0.75 * pow(ader(viel(x * 0.02, y * 0.02)), 14) + 0.55 * pow(ader(viel(x * 0.05 + 30, y * 0.05)), 18) + 0.12 * rau(x * 0.3, y * 0.3),
    stoff: (u, q, x, y) => 0.75 + 0.22 * abs(sin(x * 0.9)) + 0.22 * abs(sin(y * 0.9)) + 0.1 * rau(x * 0.4, y * 0.05),
    waben: (u, q, x, y) => { const s = 11; x /= s; y /= s * 1.732; const a = hypot(x - round(x), (y - round(y)) * 1.732), b = hypot(x - floor(x) - 0.5, (y - floor(y) - 0.5) * 1.732); return 0.55 + 0.6 * weich(0.02, 0.2, abs(a - b)); },
    rillen: (u, q) => 0.75 + 0.45 * abs(sin(q * 0.55)),
    koernung: (u, q, x, y) => 0.8 + 0.4 * TAB[((floor(y) & 255) << 8) + (floor(x) & 255)],
    pixel: (u, q, x, y) => 0.7 + 0.5 * TAB[((floor(y / 8) & 255) << 8) + (floor(x / 8) & 255)]
  };
  /** Steigung quer zum Rahmen: v = 0 außen, 1 innen */
  const PROFIL = {
    flach: () => 0,
    gewoelbt: (v) => 1.5 * cos(PI * v),
    kante: (v) => 1.15 * (1 - weich(0.16, 0.26, v)) - 1.15 * weich(0.74, 0.84, v),
    hohl: (v) => -1.3 * cos(PI * v),
    doppel: (v) => 1.4 * cos(4 * PI * v),
    stufen: (v) => 1.6 * (weich(0, 0.06, v) - weich(0.1, 0.16, v)) - 1.4 * (weich(0.36, 0.42, v) - weich(0.48, 0.54, v)) - 1.4 * (weich(0.7, 0.76, v) - weich(0.86, 0.94, v))
  };
  /** Grundhelligkeit, Tiefe der Schatten, Stärke und Schärfe des Glanzes */
  const GLANZ = { flach: [0, 0, 1], matt: [0.75, 0, 1], seidenmatt: [0.85, 0.3, 9], glanz: [0.95, 0.85, 38], metallic: [1.1, 0.6, 16], schillernd: [0.8, 0.6, 20], glas: [0.6, 0.9, 30], neon: [0, 0, 1], chrom: [0, 0, 1] };
  const chrom = (t) => (t > 0 ? 0.32 + 1.5 * weich(0, 0.22, t) - 0.55 * weich(0.3, 1, t) : 0.32 + 0.75 * weich(0, 0.75, -t));

  /**
   * Rahmen berechnen. o: g = Zeichenfläche {x,y,w,h}, p = Umriss, W = Dicke, e = 1 px bei 1920 x 1080,
   * oberflaeche, struktur, strukturStaerke, profil, profilStaerke, licht (Grad), sichtbar(x,y), farbe(x,y,s,v)
   * Ergebnis: maske, schatten (Licht und Schatten als Schwarz/Weiß), farbe, kacheln (belegte Rechtecke)
   */
  R.koerper = (o) => {
    const { g, p, W, e } = o, gw = g.w, gh = g.h, bahn = R.bahn(p), K = bahn.k, KL = 32;
    const mk = R.leinwand(gw, gh, true), sk = R.leinwand(gw, gh), fk = R.leinwand(gw, gh);
    mk.x.translate(-g.x, -g.y); mk.x.fillStyle = '#fff'; R.pfad(mk.x, p); mk.x.fill(); mk.x.setTransform(1, 0, 0, 1, 0, 0);
    const mi = mk.x.getImageData(0, 0, gw, gh), si = sk.x.createImageData(gw, gh), fi = fk.x.createImageData(gw, gh), M = mi.data, S = si.data, F = fi.data;
    const st = STRUKTUR[o.struktur], pr = PROFIL[o.profil] || PROFIL.flach, [kd, ks, ns] = GLANZ[o.oberflaeche] || GLANZ.matt, art = o.oberflaeche;
    const la = ((o.licht - 90) * PI) / 180, lx = cos(la) * 0.66, ly = sin(la) * 0.66, lz = 0.75, hl = hypot(lx, ly, lz + 1), hx = lx / hl, hy = ly / hl, hz = (lz + 1) / hl, grund = pow(hz, ns);
    const alt = [];
    let offen = [];
    const kacheln = [];
    for (let ty = 0; ty < gh; ty += KL) {
      const reihe = [];
      for (let tx = 0; tx < gw; tx += KL) {
        const cx = g.x + tx + KL / 2, cy = g.y + ty + KL / 2;
        let nah = 1e9;
        for (let i = 0; i < K.length; i++) { const k = K[i], t = klemm((cx - k.x) * k.dx + (cy - k.y) * k.dy, 0, k.l); alt[i] = hypot(cx - k.x - k.dx * t, cy - k.y - k.dy * t); if (alt[i] < nah) nah = alt[i]; }
        const y1 = min(gh, ty + KL), x1 = min(gw, tx + KL);
        if (nah > W + 24) { for (let y = ty; y < y1; y++) M.fill(0, (y * gw + tx) * 4, (y * gw + x1) * 4); continue; }
        const nk = K.filter((k, i) => alt[i] <= nah + 46), letzte = reihe[reihe.length - 1];
        if (letzte && letzte[0] + letzte[1] === tx) letzte[1] = x1 - letzte[0]; else reihe.push([tx, x1 - tx]);
        for (let y = ty; y < y1; y++) for (let x = tx; x < x1; x++) {
          const j = (y * gw + x) * 4;
          if (!M[j + 3]) continue;
          const px = g.x + x + 0.5, py = g.y + y + 0.5;
          let d2 = 1e12, nx = 0, ny = 0, s = 0;
          for (let i = 0; i < nk.length; i++) {
            const k = nk[i], rx = px - k.x, ry = py - k.y;
            let t = rx * k.dx + ry * k.dy;
            t = t < 0 ? 0 : t > k.l ? k.l : t;
            const ax = rx - k.dx * t, ay = ry - k.dy * t, q = ax * ax + ay * ay;
            if (q < d2) { d2 = q; s = k.s + t; if (q > 0.5) { nx = ax; ny = ay; } else { nx = -k.dy; ny = k.dx; } }
          }
          const d = sqrt(d2), nl = hypot(nx, ny) || 1;
          nx /= nl; ny /= nl;
          const a = klemm(W - d + 0.5) * o.sichtbar(px, py);
          if (a <= 0) { M[j + 3] = 0; continue; }
          const v = klemm(d / W), h = pr(v) * o.profilStaerke;
          const nz = 1 / sqrt(1 + h * h), n1 = -h * nx * nz, n2 = -h * ny * nz;
          let l = 1, gl = 0, da = 1;
          if (art === 'chrom') l = chrom(klemm((n1 * lx + n2 * ly) * 1.35 + 0.16 + 0.12 * sin(s / e / 90) + 0.1 * sin((px + py) / e / 160), -1, 1)) * (h || o.profil !== 'flach' ? 1 : 1.1);
          else if (art === 'neon') { const m = 1 - abs(2 * v - 1); gl = 0.92 * weich(0.3, 0.85, m); l = 0.75 + 0.3 * m; da = 0.35 + 0.65 * weich(0, 0.35, m); }
          else {
            l = 1 + kd * ((n1 * lx + n2 * ly + nz * lz) / lz - 1);
            if (ks) gl = ks * max(0, pow(max(0, n1 * hx + n2 * hy + nz * hz), ns) - grund * 0.9);
            if (art === 'metallic') l *= 0.93 + 0.14 * TAB[((y & 255) << 8) + (x & 255)];
            if (art === 'glanz') gl += 0.16 * weich(0.52, 0.46, v) * weich(0.06, 0.14, v);
            if (art === 'glas') { da = 0.3 + 0.5 * weich(0.72, 1, abs(2 * v - 1)); gl += 0.28 * weich(0.5, 0.42, v) * weich(0.08, 0.16, v); }
          }
          if (st) l *= 1 + (st(s / e, d / e, px / e, py / e) - 1) * o.strukturStaerke;
          const deck = (M[j + 3] / 255) * a;
          M[j + 3] = 255 * deck * da;
          const hell = klemm(max(0, l - 1) * 0.75 + gl), tief = klemm(1 - l, 0, 0.95), dunkel = o.oberflaeche === 'chrom' ? tief : tief * (1 - 0.32 * tief);
          if (hell >= dunkel) { S[j] = S[j + 1] = S[j + 2] = 255; S[j + 3] = 255 * hell * deck; } else S[j + 3] = 255 * dunkel * deck;
          let c = o.farbe(px, py, s / bahn.L, v);
          if (art === 'schillernd') c = R.drehe(c, 70 * sin(v * 3.5 + s / e / 70 + (px - py) / e / 260));
          F[j] = c[0]; F[j + 1] = c[1]; F[j + 2] = c[2]; F[j + 3] = 255;
        }
      }
      // gleiche Spalten untereinander zu großen Rechtecken zusammenfassen
      const neu = [];
      reihe.forEach(([x, w]) => { const a = offen.find((q) => q[0] === x && q[2] === w); if (a) { a[3] = min(gh, ty + KL) - a[1]; neu.push(a); } else { const q = [x, ty, w, min(gh, ty + KL) - ty]; kacheln.push(q); neu.push(q); } });
      offen = neu;
    }
    mk.x.putImageData(mi, 0, 0); sk.x.putImageData(si, 0, 0); fk.x.putImageData(fi, 0, 0);
    return { maske: mk, schatten: sk, farbe: fk, kacheln };
  };
})();
