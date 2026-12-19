'use strict';
/* Alert-Definitionen (config/alerts.json), Text-Vorlagen und Aufbau abspielbarer Alerts */
const path = require('path');
const cfg = require('./config');
const media = require('./media');
const { HttpError, log, clampInt, slugName, readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'alerts.json');
const FORMAT = 3; // Formatversion von alerts.json – bei Änderungen hochzählen und unten migrieren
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

/** Neu einlesen (nach dem Wiederherstellen einer Sicherung) */
function reload() {
  data = readJson(FILE, { version: FORMAT, alerts: [] });
  if (!Array.isArray(data.alerts)) data.alerts = [];
  migrate();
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
  // Format 1 -> 2: Dauer in Sekunden statt Millisekunden
  if (from < 2) {
    for (const a of data.alerts) {
      if (Number.isFinite(Number(a.duration))) a.duration = Math.round(Number(a.duration) / 100) / 10;
    }
  }
  // Format 2 -> 3: zusätzlicher Sound (parallel zum Medium), Originalton stumm, Ende-Regel
  if (from < 3) {
    for (const a of data.alerts) {
      if (!Array.isArray(a.sounds)) a.sounds = [];
      if (a.soundVolume === undefined) a.soundVolume = a.volume ?? cfg.DEFAULT_VOLUME;
      if (a.mediaMuted === undefined) a.mediaMuted = false;
      if (a.endWith === undefined) a.endWith = '';
    }
  }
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

/** Parameter-Vorlage für HTML-Alerts: "name={user}&count={count}" -> "name=Max&count=12" (URL-kodiert) */
function renderParams(tpl, vars = {}) {
  const lower = {};
  for (const k of Object.keys(vars)) lower[k.toLowerCase()] = vars[k];
  const val = (t) => String(t || '').replace(PH_RE, (_, key, def) => {
    let v = vars[key];
    if (v === undefined) v = lower[key.toLowerCase()];
    return v === undefined || v === null || v === '' ? def ?? '' : String(v);
  });
  return String(tpl || '').split('&').map((part) => part.trim()).filter(Boolean).map((part) => {
    const i = part.indexOf('=');
    const key = (i === -1 ? part : part.slice(0, i)).trim();
    return key ? `${encodeURIComponent(key)}=${encodeURIComponent(i === -1 ? '' : val(part.slice(i + 1)))}` : '';
  }).filter(Boolean).join('&');
}

// ------------------------------------------------------------ Position auf der 1920x1080-Leinwand
const DEFAULT_LAYOUT = { media: { x: 960, y: 540, scale: 100 }, text: { x: 960, y: 900, scale: 100 } };
const num = (v, min, max, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : d;
};
/** x/y = Mittelpunkt in Pixeln (1920x1080), scale in Prozent */
function normalizePos(p, d) {
  const o = p && typeof p === 'object' ? p : {};
  return { x: num(o.x, -1920, 3840, d.x), y: num(o.y, -1080, 2160, d.y), scale: num(o.scale, 5, 400, d.scale) };
}
function normalizeLayout(l) {
  const o = l && typeof l === 'object' ? l : {};
  return { media: normalizePos(o.media, DEFAULT_LAYOUT.media), text: normalizePos(o.text, DEFAULT_LAYOUT.text) };
}
/** Dauer in Sekunden (0,5 … MAX_ALERT) */
const durationSec = (v) => {
  const str = String(v ?? '').trim().replace(',', '.');
  // leer/fehlend = Standarddauer (Number('') wäre 0 -> sonst 0,5 s)
  return num(str === '' ? NaN : str, 0.5, cfg.MAX_ALERT_MS / 1000, cfg.DEFAULT_DURATION / 1000);
};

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
/** Wann endet ein Alert mit zusätzlichem Sound? Liegen beide Längen höchstens END_TOLERANCE auseinander, zählt immer das Längere. */
const END_WITH = ['media', 'sound'];
const END_TOLERANCE = 2; // Sekunden
function normalize(input, existing, { requireName = true } = {}) {
  const name = slugName(input.name);
  if (requireName && !name) throw new HttpError(400, 'Bitte einen Namen vergeben (a–z, 0–9, - und _)');
  const mediaList = Array.isArray(input.media) ? input.media : input.media ? [input.media] : [];
  const soundList = Array.isArray(input.sounds) ? input.sounds : input.sounds ? [input.sounds] : [];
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
    // Zusätzlicher Sound: läuft gleichzeitig zum Medium (mehrere = Zufallsauswahl)
    sounds: [...new Set(soundList.map(String).filter(Boolean))].slice(0, 20),
    soundVolume: clampInt(input.soundVolume, 0, 100, clampInt(input.volume, 0, 100, cfg.DEFAULT_VOLUME)),
    mediaMuted: input.mediaMuted === true, // Originalton von Video/HTML stumm
    endWith: END_WITH.includes(input.endWith) ? input.endWith : '', // '' = das Längere zählt
    duration: durationSec(input.duration),
    style: String(input.style || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
    htmlParams: String(input.htmlParams || '').replace(/[\r\n]/g, '').slice(0, 500),
    layout: normalizeLayout(input.layout),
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
  for (const a of data.alerts) {
    for (const m of new Set([...a.media, ...(a.sounds || [])])) (map[m] = map[m] || []).push(a.name);
  }
  return map;
}
function renameMediaRefs(from, to) {
  let changed = false;
  for (const a of data.alerts) {
    for (const key of ['media', 'sounds']) {
      const arr = a[key] || [];
      const i = arr.indexOf(from);
      if (i !== -1) {
        arr[i] = to;
        a[key] = [...new Set(arr)];
        changed = true;
      }
    }
  }
  if (changed) saver.now();
}
function removeMediaRefs(name) {
  let changed = false;
  for (const a of data.alerts) {
    for (const key of ['media', 'sounds']) {
      if ((a[key] || []).includes(name)) {
        a[key] = a[key].filter((m) => m !== name);
        changed = true;
      }
    }
  }
  if (changed) saver.now();
}

// ------------------------------------------------------------ Abspielbare Alerts
/** Wählt zufällig ein vorhandenes Medium, möglichst nicht dasselbe wie beim letzten Mal */
function pickMedia(key, files, onlyKind = null) {
  const available = files.map((f) => media.playable(f)).filter((p) => p && (!onlyKind || p.kind === onlyKind));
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
  const sounds = def.sounds || [];
  const soundPick = sounds.length ? pickMedia(`${key}\u0000sound`, sounds, 'audio') : null;
  const warnings = [];
  if (files.length && !pick) warnings.push('Keine der hinterlegten Mediendateien wurde gefunden');
  if (sounds.length && !soundPick) warnings.push('Keiner der hinterlegten zusätzlichen Sounds wurde gefunden');
  if (!pick && !text.trim() && !soundPick) {
    throw new HttpError(files.length ? 404 : 400, files.length
      ? 'Mediendatei(en) nicht gefunden und kein Text vorhanden'
      : 'Der Alert hat weder ein Medium noch einen Text');
  }
  const play = {
    kind: pick ? pick.kind : 'text',
    src: pick ? pick.src : null,
    text,
    volume: clampInt(def.volume, 0, 100, cfg.DEFAULT_VOLUME),
    duration: Math.round(durationSec(def.duration) * 1000), // ms (nur intern fürs Overlay)
    style: String(def.style || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
    layout: normalizeLayout(def.layout),
  };
  if (def.mediaMuted === true) play.mediaMuted = true;
  if (soundPick) {
    play.sound = { src: soundPick.src, volume: clampInt(def.soundVolume, 0, 100, play.volume) };
    play.endWith = END_WITH.includes(def.endWith) ? def.endWith : '';
    play.endTolerance = END_TOLERANCE;
  }
  if (pick && pick.kind === 'html') {
    const q = renderParams(def.htmlParams, vars);
    if (q) play.src += (play.src.includes('?') ? '&' : '?') + q;
    play.vars = vars; // für das Widget-SDK im HTML-Alert
    play.maxDuration = cfg.MAX_ALERT_MS;
  }
  return {
    play,
    media: pick ? pick.file : null,
    sound: soundPick ? soundPick.file : null,
    warnings,
  };
}

const flush = () => saver && saver.flush();

module.exports = {
  init, reload, FILE, flush, END_TOLERANCE, placeholders, renderTemplate, renderParams, cleanVars, normalize, list, get, save, remove, DEFAULT_LAYOUT,
  recordReceived, recordUnknown, listUnknown, dismissUnknown,
  mediaUsage, renameMediaRefs, removeMediaRefs, buildPlayable,
};
