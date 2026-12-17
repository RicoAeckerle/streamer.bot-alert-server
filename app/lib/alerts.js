'use strict';
/* Alert-Definitionen (config/alerts.json), Text-Vorlagen und Aufbau abspielbarer Alerts */
const path = require('path');
const cfg = require('./config');
const media = require('./media');
const { HttpError, log, clampInt, slugName, readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'alerts.json');
const FORMAT = 1; // Formatversion von alerts.json – bei Änderungen hochzählen und unten migrieren
let data = { alerts: [] };
let saver = null;
const unknown = new Map(); // empfangene, aber nicht angelegte Alert-Namen
const lastPick = new Map(); // zuletzt gewähltes Medium pro Alert (für Zufall ohne Wiederholung)

function init() {
  data = readJson(FILE, { version: FORMAT, alerts: [] });
  if (!Array.isArray(data.alerts)) data.alerts = [];
  saver = debouncedSaver(FILE, () => data, 1000);
  migrate();
  log(`${data.alerts.length} Alert(s) geladen`);
}

/** Hebt ältere Datenformate auf den aktuellen Stand (Updates dürfen keine Daten verlieren) */
function migrate() {
  const from = data.version || 0;
  if (from > FORMAT) {
    log(`WARNUNG: alerts.json stammt von einer neueren Version (Format ${from}) – Downgrade nicht empfohlen`);
    return;
  }
  if (from === FORMAT) return;
  // Format 0 -> 1: nur Versionsfeld ergänzt
  data.version = FORMAT;
  saver.now();
  log(`alerts.json auf Format ${FORMAT} aktualisiert`);
}

// ------------------------------------------------------------ Vorlagen
const PH_RE = /\{([A-Za-z0-9_.-]+)(?:\|([^}]*))?\}/g;

function placeholders(tpl) {
  const keys = [];
  for (const m of String(tpl || '').matchAll(PH_RE)) if (!keys.includes(m[1])) keys.push(m[1]);
  return keys;
}

/** {user} -> Wert, {user|Jemand} -> Ersatzwert. Sternchen in Werten werden maskiert (kein Hervorheben durch Chat-Texte). */
function renderTemplate(tpl, vars = {}) {
  const lower = {};
  for (const k of Object.keys(vars)) lower[k.toLowerCase()] = vars[k];
  return String(tpl || '').replace(PH_RE, (_, key, def) => {
    let v = vars[key];
    if (v === undefined) v = lower[key.toLowerCase()];
    if (v === undefined || v === null || v === '') return def ?? '';
    return String(v).replace(/\*/g, '\\*');
  });
}

function cleanVars(input) {
  const out = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(input)) {
    if (n >= 300) break;
    if (v === null || v === undefined || typeof v === 'object') continue;
    const key = String(k).slice(0, 60);
    if (!key) continue;
    out[key] = String(v).slice(0, 1000);
    n++;
  }
  return out;
}

// ------------------------------------------------------------ Definitionen
function normalize(input, existing, { requireName = true } = {}) {
  const name = slugName(input.name);
  if (requireName && !name) throw new HttpError(400, 'Bitte einen Namen vergeben (a–z, 0–9, - und _)');
  const mediaList = Array.isArray(input.media) ? input.media : input.media ? [input.media] : [];
  const testVars = {};
  if (input.testVars && typeof input.testVars === 'object') {
    for (const [k, v] of Object.entries(input.testVars).slice(0, 50)) {
      if (v !== null && v !== undefined && typeof v !== 'object') testVars[String(k).slice(0, 60)] = String(v).slice(0, 500);
    }
  }
  return {
    name,
    enabled: input.enabled !== false,
    media: [...new Set(mediaList.map(String).filter(Boolean))].slice(0, 20),
    text: String(input.text || '').replace(/\r\n/g, '\n').slice(0, 500),
    volume: clampInt(input.volume, 0, 100, cfg.DEFAULT_VOLUME),
    duration: clampInt(input.duration, 500, cfg.MAX_ALERT_MS, cfg.DEFAULT_DURATION),
    style: String(input.style || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
    testVars,
    // Nur vom Server gepflegt:
    lastVars: existing ? existing.lastVars || null : null,
    lastVarsAt: existing ? existing.lastVarsAt || null : null,
    lastTriggered: existing ? existing.lastTriggered || null : null,
    count: existing ? existing.count || 0 : 0,
  };
}

const list = () => [...data.alerts].sort((a, b) => a.name.localeCompare(b.name, 'de'));
const get = (name) => data.alerts.find((a) => a.name === slugName(name)) || null;

function save(originalName, input) {
  const existing = originalName ? get(originalName) : null;
  if (originalName && !existing) throw new HttpError(404, `Alert „${originalName}“ nicht gefunden`);
  const unk = unknown.get(slugName(input.name));
  const alert = normalize(input, existing || (unk ? { lastVars: unk.vars, lastVarsAt: unk.at } : null));
  const clash = get(alert.name);
  if (clash && clash !== existing) throw new HttpError(409, `Es gibt bereits einen Alert „${alert.name}“`);
  if (existing) data.alerts[data.alerts.indexOf(existing)] = alert;
  else data.alerts.push(alert);
  unknown.delete(alert.name);
  saver.now();
  return alert;
}

function remove(name) {
  const a = get(name);
  if (!a) throw new HttpError(404, `Alert „${name}“ nicht gefunden`);
  data.alerts.splice(data.alerts.indexOf(a), 1);
  saver.now();
}

function recordReceived(alert, vars) {
  alert.lastVars = vars;
  alert.lastVarsAt = Date.now();
  alert.lastTriggered = Date.now();
  alert.count = (alert.count || 0) + 1;
  saver.later();
}

function recordUnknown(name, vars) {
  const prev = unknown.get(name);
  unknown.set(name, { name, vars, at: Date.now(), count: (prev ? prev.count : 0) + 1 });
  if (unknown.size > 20) unknown.delete(unknown.keys().next().value);
}
const listUnknown = () => [...unknown.values()].sort((a, b) => b.at - a.at);
const dismissUnknown = (name) => unknown.delete(slugName(name));

// ------------------------------------------------------------ Medien-Referenzen
function mediaUsage() {
  const map = {};
  for (const a of data.alerts) for (const m of a.media) (map[m] = map[m] || []).push(a.name);
  return map;
}
function renameMediaRefs(from, to) {
  let changed = false;
  for (const a of data.alerts) {
    const i = a.media.indexOf(from);
    if (i !== -1) {
      a.media[i] = to;
      a.media = [...new Set(a.media)];
      changed = true;
    }
  }
  if (changed) saver.now();
}
function removeMediaRefs(name) {
  let changed = false;
  for (const a of data.alerts) {
    if (a.media.includes(name)) {
      a.media = a.media.filter((m) => m !== name);
      changed = true;
    }
  }
  if (changed) saver.now();
}

// ------------------------------------------------------------ Abspielbare Alerts
/** Wählt zufällig ein vorhandenes Medium, möglichst nicht dasselbe wie beim letzten Mal */
function pickMedia(key, files) {
  const available = files.map((f) => media.playable(f)).filter(Boolean);
  if (!available.length) return null;
  let pool = available;
  if (available.length > 1 && lastPick.has(key)) pool = available.filter((p) => p.file !== lastPick.get(key));
  const pick = pool[Math.floor(Math.random() * pool.length)];
  lastPick.set(key, pick.file);
  return pick;
}

/** Baut aus Definition + Variablen das Objekt, das ans Overlay geht */
function buildPlayable(def, vars = {}, key = def.name || '') {
  const text = renderTemplate(def.text, vars).slice(0, 1000);
  const files = def.media || [];
  const pick = files.length ? pickMedia(key, files) : null;
  const warnings = [];
  if (files.length && !pick) warnings.push('Keine der hinterlegten Mediendateien wurde gefunden');
  if (!pick && !text.trim()) {
    throw new HttpError(files.length ? 404 : 400, files.length
      ? 'Mediendatei(en) nicht gefunden und kein Text vorhanden'
      : 'Der Alert hat weder ein Medium noch einen Text');
  }
  return {
    play: {
      kind: pick ? pick.kind : 'text',
      src: pick ? pick.src : null,
      text,
      volume: clampInt(def.volume, 0, 100, cfg.DEFAULT_VOLUME),
      duration: clampInt(def.duration, 500, cfg.MAX_ALERT_MS, cfg.DEFAULT_DURATION),
      style: String(def.style || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
    },
    media: pick ? pick.file : null,
    warnings,
  };
}

const flush = () => saver && saver.flush();

module.exports = {
  init, flush, placeholders, renderTemplate, cleanVars, normalize, list, get, save, remove,
  recordReceived, recordUnknown, listUnknown, dismissUnknown,
  mediaUsage, renameMediaRefs, removeMediaRefs, buildPlayable,
};
