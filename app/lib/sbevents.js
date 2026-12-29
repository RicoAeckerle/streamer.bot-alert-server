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

const STORE_FILE = path.join(cfg.CONFIG_DIR, 'sbevents.json'); // bis 0.6.3 (wird beim Start übernommen)
const STORE_JSONL = path.join(cfg.CONFIG_DIR, 'sbevents.jsonl');
const { JsonlStore } = require('./jsonl');
const fs = require('fs');
const LIB_FILE = path.join(cfg.CONFIG_DIR, 'sblibrary.json');
const STORE_MAX = 2000;
const MAX_VARS = 250;
let docs = { sources: {}, events: {} };
try { docs = require('./sbdocs.json'); } catch { /* ohne Doku */ }

let store = [];
let lib = { version: 1, baseline: false, known: [], docVars: {}, types: {} };
let storeFile = null;
let storeLimit = () => STORE_MAX; // aus „Verlauf und Archiv“ (0 = unbegrenzt)
let libSaver = null;
let affectedAlerts = () => [];
let usedVars = () => []; // Variablen einer Ereignisart, die Alerts benutzen (klein geschrieben)
const NEW_MS = 7 * 86400000; // so lange gilt eine Variable als „neu“
let sourceOn = () => true; // erlaubte Quellen (Verwaltung → Streamer.bot → Quellen)
const srcOf = (t) => String(t).split('.')[0]; // nur für diese Ereignisarten Infos über neue Variablen (sonst z.B. bei jeder Chat-Variante)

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
  usedVars = opts.usedVars || usedVars;
  sourceOn = opts.sourceEnabled || sourceOn;
  // Ereignisspeicher: JSON-Zeilen (nur anhängen); alte bzw. aus einer Sicherung zurückgespielte sbevents.json übernehmen
  storeFile = new JsonlStore(STORE_JSONL);
  store = storeFile.load();
  const s = readJson(STORE_FILE, null);
  if (s && Array.isArray(s.events)) {
    const ids = new Set(store.map((e) => e.id));
    store = [...store, ...s.events.filter((e) => e && !ids.has(e.id))].sort((a, b) => (a.at || 0) - (b.at || 0));
    try { fs.unlinkSync(STORE_FILE); } catch { /* egal */ }
    trimStore(true);
    storeFile.rewrite(store);
  } else trimStore(false);
  const l = readJson(LIB_FILE, null);
  if (l && l.types) lib = { version: 1, baseline: !!l.baseline, known: l.known || [], docVars: l.docVars || {}, docSince: l.docSince || {}, types: l.types };
  libSaver = debouncedSaver(LIB_FILE, () => lib, 2000);
  // syncDocs() ruft der Server auf, sobald die erlaubten Quellen feststehen
}
/** Neue Doku (nach einem Update): Info nur, wenn eine Variable wegfällt, die ein Alert benutzt; neue merkt sich die Bibliothek */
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
  const knownSources = new Set(lib.known.map(srcOf));
  const newSources = {};
  for (const t of types) {
    const now = docVarsOf(t);
    if (!known.has(t)) {
      lib.known.push(t);
      if (!knownSources.has(srcOf(t))) newSources[srcOf(t)] = (newSources[srcOf(t)] || 0) + 1;
      // neue Ereignisart: keine Info mehr – neue, unbenutzte Ereignisse meldet die Liste „Neu von Streamer.bot“
    } else if (sourceOn(srcOf(t))) {
      const before = lib.docVars[t] || [];
      const added = now.filter((v) => !before.includes(v));
      const removed = before.filter((v) => !now.includes(v));
      for (const v of added) ((lib.docSince = lib.docSince || {})[t] = lib.docSince[t] || {})[v] = Date.now();
      const used = new Set(usedVars(t));
      const hit = removed.filter((v) => used.has(v.toLowerCase()));
      if (hit.length) {
        // Umbenennung erkennen: gleicher letzter Namensteil
        const renamed = {};
        for (const r of hit) {
          const leaf = r.split('.').pop().toLowerCase();
          const a = added.find((x) => x.split('.').pop().toLowerCase() === leaf);
          if (a) renamed[r] = a;
        }
        notices.info(t, 'geaendert', { source: 'Doku', added: Object.values(renamed), removed: hit, renamed });
      }
    }
    lib.docVars[t] = now;
  }
  for (const [src, n] of Object.entries(newSources)) notices.info(src, 'quelle', { source: 'Doku', count: n });
  libSaver.later();
}
/** Streamer.bot bietet (nach einem Update) neue Ereignisarten an */
function syncAvailable(available) {
  if (!available) return;
  const known = new Set(lib.known);
  const knownSources = new Set(lib.known.map(srcOf));
  for (const [src, list] of Object.entries(available)) {
    const fresh = (list || []).filter((e) => !known.has(`${src}.${e}`));
    if (!fresh.length) continue;
    fresh.forEach((e) => { lib.known.push(`${src}.${e}`); known.add(`${src}.${e}`); });
    // Ganz neue Quelle: eine Info für alle; neue Ereignisse einer erlaubten Quelle: je eine Info; sonst still
    if (!knownSources.has(src)) notices.info(src, 'quelle', { source: 'Streamer.bot', count: fresh.length });

  }
  libSaver.later();
}

// ------------------------------------------------------------ Ereignis aufnehmen
function record(type, data) {
  const flat = flatten(data);
  const json = JSON.stringify(data);
  const entry = { id: crypto.randomBytes(5).toString('hex'), at: Date.now(), type, data: json.length > 12000 ? { _gekuerzt: json.slice(0, 12000) } : data };
  store.push(entry);
  storeFile.append(entry);
  trimStore(false);

  let t = lib.types[type];
  const now = Date.now();
  if (!t) {
    t = lib.types[type] = { firstSeen: now, lastSeen: now, count: 0, vars: {} };
    if (!lib.known.includes(type)) {
      lib.known.push(type);

    }
  }
  t.count++;
  t.lastSeen = now;
  for (const [p, v] of Object.entries(flat)) {
    if (!t.vars[p]) {
      if (Object.keys(t.vars).length >= MAX_VARS) continue;
      t.vars[p] = { kind: kindOf(v), since: now }; // neue Werte (Emotes, Antworten …) still merken – sichtbar in der Bibliothek
    }
    t.vars[p].example = short(v);
  }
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
  const docSince = (lib.docSince || {})[type] || {};
  return all.map((p) => {
    const v = t.vars[p];
    const since = (v && v.since) || docSince[p] || null; // null = schon vor 0.8.1 bekannt
    // beim ersten Empfang der Ereignisart ist alles neu – das zählt nicht
    const isNew = !!since && Date.now() - since < NEW_MS && !(v && v.since && v.since === t.firstSeen);
    return { path: p, doc: doc.has(p), seen: !!v, kind: (v && v.kind) || 'string', example: v ? v.example : '', since, isNew };
  });
}
function library() {
  const types = [...new Set([...Object.keys(lib.types), ...Object.keys(docs.events)])].filter((t) => sourceOn(srcOf(t))).sort();
  return types.map((type) => {
    const t = lib.types[type];
    const vars = varsOf(type);
    return { type, count: t ? t.count : 0, lastSeen: t ? t.lastSeen : null, vars: vars.length, seenVars: vars.filter((v) => v.seen).length, newVars: vars.filter((v) => v.isNew).length, alerts: affectedAlerts(type) };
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
/** Neueste zuerst; offset = so viele neueste überspringen („mehr laden“) */
const events = ({ type = '', limit = 100, types = null, offset = 0 } = {}) => {
  const list = store.filter((e) => sourceOn(srcOf(e.type)) && (!type || e.type === type) && (!types || types.includes(e.type)));
  const end = list.length - Math.max(0, offset);
  return list.slice(Math.max(0, end - Math.min(5000, limit)), Math.max(0, end)).reverse();
};
/** Obergrenze (0 = unbegrenzt) einhalten; Datei gelegentlich verdichten */
function trimStore(rewriteNow) {
  const max = storeLimit();
  if (max > 0 && store.length > max) store.splice(0, store.length - max);
  if (!rewriteNow && storeFile) storeFile.maybeCompact(store);
}
function setLimit(fn) { storeLimit = fn; trimStore(false); }
const storeAll = () => store.slice();
const storeCount = () => store.length;
function clear() { store = []; storeFile.rewrite([]); }
const docsInfo = () => ({ generatedAt: docs.generatedAt, clientVersion: docs.clientVersion, docsCommit: docs.docsCommit, events: Object.keys(docs.events).length });
const flush = () => { if (storeFile) storeFile.flush(); if (libSaver) libSaver.flush(); };

/** Bekannte Ereignisarten: Bibliothek (gesehen / von Streamer.bot gemeldet) + Doku */
function knownTypes() {
  return new Set([...lib.known, ...Object.keys(lib.types), ...Object.keys(docs.events)]);
}

module.exports = { setLimit, storeAll, storeCount, STORE_JSONL, knownTypes, init, syncDocs, record, flatten, syncAvailable, varsOf, library, libraryEntry, latest, example, events, clear, docsInfo, flush, allDocTypes };
