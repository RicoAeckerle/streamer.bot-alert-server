/*
 * Rahmen-Studio: Vorlagen. Jede Einstellung auf „Wie Vorlage“ kommt von hier.
 * d Dicke, ecke Eckengröße, ob Oberfläche, st Struktur, fa Farben, vl Verlauf, rep Wiederholungen, wa Wandern,
 * mu Muster, mf Musterfarben (leer = passend zum Rahmen), mw Wirkung, mg Mustergröße, ma Abstand,
 * lk Leuchtstärke, lg Leuchtweite, zl Zierlinie, ef Effekte [Art, Werte], ec Eckverzierung [Form, Werte]
 */
(function () {
  'use strict';
  const R = window.R;
  const STANDARD = { d: 28, form: 'eckig', ecke: 40, profil: 'gewoelbt', ob: 'matt', st: 'keine', sts: 1, fa: ['#9146ff'], vl: 'umlauf', rep: 1, wa: 0, wi: 45, mu: 'keins', mf: null, mw: 'erhaben', mg: 1, ma: 1, lk: 0, lg: 30, zl: 'keine', ef: [], ec: null };
  const REGENBOGEN = ['#ff2d55', '#ff9500', '#ffe100', '#2bdc4e', '#00c8ff', '#5a5cff', '#d23cff'];
  const GOLD = ['#f7d774', '#c8902a', '#ffe9a3', '#a86f1a'];

  const V = (R.VORLAGEN = {
    modern: { d: 14, form: 'rund', ecke: 34, ob: 'seidenmatt', fa: ['#7b4dff', '#00c2ff'], vl: 'linear', lk: 0.45, lg: 26, ef: [['lauflicht', { anzahl: 1, tempo: 0.8, groesse: 1.3, farbe: 'weiss', staerke: 0.8 }]] },
    minimal: { d: 5, form: 'rund', ecke: 22, profil: 'flach', ob: 'flach', fa: ['#ffffff'] },
    elegant: { d: 34, profil: 'stufen', ob: 'seidenmatt', fa: ['#1b1a22', '#2d2a38'], vl: 'linear', mu: 'ranken', mf: ['#d9b45a', '#a97f2c', '#ffe9ad'], mg: 0.62, zl: 'beide', ec: ['schnoerkel', { g: 170, f: GOLD, bezug: 'aussen', sitz: 100 }], ef: [['schimmer', { tempo: 0.5, staerke: 0.55, farbe: '#ffe9ad' }]] },
    chrom: { d: 26, form: 'rund', ecke: 46, ob: 'chrom', fa: ['#cfd8e3'], ef: [['schimmer', { tempo: 0.7, farbe: 'weiss' }]] },
    gold: { d: 32, profil: 'doppel', ob: 'chrom', fa: ['#ffcf4a', '#e8a21c'], rep: 2, ec: ['schnoerkel', { g: 180, f: GOLD, sitz: 100 }], ef: [['funkeln', { farbe: '#fff3c4', staerke: 0.9 }], ['schimmer', { tempo: 0.5, farbe: '#fff3c4', staerke: 0.7 }]] },
    neon: { d: 11, form: 'rund', ecke: 40, ob: 'neon', fa: ['#ff2bd6', '#7a3cff', '#00e5ff'], lk: 1.5, lg: 60, ef: [['puls', { tempo: 0.7, staerke: 0.5 }], ['flackern', { tempo: 0.35, staerke: 0.5 }]] },
    gaming: { d: 16, form: 'tech', ecke: 46, profil: 'kante', ob: 'glanz', fa: REGENBOGEN, wa: 45, lk: 0.9, lg: 38, ef: [['energie', { staerke: 0.55, farbe: 'weiss' }]] },
    cyberpunk: { d: 24, form: 'tech', ecke: 60, profil: 'kante', ob: 'metallic', st: 'waben', fa: ['#16202c', '#203246'], vl: 'linear', mu: 'schaltkreis', mf: ['#00f0ff', '#ff2a6d'], mw: 'leuchtend', mg: 1.1, lk: 0.5, zl: 'innen', zf: '#ff2a6d', ec: ['technik', { g: 110, f: ['#00f0ff', '#ff2a6d'], sitz: 100, bezug: 'innen' }], ef: [['glimmen', { tempo: 1.2 }], ['stoerung', { tempo: 0.5, anzahl: 5, farbe: '#ff2a6d' }]] },
    crazy: { d: 38, form: 'krakelig', ecke: 60, profil: 'gewoelbt', ob: 'glanz', fa: ['#ff3d7f', '#ffd400', '#2ee6a6', '#3da5ff', '#b44dff'], vl: 'hart', rep: 5, wa: 25, mu: 'zickzack', mf: ['#ffffff'], mw: 'gemalt', ec: ['sterne', { g: 130, f: ['#ffd400', '#ff3d7f'], anim: 'drehen' }], ef: [['konfetti', { farbe: 'bunt' }]] },
    comic: { d: 26, form: 'krakelig', ecke: 30, profil: 'flach', ob: 'flach', fa: ['#ffd400', '#ff9a00'], vl: 'quer', mu: 'punkte', mf: ['#e8262a'], mw: 'gemalt', ma: 0.8, zl: 'beide', zf: '#111111' },
    holz: { d: 44, profil: 'stufen', ob: 'matt', st: 'holz', fa: ['#9a6233', '#7d4a22'], rep: 3, ec: ['beschlag', { g: 120, f: ['#5c6168', '#2b2e33', '#c9d1da'], sitz: 100 }] },
    stein: { d: 42, form: 'schraeg', ecke: 40, profil: 'kante', ob: 'matt', st: 'stein', fa: ['#8d8f94', '#6d7076'], mu: 'maeander', mw: 'graviert', mg: 0.85 },
    fantasy: { d: 44, form: 'kerbe', ecke: 34, profil: 'kante', ob: 'matt', st: 'stein', fa: ['#4d5160', '#3a3d4c'], mu: 'runen', mf: ['#4fe3ff'], mw: 'leuchtend', lk: 0.25, ec: ['runenkreis', { g: 150, f: ['#4fe3ff', '#c4f7ff'], sitz: 0, bezug: 'mitte', anim: 'drehen', tempo: 0.25 }], ef: [['glimmen', { farbe: '#4fe3ff', tempo: 0.7 }], ['glut', { farbe: '#4fe3ff', staerke: 0.6 }]] },
    tribal: { d: 36, profil: 'flach', ob: 'seidenmatt', st: 'leder', fa: ['#1c1416', '#2a1a1a'], mu: 'tribal', mf: ['#e23b2e', '#ff8a3c'], mw: 'erhaben', mg: 1.15, ec: ['tribal', { g: 210, f: ['#e23b2e', '#ff8a3c'], sitz: 100 }], ef: [['schimmer', { tempo: 0.6, farbe: '#ff8a3c', staerke: 0.5 }]] },
    kelten: { d: 40, profil: 'kante', ob: 'metallic', st: 'rost', sts: 0.4, fa: ['#1f4a38', '#2b6249'], vl: 'linear', mu: 'flechtband', mf: ['#e3bd62', '#241a0a'], mg: 0.9, mw: 'erhaben', ec: ['edelstein', { g: 80, f: ['#1fbf7a', '#e3bd62', '#a8ffd8'], sitz: 0, bezug: 'mitte' }] },
    steampunk: { d: 42, profil: 'stufen', ob: 'metallic', st: 'gebuerstet', fa: ['#a8682c', '#6e4420', '#c98a44'], rep: 2, mu: 'nieten', mf: ['#d9a55a', '#fff0c8'], ma: 1.6, mg: 0.7, ec: ['zahnraeder', { g: 190, f: ['#b57a35', '#7a4d22', '#2a1a0c'], sitz: 0, bezug: 'mitte', anim: 'drehen', tempo: 0.5 }] },
    pixel: { d: 32, form: 'kerbe', ecke: 32, profil: 'flach', ob: 'flach', st: 'pixel', fa: ['#2b2f77', '#4a2f8f'], mu: 'pixel', mf: ['#5bff6a', '#ffe14a', '#ff5bd0'], mw: 'gemalt', zl: 'beide', zf: '#ffffff', ef: [['blinken', { tempo: 0.8, staerke: 0.8 }]] },
    karbon: { d: 30, form: 'schraeg', ecke: 44, profil: 'kante', ob: 'glanz', st: 'karbon', fa: ['#3a3e45'], zl: 'innen', zf: '#ff2020', ef: [['lauflicht', { farbe: '#ff2020', anzahl: 2 }]] },
    musik: { d: 12, form: 'rund', ecke: 30, ob: 'glanz', fa: ['#19e3c2', '#3a7bff', '#c13cff'], wa: 12, lk: 0.6, ef: [['pegel', {}]], ec: ['noten', { g: 100, f: ['#ffffff', '#19e3c2'], anim: 'schweben' }] },
    herz: { d: 30, form: 'rund', ecke: 60, ob: 'glanz', fa: ['#ff5c93', '#c2185b'], rep: 2, mu: 'herzen', mf: ['#ffffff', '#ffd3e2'], mg: 0.9, ma: 1.4, lk: 0.4, ec: ['herzen', { g: 140, f: ['#ff2d6f'], anim: 'pulsieren' }], ef: [['herzen', { farbe: '#ff5c93' }]] },
    totenkopf: { d: 40, profil: 'kante', ob: 'metallic', st: 'rost', fa: ['#3c3a3c', '#252326'], mu: 'dornen', mf: ['#a9adb3', '#6a6d73'], ec: ['schaedel', { g: 150, f: ['#e9e4d6', '#17120f'], sitz: 10 }], ef: [['glut', { farbe: '#ff5a1f' }]] },
    feuer: { d: 30, profil: 'gewoelbt', ob: 'metallic', st: 'rost', fa: ['#3a0f08', '#6b1a08'], mu: 'flammen', mf: ['#ff6a00', '#ffd23c'], mg: 1.2, mw: 'leuchtend', lk: 0.8, lf: '#ff5a00', lg: 50, ef: [['feuer', { farbe: 'verlauf:#ffe27a,#ff9a1f,#ff4a00,#7a1000' }], ['glut', { farbe: '#ff8a1f' }]] },
    eis: { d: 34, form: 'schraeg', ecke: 34, profil: 'kante', ob: 'glanz', st: 'eis', fa: ['#9fe4ff', '#4aa3e8'], rep: 2, mu: 'kristalle', mf: ['#d9f6ff', '#8fd2f5'], mg: 1.1, lk: 0.5, lf: '#7fd8ff', ec: ['flocken', { g: 150, f: ['#ffffff'], anim: 'drehen', tempo: 0.3 }], ef: [['funkeln', { farbe: 'weiss' }], ['schnee', { farbe: 'weiss', staerke: 0.7 }]] },
    weltraum: { d: 30, form: 'rund', ecke: 50, ob: 'schillernd', fa: ['#1a1147', '#3c1a78', '#0d2a5e'], mu: 'sterne', mf: ['#ffffff', '#b9c8ff'], mg: 0.5, ma: 2, mw: 'leuchtend', lk: 0.6, lf: '#7a5cff', ef: [['funkeln', { farbe: 'weiss' }], ['lauflicht', { farbe: '#9fd0ff', anzahl: 1, groesse: 1.6 }]] },
    blitz: { d: 20, form: 'schraeg', ecke: 36, profil: 'kante', ob: 'metallic', fa: ['#20304a', '#35507a'], lk: 0.6, lf: '#4aa8ff', ef: [['blitze', { farbe: '#6ab8ff', anzahl: 3 }], ['energie', { farbe: '#4aa8ff', staerke: 0.6 }]] },
    natur: { d: 34, form: 'rund', ecke: 30, ob: 'matt', st: 'holz', fa: ['#5b3f26', '#6f4e2e'], mu: 'ranken', mf: ['#5fbf4a', '#3c7a30', '#ffd1e8'], mg: 1.25, ec: ['ranke', { g: 230, f: ['#5fbf4a', '#3c7a30', '#ffb3d4', '#ffe27a'], sitz: 100 }], ef: [['blaetter', { farbe: 'liste:#5fbf4a,#8fd66a,#3c7a30', staerke: 0.9 }]] },
    fruehling: { d: 32, form: 'wolke', ecke: 26, ob: 'matt', fa: ['#a8e6a1', '#fff2a8', '#ffc4dd', '#b9e2ff'], mu: 'blumen', mf: ['#ff8fbd', '#ffffff', '#ffd23c'], mg: 0.95, ma: 1.3, ec: ['blumen', { g: 150, f: ['#ff8fbd', '#ffffff', '#ffd23c'], anim: 'wackeln' }], ef: [['blueten', { farbe: 'liste:#ffc4dd,#ff9fc6,#ffffff' }]] },
    ostern: { d: 36, form: 'rund', ecke: 60, ob: 'seidenmatt', fa: ['#bfe8a0', '#fdf0a0', '#c8dcff', '#f7c6e4'], mu: 'eier', mf: ['#ff7eb0', '#5bb8ff', '#ffc93c', '#8b6cff', '#ffffff'], mg: 1.05, ma: 1.2, ec: ['eier', { g: 150, f: ['#ff7eb0', '#5bb8ff', '#ffc93c', '#8b6cff', '#ffffff'], anim: 'wackeln' }], ef: [['blueten', { farbe: 'liste:#ffd9ea,#fff3b0,#d8f3c4' }]] },
    sommer: { d: 34, form: 'rund', ecke: 40, ob: 'glanz', fa: ['#00b7d8', '#7be6e0', '#ffe39a', '#ffb85c'], vl: 'linear', wi: 180, mu: 'muscheln', mf: ['#fff3d6', '#ffc7a8', '#d98a5f'], ma: 1.6, ec: ['sonnen', { g: 170, f: ['#ffcf2e', '#ff9d1f'], anim: 'drehen', tempo: 0.4 }], ef: [['blasen', { farbe: 'weiss', staerke: 0.8 }]] },
    herbst: { d: 36, ob: 'matt', st: 'holz', fa: ['#7a4a22', '#5e3617'], mu: 'ahorn', mf: ['#e2561b', '#f2a51f', '#a82c12'], mg: 1.1, ec: ['ahorn', { g: 170, f: ['#e2561b', '#f2a51f', '#a82c12'], anim: 'wackeln' }], ef: [['blaetter', { farbe: 'liste:#e2561b,#f2a51f,#a82c12,#c97b1a' }]] },
    halloween: { d: 38, form: 'krakelig', ecke: 30, ob: 'matt', st: 'stein', fa: ['#2a1838', '#3d1f52'], mu: 'kuerbisse', mf: ['#ff7a18', '#4c7a2a', '#ffe14a'], mg: 1, ma: 1.5, lk: 0.5, lf: '#ff7a18', ec: ['spinnweb', { g: 240, f: ['#d8d4e2', '#15101c'], sitz: 100, bezug: 'innen' }], ef: [['blinken', { tempo: 0.6, staerke: 0.7 }], ['glut', { farbe: '#8dff3c', staerke: 0.6 }]] },
    winter: { d: 34, form: 'rund', ecke: 40, ob: 'seidenmatt', fa: ['#5f9fd6', '#a9d8f5'], vl: 'linear', wi: 180, mu: 'eiszapfen', mf: ['#e8f7ff', '#ffffff'], mg: 1.25, ec: ['flocken', { g: 150, f: ['#ffffff'], anim: 'drehen', tempo: 0.25 }], ef: [['schnee', { farbe: 'weiss' }]] },
    weihnachten: { d: 38, form: 'rund', ecke: 30, ob: 'matt', fa: ['#1f5a2c', '#174822'], mu: 'tannen', mf: ['#2f8a40', '#1f6a30', '#e0202c', '#ffffff'], mg: 1.35, ec: ['schleife', { g: 170, f: ['#e0202c', '#a8121c', '#ffcf4a'], sitz: 15, bezug: 'mitte', dreh: 'aus' }], ef: [['lichterkette', { farbe: 'liste:#ff3b3b,#ffd23c,#4aff6a,#4aa8ff' }], ['schnee', { farbe: 'weiss' }]] },
    silvester: { d: 30, profil: 'doppel', ob: 'chrom', fa: ['#2a2d5e', '#4a3f9a'], mu: 'raketen', mf: ['#ffd23c', '#ff5ba8', '#5be0ff'], mg: 1.1, ma: 1.4, mw: 'leuchtend', lk: 0.5, lf: '#ffd23c', ef: [['feuerwerk', { farbe: 'bunt' }], ['konfetti', { farbe: 'bunt', staerke: 0.8 }]] },
    valentin: { d: 30, form: 'rund', ecke: 70, ob: 'glanz', fa: ['#ff8fb3', '#e0345f'], rep: 2, mu: 'herzen', mf: ['#ffffff', '#ffe1ea'], mg: 0.85, ma: 1.3, lk: 0.5, ec: ['herzen', { g: 170, f: ['#e0345f'], anim: 'pulsieren' }], ef: [['herzen', { farbe: 'liste:#ff5c86,#ffb0c8,#ffffff' }]] }
  });

  /** Feiertag, sonst Jahreszeit */
  R.saison = (d = new Date()) => {
    const j = d.getFullYear(), m = d.getMonth() + 1, t = d.getDate(), z = m * 100 + t;
    if (z >= 1228 || z <= 102) return 'silvester';
    if (m === 12) return 'weihnachten';
    if (z >= 212 && z <= 214) return 'valentin';
    if (z >= 1017 && z <= 1101) return 'halloween';
    // Ostersonntag nach Gauß/Meeus, ab eine Woche vorher bis Ostermontag
    const a = j % 19, b = (j / 100) | 0, c = j % 100, h = (19 * a + b - ((b / 4) | 0) - (((b - (((b + 8) / 25) | 0) + 1) / 3) | 0) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * ((c / 4) | 0) - h - (c % 4)) % 7, q = h + l - 7 * (((a + 11 * h + 22 * l) / 451) | 0) + 114;
    const o = (new Date(j, ((q / 31) | 0) - 1, (q % 31) + 1) - new Date(j, m - 1, t)) / 864e5;
    if (o > -1.5 && o < 7.5) return 'ostern';
    return m <= 2 ? 'winter' : m <= 5 ? 'fruehling' : m <= 8 ? 'sommer' : 'herbst';
  };
  R.vorlage = (name) => Object.assign({}, STANDARD, V[name === 'auto' ? R.saison() : name] || V.modern);
  R.BUNT = REGENBOGEN;
})();
