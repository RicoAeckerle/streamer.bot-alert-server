'use strict';
/*
 * Streamer.bot-Ereignisse zentral: Speicher (letzte 2000) und Ereignisbibliothek (pro Ereignisart der Aufbau der Daten
 * mit Variablennamen statt Werten). Variablen kommen aus der Doku (sbdocs.json, vor jedem Build abgeglichen) und
 * aus dem, was tatsächlich ankommt. Neue oder geänderte Ereignisarten erzeugen Ereignis-Infos (notices).
 * Dateien: config/sbevents.json (Speicher), config/sblibrary.json (Bibliothek)
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const notices = require('./notices');
const { readJson, debouncedSaver } = require('./util');

const STORE_FILE = path.join(cfg.CONFIG_DIR, 'sbevents.json');
const LIB_FILE = path.join(cfg.CONFIG_DIR, 'sblibrary.json');
const STORE_MAX = 2000;
const MAX_VARS = 250;
let docs = { sources: {}, events: {} };
try { docs = require('./sbdocs.json'); } catch { /* ohne Doku */ }

let store = [];
let lib = { version: 1, baseline: false, known: [], docVars: {}, types: {} };
let storeSaver = null;
let libSaver = null;
let affectedAlerts = () => [];
let relevant = () => true; // nur für diese Ereignisarten Infos über neue Variablen (sonst z.B. bei jeder Chat-Variante)

// ------------------------------------------------------------ Variablen aus Daten
/** Daten flach machen: { "user.name": "Anna", "bits": 100, "emotes.0.name": "Kappa" } (begrenzt) */
function flatten(obj, prefix = '', out = {}, depth = 0) {
  if (depth > 6 || Object.keys(out).length >= MAX_VARS) return out;
  if (Array.isArray(obj)) {
    if (!obj.length) { out[prefix.slice(0, -1)] = ''; return out; }
    if (obj.every((x) => x === null || typeof x !== 'object')) { out[prefix.slice(0, -1)] = obj.slice(0, 20).join(', '); return out; }
    obj.slice(0, 3).forEach((x, i) => flatten(x, `${prefix}${i}.`, out, depth + 1));
    return out;
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (Object.keys(out).length >= MAX_VARS) break;
      const key = String(k).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
      if (v && typeof v === 'object') flatten(v, `${prefix}${key}.`, out, depth + 1);
      else out[`${prefix}${key}`] = v === null || v === undefined ? '' : v;
    }
    return out;
  }
  if (prefix) out[prefix.slice(0, -1)] = obj;
  return out;
}
const kindOf = (v) => (typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string');
const short = (v) => {
  const s = String(v ?? '');
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
};
/** Variablen laut Doku für eine Ereignisart */
function docVarsOf(type) {
  const d = docs.events[type];
  if (!d) return [];
  return [...new Set([...(d.payload || []).map((f) => f.path), ...(d.trigger || [])])];
}
const allDocTypes = () => Object.entries(docs.sources || {}).flatMap(([s, l]) => l.map((e) => `${s}.${e}`));

// ------------------------------------------------------------ Start / Abgleich mit der Doku
function init(opts = {}) {
  affectedAlerts = opts.affectedAlerts || affectedAlerts;
  relevant = opts.relevant || relevant;
  const s = readJson(STORE_FILE, null);
  if (s && Array.isArray(s.events)) store = s.events.slice(-STORE_MAX);
  const l = readJson(LIB_FILE, null);
  if (l && l.types) lib = { version: 1, baseline: !!l.baseline, known: l.known || [], docVars: l.docVars || {}, types: l.types };
  storeSaver = debouncedSaver(STORE_FILE, () => ({ version: 1, events: store }), 10000);
  libSaver = debouncedSaver(LIB_FILE, () => lib, 2000);
  syncDocs();
}
/** Neue Doku (nach einem Update): neue Ereignisarten und geänderte Variablen als Info melden */
function syncDocs() {
  const types = allDocTypes();
  if (!lib.baseline) {
    // Erster Start mit dieser Funktion: aktuellen Stand übernehmen, ohne Infos zu erzeugen
    lib.known = types;
    for (const t of types) lib.docVars[t] = docVarsOf(t);
    lib.baseline = true;
    libSaver.now();
    return;
  }
  const known = new Set(lib.known);
  for (const t of types) {
    const now = docVarsOf(t);
    if (!known.has(t)) {
      lib.known.push(t);
      notices.info(t, 'neu', { source: 'Doku', alerts: [] });
    } else {
      const before = lib.docVars[t] || [];
      const added = now.filter((v) => !before.includes(v));
      const removed = before.filter((v) => !now.includes(v));
      if (added.length || removed.length) {
        // Umbenennung erkennen: gleicher letzter Namensteil
        const renamed = {};
        for (const r of removed) {
          const leaf = r.split('.').pop().toLowerCase();
          const a = added.find((x) => x.split('.').pop().toLowerCase() === leaf);
          if (a) renamed[r] = a;
        }
        notices.info(t, 'geaendert', { source: 'Doku', added, removed, renamed });
      }
    }
    lib.docVars[t] = now;
  }
  libSaver.later();
}
/** Streamer.bot bietet (nach einem Update) neue Ereignisarten an */
function syncAvailable(available) {
  if (!available) return;
  const known = new Set(lib.known);
  for (const [src, list] of Object.entries(available)) {
    for (const e of list || []) {
      const t = `${src}.${e}`;
      if (known.has(t)) continue;
      lib.known.push(t);
      known.add(t);
      notices.info(t, 'neu', { source: 'Streamer.bot' });
    }
  }
  libSaver.later();
}

// ------------------------------------------------------------ Ereignis aufnehmen
function record(type, data) {
  const flat = flatten(data);
  const json = JSON.stringify(data);
  store.push({ id: crypto.randomBytes(5).toString('hex'), at: Date.now(), type, data: json.length > 12000 ? { _gekuerzt: json.slice(0, 12000) } : data });
  if (store.length > STORE_MAX) store.splice(0, store.length - STORE_MAX);
  storeSaver.later();

  let t = lib.types[type];
  const first = !t;
  if (!t) {
    t = lib.types[type] = { firstSeen: Date.now(), lastSeen: Date.now(), count: 0, vars: {} };
    if (!lib.known.includes(type)) {
      lib.known.push(type);
      notices.info(type, 'neu', { source: 'empfangen' });
    }
  }
  t.count++;
  t.lastSeen = Date.now();
  const added = [];
  for (const [p, v] of Object.entries(flat)) {
    if (!t.vars[p]) {
      if (Object.keys(t.vars).length >= MAX_VARS) continue;
      t.vars[p] = { kind: kindOf(v) };
      if (!first) added.push(p);
    }
    t.vars[p].example = short(v);
  }
  // Neue Variable bei einer bekannten Ereignisart (z.B. optionales Feld zum ersten Mal) -> Info
  if (added.length && relevant(type)) notices.info(type, 'geaendert', { source: 'empfangen', added, removed: [], renamed: {} });
  libSaver.later();
  return flat;
}

// ------------------------------------------------------------ Lesen
/** Aufbau mit Variablennamen statt Werten, z.B. { user: { name: "{user.name}" } } */
function templateOf(paths) {
  const root = {};
  for (const p of paths.sort()) {
    const parts = p.split('.');
    let o = root;
    parts.forEach((k, i) => {
      if (i === parts.length - 1) { if (typeof o === 'object' && o) o[k] = `{${p}}`; return; }
      if (typeof o[k] !== 'object' || o[k] === null) o[k] = {};
      o = o[k];
    });
  }
  return root;
}
/** Alle Variablen einer Ereignisart: Doku + gesehen, mit Beispielwert */
function varsOf(type) {
  const t = lib.types[type] || { vars: {} };
  const doc = new Set(docVarsOf(type));
  const all = [...new Set([...Object.keys(t.vars), ...doc])].sort();
  return all.map((p) => ({ path: p, doc: doc.has(p), seen: !!t.vars[p], kind: (t.vars[p] && t.vars[p].kind) || 'string', example: t.vars[p] ? t.vars[p].example : '' }));
}
function library() {
  const types = [...new Set([...Object.keys(lib.types), ...Object.keys(docs.events)])].sort();
  return types.map((type) => {
    const t = lib.types[type];
    const vars = varsOf(type);
    return { type, count: t ? t.count : 0, lastSeen: t ? t.lastSeen : null, vars: vars.length, seenVars: vars.filter((v) => v.seen).length, alerts: affectedAlerts(type) };
  });
}
function libraryEntry(type) {
  const vars = varsOf(type);
  return { type, vars, template: templateOf(vars.map((v) => v.path)), count: lib.types[type] ? lib.types[type].count : 0, alerts: affectedAlerts(type) };
}
/** Letztes gespeichertes Ereignis dieser Art (für „Mit Beispiel testen“) */
function latest(type) {
  for (let i = store.length - 1; i >= 0; i--) if (store[i].type === type) return store[i];
  return null;
}
/** Beispiel aus der Bibliothek (Doku-Variablen ohne Wert = leer) */
function example(type) {
  const out = {};
  for (const v of varsOf(type)) out[v.path] = v.example !== undefined ? v.example : '';
  return out;
}
const events = ({ type = '', limit = 100 } = {}) => store.filter((e) => !type || e.type === type).slice(-Math.min(500, limit)).reverse();
function clear() { store = []; storeSaver.now(); }
const docsInfo = () => ({ generatedAt: docs.generatedAt, clientVersion: docs.clientVersion, docsCommit: docs.docsCommit, events: Object.keys(docs.events).length });
const flush = () => { if (storeSaver) storeSaver.flush(); if (libSaver) libSaver.flush(); };

module.exports = { init, record, flatten, syncAvailable, varsOf, library, libraryEntry, latest, example, events, clear, docsInfo, flush, allDocTypes };
