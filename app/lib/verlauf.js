'use strict';
/*
 * Verlauf und Archiv
 *  - Obergrenzen der Verlaufslisten (0 = unbegrenzt): Ereignisspeicher, Stream-Protokoll, Alert-Verlauf, Webansichten
 *  - Archiv nach dem Stream: alle Listen in eine ZIP (/data/verlauf, je Liste JSON + CSV), danach geleert
 *    (Chat-Verlauf wird nur geleert). Auslöser: 30 min nach „Stream offline“ (abgebrochen, wenn er wieder online geht),
 *    Streamer.bot 1 h nicht verbunden, 1 h keine Ereignisse (nicht, solange der Stream online ist), „Jetzt archivieren“.
 *  - Archiv laden: ausgewählte Listen als getrennte, temporäre Listen nur zum Ansehen
 *    (bis zum nächsten automatischen Archiv oder „Leeren“).
 *   Datei: config/verlauf.json
 */
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { HttpError, log, readJson } = require('./util');
const { ZipWriter, openZip } = require('./zip');

const DIR = path.join(cfg.DATA_DIR, 'verlauf');
const FILE = path.join(cfg.CONFIG_DIR, 'verlauf.json');
const KEEP_MAX = 21;
const OFFLINE_DELAY = 30 * 60 * 1000;
const IDLE = 60 * 60 * 1000;
const LISTS = {
  sbevents: { label: 'Ereignisspeicher', file: 'ereignisspeicher' },
  session: { label: 'Stream-Protokoll', file: 'stream-protokoll' },
  history: { label: 'Alert-Verlauf', file: 'alert-verlauf' },
  feed: { label: 'Webansichten (Ereignisliste und Zähler)', file: 'webansichten' },
};
const VIEWABLE = ['sbevents', 'session', 'history']; // mit Umschalter „Aktuell | Geladen“

let settings = null;
let deps = null; // { sbevents, session, queue, feed, chat }
let loaded = null; // { file, createdAt, lists: { sbevents: [...], session: [...], history: [...] } }
let busy = false;

function defaults() {
  return {
    version: 1,
    limits: { sbevents: 2000, session: cfg.SESSION_MAX_EVENTS, history: cfg.HISTORY_MAX, feed: 200 },
    keep: 7,
    lastArchive: null, // { at, file, reason }
    online: false, // Stream als online gemeldet
    offlineAt: null, // „Stream offline“ empfangen (Archiv 30 min später)
    lastActivity: Date.now(),
    disconnectedSince: null,
    loaded: null, // { file, lists } – wird beim Start wieder geladen
  };
}
const lim = (v, def) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 10000000) : def;
};
function normSettings(s) {
  const d = defaults();
  s = s && typeof s === 'object' ? s : {};
  const l = s.limits || {};
  return {
    ...d, ...s,
    limits: { sbevents: lim(l.sbevents, d.limits.sbevents), session: lim(l.session, d.limits.session), history: lim(l.history, d.limits.history), feed: lim(l.feed, d.limits.feed) },
    keep: Math.min(KEEP_MAX, Math.max(1, parseInt(s.keep, 10) || d.keep)),
  };
}
function save() {
  const { isFrozen } = require('./util');
  if (isFrozen()) return;
  const tmp = `${FILE}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
    fs.renameSync(tmp, FILE);
  } catch (e) { log(`Speichern von ${FILE} fehlgeschlagen: ${e.message}`); }
}
const limitOf = (name) => () => (settings ? settings.limits[name] : 0);

function init(d) {
  deps = d;
  settings = normSettings(readJson(FILE, null));
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { log(`Ordner ${DIR}: ${e.message}`); }
  deps.sbevents.setLimit(limitOf('sbevents'));
  deps.session.setLimit(limitOf('session'));
  deps.queue.setHistoryLimit(limitOf('history'));
  deps.feed.setLimit(limitOf('feed'));
  // geladenes Archiv wiederherstellen
  if (settings.loaded && settings.loaded.file) {
    try { load(settings.loaded.file, settings.loaded.lists, true); } catch (e) { settings.loaded = null; log(`Geladenes Archiv nicht mehr lesbar: ${e.message}`); }
  }
  save();
  setInterval(tick, 60 * 1000).unref();
}

function setSettings(input = {}) {
  settings = normSettings({ ...settings, ...input, limits: { ...settings.limits, ...(input.limits || {}) } });
  save();
  deps.sbevents.setLimit(limitOf('sbevents'));
  deps.session.setLimit(limitOf('session'));
  deps.queue.setHistoryLimit(limitOf('history'));
  deps.feed.setLimit(limitOf('feed'));
  prune();
  log(`Verlauf: Obergrenzen ${Object.entries(settings.limits).map(([k, v]) => `${LISTS[k].label} ${v || 'unbegrenzt'}`).join(', ')}; ${settings.keep} Archive behalten`);
  return publicSettings();
}
const publicSettings = () => ({ limits: settings.limits, keep: settings.keep });

// ------------------------------------------------------------ Auslöser
/** Streamer.bot-Ereignis: Stream online/offline (Twitch, YouTube, Kick …) */
function onStreamEvent(type) {
  const ev = String(type).split('.')[1] || '';
  if (/^(StreamOnline|BroadcastStarted|StreamStarted)$/.test(ev)) {
    settings.online = true;
    settings.offlineAt = null;
    log(`Verlauf: Stream online (${type}) – geplantes Archiv abgebrochen`);
  } else if (/^(StreamOffline|BroadcastEnded|StreamEnded)$/.test(ev)) {
    settings.online = false;
    settings.offlineAt = Date.now();
    log(`Verlauf: Stream offline (${type}) – Archiv in 30 Minuten`);
  }
  save();
}
/** Irgendein Ereignis/Alert kam an */
function activity() { settings.lastActivity = Date.now(); }
let lastActSave = 0;
function connection(connected) {
  if (connected) settings.disconnectedSince = null;
  else if (!settings.disconnectedSince) settings.disconnectedSince = Date.now();
}
const counts = () => ({
  sbevents: deps.sbevents.storeCount(), session: deps.session.count(), history: deps.queue.historyCount(), feed: deps.feed.count(),
});
const dirty = () => Object.values(counts()).some((n) => n > 0);

async function tick() {
  if (busy) return;
  const now = Date.now();
  connection(deps.chat.status.state === 'verbunden');
  let reason = null;
  if (settings.offlineAt && now - settings.offlineAt >= OFFLINE_DELAY) reason = 'Stream beendet';
  else if (settings.disconnectedSince && now - settings.disconnectedSince >= IDLE) reason = 'Streamer.bot seit 1 Stunde nicht verbunden';
  else if (!settings.online && now - (settings.lastActivity || now) >= IDLE) reason = 'Seit 1 Stunde keine Ereignisse';
  if (now - lastActSave > 10 * 60 * 1000) { lastActSave = now; save(); }
  if (!reason) return;
  if (!dirty()) {
    if (settings.offlineAt) { settings.offlineAt = null; save(); }
    return;
  }
  try { await archive(reason, true); } catch (e) { log(`Archiv fehlgeschlagen: ${e.message}`); }
}

// ------------------------------------------------------------ Archiv
const csvCell = (v) => {
  const s = v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const when = (t) => (t ? new Date(t).toLocaleString('de-DE') : '');
function csv(rows, cols) {
  // Semikolon + BOM: öffnet sich in deutschem Excel direkt richtig
  return `\ufeff${cols.map((c) => c[0]).join(';')}\r\n${rows.map((r) => cols.map((c) => csvCell(c[1](r))).join(';')).join('\r\n')}\r\n`;
}
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

/** Alle Listen archivieren und leeren. auto = automatisch (dann auch das geladene Archiv schließen) */
async function archive(reason = 'Jetzt archivieren', auto = false) {
  if (busy) throw new HttpError(409, 'Archivieren läuft schon');
  busy = true;
  try {
    deps.sbevents.flush();
    deps.session.flush();
    const sb = deps.sbevents.storeAll();
    const se = deps.session.all();
    const hi = deps.queue.historyList(0, 1e9);
    const fe = deps.feed.all();
    const c = { sbevents: sb.length, session: se.events.length, history: hi.length, feed: fe.entries.length };
    if (!Object.values(c).some((n) => n > 0)) throw new HttpError(400, 'Nichts zu archivieren – alle Listen sind leer');
    fs.mkdirSync(DIR, { recursive: true });
    let name = `verlauf-${stamp()}.zip`;
    for (let i = 2; fs.existsSync(path.join(DIR, name)); i++) name = `verlauf-${stamp()}-${i}.zip`;
    const tmp = path.join(DIR, `.${name}.tmp`);
    const out = fs.createWriteStream(tmp);
    const z = new ZipWriter(out);
    const manifest = { app: 'streamerbot-alert-server', kind: 'verlauf', version: cfg.VERSION, createdAt: Date.now(), reason, counts: c, sessionStartedAt: se.startedAt };
    await z.addBuffer('verlauf.json', JSON.stringify(manifest, null, 2));
    await z.addBuffer('ereignisspeicher.json', JSON.stringify(sb));
    await z.addBuffer('ereignisspeicher.csv', csv(sb, [['Zeit', (r) => when(r.at)], ['Ereignis', (r) => r.type], ['Daten', (r) => r.data]]));
    await z.addBuffer('stream-protokoll.json', JSON.stringify(se));
    await z.addBuffer('stream-protokoll.csv', csv(se.events, [['Zeit', (r) => when(r.at)], ['Art', (r) => r.kind], ['Typ', (r) => r.type],
      ['Nutzer', (r) => (r.data && (r.data.user || r.data.userName)) || ''], ['Daten', (r) => r.data]]));
    await z.addBuffer('alert-verlauf.json', JSON.stringify(hi));
    await z.addBuffer('alert-verlauf.csv', csv(hi, [['Zeit', (r) => when(r.at)], ['Alert', (r) => r.name || ''], ['Quelle', (r) => r.source], ['Text', (r) => r.text],
      ['Medium', (r) => r.media || ''], ['Status', (r) => r.status], ['Variablen', (r) => r.vars || '']]));
    await z.addBuffer('webansichten.json', JSON.stringify(fe));
    await z.addBuffer('webansichten.csv', csv(fe.entries, [['Zeit', (r) => when(r.at)], ['Art', (r) => r.type], ['Text', (r) => r.text]]));
    await z.finish();
    await new Promise((res, rej) => { out.on('error', rej); out.end(res); });
    fs.renameSync(tmp, path.join(DIR, name));
    // Listen leeren (Chat-Verlauf nur leeren)
    deps.sbevents.clear();
    deps.session.reset();
    deps.queue.clearHistory();
    deps.feed.clearAll();
    try { deps.chat.clearHistory(); } catch (_) { /* egal */ }
    settings.lastArchive = { at: Date.now(), file: name, reason, counts: c };
    settings.offlineAt = null;
    settings.lastActivity = Date.now();
    if (auto) unload();
    save();
    prune();
    log(`Verlauf archiviert (${reason}): ${name} – ${Object.entries(c).map(([k, n]) => `${LISTS[k].label} ${n}`).join(', ')}`);
    if (deps.onArchive) deps.onArchive(settings.lastArchive);
    return settings.lastArchive;
  } finally {
    busy = false;
  }
}

function safeName(name) {
  const n = String(name || '');
  if (!/^verlauf-[\w-]+\.zip$/.test(n)) throw new HttpError(400, 'Ungültiger Dateiname');
  const full = path.join(DIR, n);
  if (!fs.existsSync(full)) throw new HttpError(404, 'Archiv nicht gefunden');
  return full;
}
function readManifest(full) {
  const z = openZip(full);
  try {
    const e = z.entries.find((x) => x.name === 'verlauf.json');
    return e ? JSON.parse(z.read(e, 1048576).toString('utf8')) : null;
  } finally { z.close(); }
}
const cache = new Map();
function list() {
  let names = [];
  try { names = fs.readdirSync(DIR).filter((n) => /^verlauf-.*\.zip$/.test(n)); } catch { return []; }
  return names.map((n) => {
    const full = path.join(DIR, n);
    const st = fs.statSync(full);
    let m = cache.get(n);
    if (!m || m.mtime !== st.mtimeMs) {
      let man = null;
      try { man = readManifest(full); } catch { man = null; }
      m = { mtime: st.mtimeMs, man };
      cache.set(n, m);
    }
    return { file: n, size: st.size, at: m.man ? m.man.createdAt : st.mtimeMs, reason: m.man ? m.man.reason : '', counts: m.man ? m.man.counts : null };
  }).sort((a, b) => b.at - a.at);
}
function prune() {
  for (const a of list().slice(settings.keep)) {
    if (loaded && loaded.file === a.file) continue;
    try { fs.unlinkSync(path.join(DIR, a.file)); log(`Altes Archiv gelöscht: ${a.file}`); } catch { /* egal */ }
  }
}
function remove(name) {
  const full = safeName(name);
  fs.unlinkSync(full);
  if (loaded && loaded.file === name) unload();
}

// ------------------------------------------------------------ Laden (temporär, nur ansehen)
function load(name, lists, quiet = false) {
  const full = safeName(name);
  const want = (Array.isArray(lists) ? lists : VIEWABLE).filter((l) => VIEWABLE.includes(l));
  if (!want.length) throw new HttpError(400, 'Bitte mindestens eine Liste auswählen');
  const z = openZip(full);
  try {
    const get = (f) => {
      const e = z.entries.find((x) => x.name === f);
      return e ? JSON.parse(z.read(e, 512 * 1048576).toString('utf8')) : null;
    };
    const man = get('verlauf.json') || {};
    const out = {};
    if (want.includes('sbevents')) out.sbevents = get('ereignisspeicher.json') || [];
    if (want.includes('session')) { const s = get('stream-protokoll.json'); out.session = (s && s.events) || []; }
    if (want.includes('history')) out.history = get('alert-verlauf.json') || [];
    loaded = { file: name, createdAt: man.createdAt || null, reason: man.reason || '', lists: out };
  } finally { z.close(); }
  settings.loaded = { file: name, lists: Object.keys(loaded.lists) };
  if (!quiet) { save(); log(`Archiv geladen (nur ansehen): ${name} – ${Object.keys(loaded.lists).map((k) => LISTS[k].label).join(', ')}`); }
  return loadedInfo();
}
function unload() {
  loaded = null;
  settings.loaded = null;
  save();
}
const loadedInfo = () => (loaded ? { file: loaded.file, createdAt: loaded.createdAt, reason: loaded.reason, lists: Object.fromEntries(Object.entries(loaded.lists).map(([k, v]) => [k, v.length])) } : null);

/** Liste lesen: source "aktuell" oder "geladen"; neueste zuerst, offset/limit für „mehr laden“ */
function read(listName, source = 'aktuell', { offset = 0, limit = 500, type = '' } = {}) {
  if (!VIEWABLE.includes(listName)) throw new HttpError(400, 'Unbekannte Liste');
  offset = Math.max(0, parseInt(offset, 10) || 0);
  limit = Math.min(5000, Math.max(1, parseInt(limit, 10) || 500));
  let all;
  if (source === 'geladen') {
    if (!loaded || !loaded.lists[listName]) throw new HttpError(404, 'Diese Liste ist nicht geladen');
    all = loaded.lists[listName];
    if (listName !== 'history') all = all.slice().reverse(); // Archiv: älteste zuerst gespeichert
  } else if (listName === 'sbevents') all = deps.sbevents.storeAll().reverse();
  else if (listName === 'session') all = deps.session.all().events.reverse();
  else all = deps.queue.historyList(0, 1e9);
  if (type) all = all.filter((e) => e.type === type || e.name === type);
  return { list: listName, source, total: all.length, offset, items: all.slice(offset, offset + limit) };
}

function state() {
  return {
    settings: publicSettings(), lists: LISTS, viewable: VIEWABLE, counts: counts(), archives: list(), lastArchive: settings.lastArchive,
    loaded: loadedInfo(), dir: DIR, keepMax: KEEP_MAX,
    status: {
      online: settings.online, offlineAt: settings.offlineAt, archiveAt: settings.offlineAt ? settings.offlineAt + OFFLINE_DELAY : null,
      lastActivity: settings.lastActivity, disconnectedSince: settings.disconnectedSince, busy,
    },
  };
}
const serveFile = (res, name) => {
  const full = safeName(name);
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}"`, 'Content-Length': fs.statSync(full).size });
  fs.createReadStream(full).pipe(res);
};

module.exports = { init, setSettings, onStreamEvent, activity, archive, list, remove, load, unload, read, state, serveFile, LISTS, VIEWABLE, DIR };
