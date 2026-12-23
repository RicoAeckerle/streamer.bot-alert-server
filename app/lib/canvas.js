'use strict';
/*
 * Leinwand (Auflösung), auf der Overlays, Widgets und Alerts positioniert werden.
 * Zentral (Standard 1920×1080); mit „individual“ lässt sich die Auflösung pro Overlay bzw. pro Widget (Einzelansicht)
 * einstellen – ist der Schalter aus, gilt überall die zentrale.   Datei: config/canvas.json
 * Die OBS-Browserquelle sollte genau diese Auflösung haben.
 */
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { log, readJson } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'canvas.json');
const PRESETS = [[1920, 1080], [1280, 720], [2560, 1440], [3840, 2160], [1080, 1920], [720, 1280]];
let data = { version: 1, w: 1920, h: 1080, individual: false };

const dim = (v, d) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(7680, Math.max(160, n)) : d;
};
function norm(c, d = { w: 1920, h: 1080 }) {
  const o = c && typeof c === 'object' ? c : {};
  return { w: dim(o.w, d.w), h: dim(o.h, d.h) };
}
function init() {
  const d = readJson(FILE, null);
  if (d) data = { version: 1, ...norm(d), individual: d.individual === true };
}
function save() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
}
const central = () => ({ w: data.w, h: data.h });
const individual = () => data.individual;
/** Wirksame Leinwand: eigene (nur wenn „individual“ an) oder zentrale */
const effective = (own) => (data.individual && own ? norm(own, central()) : central());
function set(input = {}) {
  const before = central();
  const next = norm({ w: input.w ?? data.w, h: input.h ?? data.h });
  data = { version: 1, ...next, individual: input.individual !== undefined ? !!input.individual : data.individual };
  save();
  log(`Leinwand: ${data.w}×${data.h}${data.individual ? ' (pro Overlay einstellbar)' : ''}`);
  return { before, after: central(), changed: before.w !== next.w || before.h !== next.h };
}
const state = () => ({ ...central(), individual: data.individual, presets: PRESETS });

module.exports = { init, central, individual, effective, set, state, norm, PRESETS, FILE };
