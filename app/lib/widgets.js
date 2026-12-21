'use strict';
/*
 * Widgets: eigene HTML/JS-Overlays, die neben den Alerts laufen.
 *   Ebene "background"  (Hintergrund, z.B. Intro-Timer, Abspann) – gestartet/gestoppt, blockiert nichts
 *   Ebene "persistent"  (Dauerhaft, z.B. Rahmen)                  – ein/aus
 * Alerts liegen immer obenauf.
 *
 * Jedes Widget ist ein Ordner in /data/widgets/<id>/ mit index.html und optional widget.json.
 * Eingebaute Widgets (z.B. Chat) liegen im Image (app/widgets/<id>/) und sind damit nach jedem Update aktuell;
 * ein gleichnamiger Ordner in /data/widgets hat Vorrang.
 *
 * Jedes Widget hat Standard-Einstellungen und eine Standard-Position: für die Einzelansicht
 * /widget/<id>/view und als Vorlage, wenn es in ein Overlay (overlays.js) eingefügt wird.
 * Im Overlay hat jede Instanz eigene Einstellungen, Position, Ebene und Reihenfolge.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { unzip } = require('./zip');
const { HttpError, log, slugName, clampInt, readJson, writeJsonAtomic, debouncedSaver } = require('./util');

const STATE_FILE = path.join(cfg.CONFIG_DIR, 'widgets.json');
const STORE_DIR = path.join(cfg.CONFIG_DIR, 'widget-data');
const FORMAT = 1;
const LAYERS = ['background', 'persistent'];
const FIELD_TYPES = ['text', 'textarea', 'number', 'color', 'checkbox', 'select', 'media', 'range'];
const STORE_MAX = 1024 * 1024;
const BUILTIN_DIR = path.join(__dirname, '..', 'widgets');

let state = { version: FORMAT, widgets: {} };
let saver = null;
let onChange = () => {};

function init(changeHandler) {
  onChange = changeHandler || onChange;
  for (const d of [cfg.WIDGETS_DIR, STORE_DIR]) {
    try { fs.mkdirSync(d, { recursive: true }); } catch (e) { log(`Ordner ${d}: ${e.message}`); }
  }
  state = readJson(STATE_FILE, { version: FORMAT, widgets: {} });
  if (!state.widgets || typeof state.widgets !== 'object') state.widgets = {};
  state.version = FORMAT;
  migrateProfiles();
  saver = debouncedSaver(STATE_FILE, () => state, 500);
  const running = list().filter((w) => w.running).map((w) => w.id);
  log(`${list().length} Widget(s) gefunden${running.length ? `, laufend: ${running.join(', ')}` : ''}`);
}

const dataDir = (id) => path.join(cfg.WIDGETS_DIR, id);
const builtinDir = (id) => path.join(BUILTIN_DIR, id);
const hasIndex = (dir) => fs.existsSync(path.join(dir, 'index.html'));
/** Eingebaut = nur im Image vorhanden (kein eigener Ordner in /data/widgets) */
const isBuiltin = (id) => !!id && !hasIndex(dataDir(id)) && hasIndex(builtinDir(id));
const dirOf = (id) => (isBuiltin(id) ? builtinDir(id) : dataDir(id));
const st = (id) => (state.widgets[id] = state.widgets[id] || {});

function exists(id) {
  return !!id && (hasIndex(dataDir(id)) || hasIndex(builtinDir(id)));
}
function needWritable(id) {
  const wid = need(id);
  if (isBuiltin(wid)) throw new HttpError(400, `„${wid}“ ist ein eingebautes Widget – seine Dateien kommen mit jedem Update neu und lassen sich nicht ändern. Einstellungen und Position gehen aber.`);
  return wid;
}

function need(id) {
  const clean = slugName(id);
  if (!exists(clean)) throw new HttpError(404, `Widget „${id}“ nicht gefunden`);
  return clean;
}

// ------------------------------------------------------------ Manifest
function normalizeFields(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, f] of Object.entries(raw).slice(0, 120)) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(key) || !f || typeof f !== 'object') continue;
    const type = FIELD_TYPES.includes(f.type) ? f.type : 'text';
    const field = { type, label: String(f.label || key).slice(0, 80) };
    if (f.description) field.description = String(f.description).slice(0, 300);
    if (f.group) field.group = String(f.group).slice(0, 40); // Gruppe = ausklappbarer Abschnitt in der Verwaltung
    if (type === 'number' || type === 'range') {
      for (const k of ['min', 'max', 'step']) if (Number.isFinite(Number(f[k]))) field[k] = Number(f[k]);
    }
    if (type === 'select') {
      field.options = (Array.isArray(f.options) ? f.options : [])
        .slice(0, 100)
        .map((o) => (typeof o === 'object' && o ? { value: String(o.value), label: String(o.label ?? o.value) } : { value: String(o), label: String(o) }));
    }
    field.default = coerce(field, f.default);
    out[key] = field;
  }
  return out;
}

function coerce(field, v) {
  switch (field.type) {
    case 'number':
    case 'range': {
      let n = Number(v);
      if (!Number.isFinite(n)) n = Number.isFinite(field.min) ? field.min : 0;
      if (Number.isFinite(field.min)) n = Math.max(field.min, n);
      if (Number.isFinite(field.max)) n = Math.min(field.max, n);
      return n;
    }
    case 'checkbox':
      return v === true || v === 'true' || v === 1 || v === '1' || v === 'on';
    case 'color':
      return /^#[0-9a-fA-F]{3,8}$/.test(String(v || '')) ? String(v) : '#ffffff';
    case 'select': {
      const s = v === undefined || v === null ? '' : String(v);
      return field.options && field.options.length && !field.options.some((o) => o.value === s) ? field.options[0].value : s;
    }
    default:
      return v === undefined || v === null ? '' : String(v).slice(0, 5000);
  }
}

function manifest(id) {
  const m = readJson(path.join(dirOf(id), 'widget.json'), {}) || {};
  let mtime = 0;
  for (const f of ['index.html', 'widget.json']) {
    try { mtime = Math.max(mtime, fs.statSync(path.join(dirOf(id), f)).mtimeMs); } catch { /* fehlt */ }
  }
  return {
    id,
    name: String(m.name || id).slice(0, 80),
    description: String(m.description || '').slice(0, 1000),
    version: String(m.version || '').slice(0, 20),
    author: String(m.author || '').slice(0, 80),
    layer: LAYERS.includes(m.layer) ? m.layer : 'background',
    order: clampInt(m.order, -1000, 1000, 0),
    // Ausblendzeit nach "stop" in Sekunden (fadeOut); stopDelay (ms) aus frühen Entwürfen wird noch verstanden
    fadeOut: fadeOutSec(m),
    fields: normalizeFields(m.fields),
    startData: m.startData && typeof m.startData === 'object' && !Array.isArray(m.startData) ? m.startData : {},
    alwaysOn: m.alwaysOn === true, // läuft immer (z.B. Chat), kein Starten/Stoppen
    showInMainDefault: m.showInMain !== false, // beim ersten Start ins Overlay "standard" übernehmen (Standard ja)
    defaultLayout: normalizeLayout(m.layout),
    // Streamer.bot-Ereignisse, die das Widget live bekommen möchte (werden automatisch abonniert)
    streamerbot: (Array.isArray(m.streamerbot) ? m.streamerbot : []).map(String).filter((t) => /^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(t)).slice(0, 100),
    builtin: isBuiltin(id),
    mtime: Math.round(mtime),
  };
}

function fadeOutSec(m) {
  let n = parseFloat(String(m.fadeOut ?? '').replace(',', '.'));
  if (!Number.isFinite(n) && Number.isFinite(Number(m.stopDelay))) n = Number(m.stopDelay) / 1000;
  return Number.isFinite(n) ? Math.min(30, Math.max(0, Math.round(n * 10) / 10)) : 0.5;
}

/** Position auf der 1920x1080-Leinwand: Mittelpunkt x/y in Pixeln, Größe in Prozent */
function normalizeLayout(l, d = { x: 960, y: 540, scale: 100 }) {
  const o = l && typeof l === 'object' ? l : {};
  const n = (v, min, max, def) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v) * 10) / 10)) : def);
  return { x: n(o.x, -1920, 3840, d.x), y: n(o.y, -1080, 2160, d.y), scale: n(o.scale, 5, 400, d.scale) };
}

// ------------------------------------------------------------ Standard-Einstellungen
/**
 * Version 0.3 hatte Profile pro Widget: das aktive Profil wird zum Standard. Ebene/Reihenfolge/"im Haupt-Overlay"
 * bleiben als legacy* erhalten, bis overlays.js daraus einmalig das Overlay "standard" gebaut hat.
 */
function migrateProfiles() {
  for (const s of Object.values(state.widgets)) {
    if (s.profiles && typeof s.profiles === 'object') {
      const p = s.profiles[s.activeProfile] || Object.values(s.profiles)[0] || {};
      s.settings = p.settings || s.settings || {};
      if (p.layout) s.layout = p.layout;
      delete s.profiles;
      delete s.activeProfile;
    }
  }
}
function settingsFor(id, man = manifest(id), saved = st(id).settings || {}) {
  const out = {};
  for (const [k, f] of Object.entries(man.fields)) out[k] = saved && k in saved ? coerce(f, saved[k]) : f.default;
  return out;
}
function layoutFor(id, man = manifest(id), l = st(id).layout) {
  return normalizeLayout(l, man.defaultLayout);
}
/** Vollständige Einstellungen (mit Standardwerten) für beliebige gespeicherte Werte, z.B. einer Overlay-Instanz */
function coerceSettings(id, values) {
  return settingsFor(id, manifest(id), values || {});
}
/** Für die Übernahme in das Overlay "standard": Widgets, die bisher im Haupt-Overlay erschienen */
function legacyMainItems() {
  return list().filter((w) => {
    const s = st(w.id);
    return s.showInMain === undefined ? w.showInMainDefault : s.showInMain !== false;
  }).map((w) => {
    const s = st(w.id);
    return {
      widget: w.id, settings: w.settings, layout: w.layout,
      layer: LAYERS.includes(s.layer) ? s.layer : w.layer, order: Number.isInteger(s.order) ? s.order : w.order,
    };
  });
}
function clearLegacy() {
  for (const s of Object.values(state.widgets)) {
    delete s.showInMain;
    delete s.layer;
    delete s.order;
  }
  saver.now();
}

/** Vollständige Beschreibung (Verwaltung) */
function describe(id) {
  const man = manifest(id);
  const s = st(id);
  return {
    ...man,
    layout: layoutFor(id, man),
    running: man.alwaysOn || !!s.running,
    runId: man.alwaysOn ? 'on' : s.runId || null,
    startedAt: s.startedAt || null,
    lastStartData: s.startData || null,
    settings: settingsFor(id, man),
    src: `/widgets/${encodeURIComponent(id)}/index.html?v=${man.mtime}`,
  };
}

function list() {
  const ids = new Set();
  for (const base of [cfg.WIDGETS_DIR, BUILTIN_DIR]) {
    try {
      for (const d of fs.readdirSync(base, { withFileTypes: true })) if (d.isDirectory() && !d.name.startsWith('.')) ids.add(d.name);
    } catch { /* fehlt */ }
  }
  return [...ids]
    .filter((id) => slugName(id) === id && exists(id))
    .map(describe)
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** Was die Overlays brauchen: alle Widgets mit Status (läuft) und Standard-Einstellungen */
function runningList() {
  return list().map(({ id, name, layer, order, running, runId, startData, lastStartData, settings, src, fadeOut, layout, streamerbot }) => ({
    id, name, layer, order, running, runId, startData: lastStartData || startData || {}, settings, src, fadeOut, layout, streamerbot,
  }));
}

// ------------------------------------------------------------ Steuerung
function changed() {
  saver.now();
  onChange(runningList());
}

function start(id, startData) {
  const wid = need(id);
  if (manifest(wid).alwaysOn) return { id: wid, runId: 'on', running: true, note: 'läuft immer' };
  const s = st(wid);
  s.running = true;
  s.runId = crypto.randomBytes(5).toString('hex');
  s.startedAt = Date.now();
  s.startData = startData && typeof startData === 'object' && Object.keys(startData).length ? startData : manifest(wid).startData;
  log(`Widget „${wid}“ gestartet`);
  changed();
  return { id: wid, runId: s.runId, running: true };
}

function stop(id, reason = 'gestoppt') {
  const wid = need(id);
  if (manifest(wid).alwaysOn) return { id: wid, running: true, note: 'läuft immer – zum Ausblenden „im Haupt-Overlay anzeigen“ abschalten bzw. die Browserquelle ausblenden' };
  const s = st(wid);
  const was = !!s.running;
  s.running = false;
  s.runId = null;
  if (was) {
    log(`Widget „${wid}“ ${reason}`);
    changed();
  }
  return { id: wid, running: false };
}

function toggle(id, startData) {
  const wid = need(id);
  if (manifest(wid).alwaysOn) return start(wid);
  return st(wid).running ? stop(wid) : start(wid, startData);
}

/** Widget meldet "fertig" (z.B. Abspann durchgelaufen) */
function done(id, runId) {
  const wid = need(id);
  const s = st(wid);
  if (!s.running || (runId && s.runId !== runId)) return false;
  stop(wid, 'beendet sich selbst (fertig)');
  return true;
}

function saveSettings(id, values) {
  const wid = need(id);
  const man = manifest(wid);
  const out = {};
  for (const [k, f] of Object.entries(man.fields)) if (values && k in values) out[k] = coerce(f, values[k]);
  st(wid).settings = { ...(st(wid).settings || {}), ...out };
  changed();
  return settingsFor(wid, man);
}

/** Standard-Position (Einzelansicht /widget/<id>/view) */
function setOptions(id, opts = {}) {
  const wid = need(id);
  if ('layout' in opts) st(wid).layout = normalizeLayout(opts.layout, manifest(wid).defaultLayout);
  changed();
  return describe(wid);
}

function remove(id) {
  const wid = needWritable(id);
  fs.rmSync(dataDir(wid), { recursive: true, force: true });
  delete state.widgets[wid];
  try { fs.unlinkSync(path.join(STORE_DIR, `${wid}.json`)); } catch { /* egal */ }
  log(`Widget „${wid}“ gelöscht`);
  changed();
}

// ------------------------------------------------------------ Installation (ZIP oder Ordner)
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;

function installFiles(files, wantedId, overwrite) {
  files = files.filter((f) => !JUNK.test(f.name));
  if (!files.length) throw new HttpError(400, 'Das ZIP ist leer');
  // Gemeinsamen Hauptordner entfernen (z.B. "countdown/index.html" -> "index.html")
  const first = files[0].name.split('/')[0];
  let rootName = null;
  if (files.every((f) => f.name.includes('/') && f.name.split('/')[0] === first)) {
    rootName = first;
    files = files.map((f) => ({ ...f, name: f.name.slice(first.length + 1) }));
  }
  if (!files.some((f) => f.name === 'index.html')) {
    throw new HttpError(400, 'index.html fehlt – sie muss im Hauptordner des ZIPs liegen');
  }
  let id = slugName(wantedId || '');
  if (!id) {
    const manFile = files.find((f) => f.name === 'widget.json');
    let manId = '';
    try { manId = manFile ? JSON.parse(manFile.data.toString('utf8')).id || '' : ''; } catch { /* egal */ }
    id = slugName(manId || rootName || '');
  }
  if (!id) throw new HttpError(400, 'Konnte keinen Widget-Namen ermitteln');
  if (exists(id) && !overwrite) throw new HttpError(409, `Widget „${id}“ existiert bereits`, { exists: true, id });

  const tmp = path.join(cfg.WIDGETS_DIR, `.install-${crypto.randomBytes(4).toString('hex')}`);
  try {
    for (const f of files) {
      const rel = path.posix.normalize(f.name);
      if (rel.startsWith('../') || rel.startsWith('/') || rel === '..' || rel.includes('\0')) throw new HttpError(400, `Ungültiger Pfad im ZIP: ${f.name}`);
      const dest = path.join(tmp, rel);
      if (!dest.startsWith(tmp + path.sep)) throw new HttpError(400, `Ungültiger Pfad im ZIP: ${f.name}`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, f.data);
    }
    const target = dataDir(id);
    const old = `${target}.old-${Date.now()}`;
    if (fs.existsSync(target)) fs.renameSync(target, old);
    fs.renameSync(tmp, target);
    if (fs.existsSync(old)) fs.rmSync(old, { recursive: true, force: true });
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (['EACCES', 'EROFS', 'EPERM'].includes(e.code)) throw new HttpError(500, 'Widget-Ordner ist nicht beschreibbar – Rechte von /data prüfen');
    throw e;
  }
  log(`Widget „${id}“ installiert (${files.length} Dateien)`);
  changed();
  return describe(id);
}

// ------------------------------------------------------------ Einzelne Dateien (MCP)
const TEXT_FILE = /\.(html?|css|js|mjs|json|txt|md|svg|xml|csv)$/i;
function safeRel(id, rel) {
  const base = dirOf(id);
  const clean = path.posix.normalize(String(rel || '').replace(/\\/g, '/').replace(/^\/+/, ''));
  const full = path.resolve(base, clean);
  if (!clean || clean === '.' || clean.startsWith('..') || clean.includes('\0') || !full.startsWith(base + path.sep)) {
    throw new HttpError(400, `Ungültiger Dateipfad: ${rel}`);
  }
  return { full, clean };
}
function listFiles(id) {
  const wid = need(id);
  const out = [];
  const walk = (dir, prefix) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), rel);
      else if (e.isFile()) out.push({ path: rel, size: fs.statSync(path.join(dir, e.name)).size });
    }
  };
  walk(dirOf(wid), '');
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
function readFile(id, rel) {
  const wid = need(id);
  const { full, clean } = safeRel(wid, rel);
  if (!TEXT_FILE.test(clean)) throw new HttpError(400, 'Nur Textdateien (html, css, js, json, …) lassen sich lesen');
  let st;
  try { st = fs.statSync(full); } catch { throw new HttpError(404, `Datei nicht gefunden: ${clean}`); }
  if (st.size > 1024 * 1024) throw new HttpError(413, 'Datei zu groß zum Lesen (max. 1 MB)');
  return fs.readFileSync(full, 'utf8');
}
/** Dateien in ein bestehendes Widget schreiben (anlegen oder überschreiben, nichts löschen) */
function writeFiles(id, files) {
  const wid = needWritable(id);
  let n = 0;
  for (const f of files) {
    const { full } = safeRel(wid, f.name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, f.data);
    n++;
  }
  log(`Widget „${wid}“: ${n} Datei(en) geschrieben`);
  changed();
  return describe(wid);
}
function deleteFile(id, rel) {
  const wid = needWritable(id);
  const { full, clean } = safeRel(wid, rel);
  if (clean === 'index.html') throw new HttpError(400, 'index.html kann nicht gelöscht werden – dafür das ganze Widget löschen');
  try { fs.unlinkSync(full); } catch (e) {
    if (e.code === 'ENOENT') throw new HttpError(404, `Datei nicht gefunden: ${clean}`);
    throw e;
  }
  log(`Widget „${wid}“: ${clean} gelöscht`);
  changed();
}
/** Zustand neu einlesen (nach dem Wiederherstellen einer Sicherung) */
function reload() {
  state = readJson(STATE_FILE, { version: FORMAT, widgets: {} });
  if (!state.widgets || typeof state.widgets !== 'object') state.widgets = {};
  migrateProfiles();
  changed();
}
const dirPath = (id) => dataDir(slugName(id));

function installZip(buf, wantedId, overwrite) {
  return installFiles(unzip(buf, cfg.MAX_WIDGET_MB * 1048576), wantedId, overwrite);
}

/** Beispiel-Widgets aus dem Image kopieren (nur beim ersten Start) */
function installExamples() {
  let n = 0;
  try {
    for (const d of fs.readdirSync(cfg.EXAMPLES_DIR, { withFileTypes: true })) {
      if (!d.isDirectory() || exists(d.name)) continue;
      fs.cpSync(path.join(cfg.EXAMPLES_DIR, d.name), dataDir(d.name), { recursive: true });
      n++;
    }
  } catch (e) {
    log(`Beispiel-Widgets nicht installiert: ${e.message}`);
  }
  return n;
}

// ------------------------------------------------------------ Dateien & Speicher
function filePath(id, rel) {
  const wid = slugName(id);
  const base = dirOf(wid);
  const full = path.resolve(base, rel || 'index.html');
  if (!wid || !full.startsWith(base + path.sep)) throw new HttpError(400, 'Ungültiger Pfad');
  return full;
}

const storeFile = (id) => path.join(STORE_DIR, `${need(id)}.json`);

function storageGet(id) {
  return readJson(storeFile(id), {});
}

function storageWrite(id, obj) {
  const json = JSON.stringify(obj);
  if (json.length > STORE_MAX) throw new HttpError(413, 'Widget-Speicher voll (max. 1 MB)');
  writeJsonAtomic(storeFile(id), obj);
  return obj;
}

function storageSet(id, key, value) {
  const obj = storageGet(id);
  if (value === undefined || value === null) delete obj[key];
  else obj[String(key).slice(0, 100)] = value;
  return storageWrite(id, obj);
}

function context(id) {
  const w = describe(need(id));
  return {
    id: w.id, name: w.name, runId: w.runId, running: w.running, startData: w.lastStartData || w.startData || {},
    settings: w.settings, layout: w.layout, layer: w.layer,
  };
}

const flush = () => saver && saver.flush();

module.exports = {
  init, list, runningList, describe, start, stop, toggle, done, saveSettings, setOptions, remove,
  isBuiltin, coerceSettings, legacyMainItems, clearLegacy, normalizeLayout, LAYERS,
  installZip, installFiles, installExamples, filePath, storageGet, storageWrite, storageSet, context, flush, exists,
  listFiles, readFile, writeFiles, deleteFile, reload, dirPath, STATE_FILE,
};
