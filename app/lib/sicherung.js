'use strict';
/*
 * Sicherung: alle Einstellungen und Inhalte als ZIP herunterladen bzw. zurückspielen,
 * automatische Sicherungen nach Zeitplan in /data/sicherungen.
 *
 * Aufbau der ZIP-Datei:
 *   backup.json            Version, Datum, enthaltene Teile, Anzahlen
 *   config/…               Einstellungen (und Ereignisspeicher, Widget-Daten)
 *   media/…                Videos, Sounds, HTML
 *   widgets/…              eigene Widgets
 *
 * Nach dem Zurückspielen startet der Server neu (siehe supervisor.js), damit alles frisch eingelesen wird.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson } = require('./util');
const { ZipWriter, openZip } = require('./zip');

const DIR = path.join(cfg.DATA_DIR, 'sicherungen');
const SETTINGS_FILE = path.join(cfg.CONFIG_DIR, 'sicherung.json');
const APP_ID = 'streamerbot-alert-server';
const FORMAT = 1;

const PARTS = ['settings', 'media', 'widgets', 'events'];
const PART_LABEL = { settings: 'Einstellungen', media: 'Medien', widgets: 'Eigene Widgets', events: 'Ereignisspeicher' };
// Einstellungen (config/): Alerts, Overlays, Widget-Konfiguration, Chat/Streamer.bot, Aussehen, Webansichten, Freigaben, Bibliothek, Einrichtung …
const SETTINGS_FILES = ['alerts.json', 'overlays.json', 'widgets.json', 'chat.json', 'custom.css', 'views.json', 'senders.json',
  'sblibrary.json', 'server.json', 'notices.json', 'mcp.json', 'sicherung.json', 'unknown.json', 'verlauf.json', 'update.json', 'canvas.json', 'ziele.json'];
const EVENT_FILES = ['sbevents.jsonl', 'sbevents.json', 'feed.json']; // sbevents.json: Sicherungen bis 0.6.3
const KINDS = { auto: 'Automatisch', manuell: 'Manuell', 'vor-wiederherstellung': 'Vor dem Zurückspielen' };
const KEEP_SAFETY = 5;

const DEFAULT_AUTO = { enabled: true, interval: 'taeglich', weekday: 1, time: '04:00', keep: 7, media: false };
let settings = { version: 1, auto: { ...DEFAULT_AUTO }, lastAuto: 0, lastRestore: null };
let deps = { flush: () => {}, restart: () => {}, migrateAlerts: (d) => d };
let busy = '';
const uploads = new Map(); // id -> { file, at }
const manifestCache = new Map(); // Dateiname -> { mtime, manifest }

// ------------------------------------------------------------ Einstellungen
function normAuto(a = {}) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(a.time || '')) ? a.time : DEFAULT_AUTO.time;
  const wd = parseInt(a.weekday, 10);
  const keep = parseInt(a.keep, 10);
  return {
    enabled: a.enabled !== undefined ? !!a.enabled : DEFAULT_AUTO.enabled,
    interval: a.interval === 'woechentlich' ? 'woechentlich' : 'taeglich',
    weekday: wd >= 0 && wd <= 6 ? wd : DEFAULT_AUTO.weekday,
    time,
    keep: Number.isFinite(keep) ? Math.min(Math.max(keep, 1), 100) : DEFAULT_AUTO.keep,
    media: !!a.media,
  };
}
function loadSettings() {
  const s = readJson(SETTINGS_FILE, {}) || {};
  settings = { version: 1, auto: normAuto(s.auto), lastAuto: Number(s.lastAuto) || 0, lastRestore: s.lastRestore || null };
}
// direkt geschrieben (nicht über writeJsonAtomic), damit es auch nach dem Zurückspielen noch klappt
function saveSettings() {
  const tmp = `${SETTINGS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2));
  fs.renameSync(tmp, SETTINGS_FILE);
}
function setAuto(a) {
  settings.auto = normAuto({ ...settings.auto, ...a });
  saveSettings();
  prune();
  log(`Automatische Sicherung: ${settings.auto.enabled ? `${settings.auto.interval === 'taeglich' ? 'täglich' : 'wöchentlich'} um ${settings.auto.time}, ${settings.auto.keep} behalten${settings.auto.media ? ', mit Medien' : ''}` : 'aus'}`);
  return settings.auto;
}

// ------------------------------------------------------------ Dateien sammeln
function walk(base, prefix, out) {
  let list;
  try { list = fs.readdirSync(base, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    if (e.name.startsWith('.') || e.name.endsWith('.tmp') || e.name.endsWith('.restore-tmp')) continue;
    const abs = path.join(base, e.name);
    if (e.isDirectory()) walk(abs, `${prefix}${e.name}/`, out);
    else if (e.isFile()) out.push({ name: `${prefix}${e.name}`, abs });
  }
  return out;
}
function partFiles(part) {
  const out = [];
  if (part === 'settings') {
    for (const f of SETTINGS_FILES) {
      const abs = path.join(cfg.CONFIG_DIR, f);
      if (fs.existsSync(abs)) out.push({ name: `config/${f}`, abs });
    }
    walk(path.join(cfg.CONFIG_DIR, 'assets'), 'config/assets/', out);
  }
  if (part === 'media') walk(cfg.MEDIA_DIR, 'media/', out);
  if (part === 'widgets') {
    walk(cfg.WIDGETS_DIR, 'widgets/', out);
    walk(path.join(cfg.CONFIG_DIR, 'widget-data'), 'config/widget-data/', out);
  }
  if (part === 'events') {
    for (const f of EVENT_FILES) {
      const abs = path.join(cfg.CONFIG_DIR, f);
      if (fs.existsSync(abs)) out.push({ name: `config/${f}`, abs });
    }
  }
  return out;
}
const sizeOf = (files) => files.reduce((n, f) => { try { return n + fs.statSync(f.abs).size; } catch { return n; } }, 0);

/** Anzahlen für die Übersicht (aus den Dateien auf der Platte) */
function countsFrom(read) {
  const c = {};
  const j = (f) => { try { return JSON.parse(read(f)); } catch { return null; } };
  const a = j('config/alerts.json');
  if (a) c.alerts = (a.alerts || []).length;
  const o = j('config/overlays.json');
  if (o) c.overlays = Object.keys(o.overlays || {}).length;
  const v = j('config/views.json');
  if (v) c.views = (v.views || []).length;
  const e = j('config/sbevents.json');
  if (e) c.events = (e.events || []).length;
  try { const t = read('config/sbevents.jsonl'); c.events = (c.events || 0) + String(t).split('\n').filter((l) => l.trim()).length; } catch { /* keine Datei */ }
  return c;
}
function currentCounts() {
  const c = countsFrom((name) => fs.readFileSync(path.join(cfg.CONFIG_DIR, name.slice('config/'.length)), 'utf8'));
  const media = partFiles('media');
  c.media = media.length;
  c.mediaBytes = sizeOf(media);
  c.widgets = widgetIds(partFiles('widgets').map((f) => f.name)).length;
  return c;
}
const widgetIds = (names) => [...new Set(names.filter((n) => n.startsWith('widgets/') && n.split('/').length > 2).map((n) => n.split('/')[1]))];

// ------------------------------------------------------------ Zugangsdaten
const STRIP = {
  'chat.json': (d) => { d.password = ''; },
  'mcp.json': (d) => { d.token = ''; d.tokenCreatedAt = 0; },
  'senders.json': (d) => { d.approved = (d.approved || []).filter((a) => a.kind !== 'key'); },
  'views.json': (d) => { d.views = (d.views || []).map((v) => ({ ...v, pwHash: '' })); d.devices = []; },
};
/** Aktuelle Zugangsdaten übernehmen, wenn die Sicherung ohne Zugangsdaten erstellt wurde */
const INJECT = {
  'chat.json': (d, cur) => { if (!d.password && cur.password) d.password = cur.password; },
  'mcp.json': (d, cur) => { if (!d.token && cur.token) { d.token = cur.token; d.tokenCreatedAt = cur.tokenCreatedAt || Date.now(); } },
  'senders.json': (d, cur) => {
    d.approved = Array.isArray(d.approved) ? d.approved : [];
    for (const k of (cur.approved || []).filter((a) => a.kind === 'key')) if (!d.approved.some((a) => a.id === k.id)) d.approved.push(k);
  },
  'views.json': (d, cur) => {
    for (const v of d.views || []) {
      const old = (cur.views || []).find((x) => x.slug === v.slug);
      if (!v.pwHash && old && old.pwHash) v.pwHash = old.pwHash;
    }
    if (!(d.devices || []).length && (cur.devices || []).length) d.devices = cur.devices;
  },
};

// ------------------------------------------------------------ Erstellen
function stamp(withSeconds) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${withSeconds ? p(d.getSeconds()) : ''}`;
}
function cleanParts(parts) {
  const list = (Array.isArray(parts) ? parts : String(parts || '').split(',')).map((p) => String(p).trim()).filter((p) => PARTS.includes(p));
  return PARTS.filter((p) => list.includes(p));
}

/**
 * Schreibt eine Sicherung in einen Stream.
 * opts: { parts: [...], credentials: true|false, kind }
 */
async function writeArchive(out, { parts, credentials = true, kind = 'download' }) {
  parts = cleanParts(parts);
  if (!parts.length) throw new HttpError(400, 'Nichts ausgewählt');
  deps.flush();
  const files = parts.flatMap((p) => partFiles(p).map((f) => ({ ...f, part: p })));
  const counts = {};
  if (parts.includes('settings') || parts.includes('events')) Object.assign(counts, countsFrom((n) => fs.readFileSync(path.join(cfg.CONFIG_DIR, n.slice(7)), 'utf8')));
  if (!parts.includes('settings')) { delete counts.alerts; delete counts.overlays; delete counts.views; }
  if (!parts.includes('events')) delete counts.events;
  if (parts.includes('media')) {
    const m = files.filter((f) => f.part === 'media');
    counts.media = m.length;
    counts.mediaBytes = sizeOf(m);
  }
  if (parts.includes('widgets')) counts.widgets = widgetIds(files.map((f) => f.name)).length;
  const manifest = {
    app: APP_ID, format: FORMAT, version: cfg.VERSION, createdAt: Date.now(), kind,
    parts, credentials: !!credentials, counts, files: files.length,
  };
  const z = new ZipWriter(out);
  await z.addBuffer('backup.json', JSON.stringify(manifest, null, 2));
  const skipped = [];
  for (const f of files) {
    const base = path.basename(f.name);
    try {
      if (!credentials && f.name === `config/${base}` && STRIP[base]) {
        const d = JSON.parse(fs.readFileSync(f.abs, 'utf8'));
        STRIP[base](d);
        await z.addBuffer(f.name, JSON.stringify(d, null, 2));
      } else {
        await z.addFile(f.name, f.abs);
      }
    } catch (e) {
      if (z.err) throw z.err;
      if (e.code === 'ENOENT') continue; // inzwischen gelöscht
      skipped.push(f.name);
      log(`Sicherung: ${f.name} übersprungen – ${e.message}`);
    }
  }
  await z.finish();
  manifest.skipped = skipped;
  return manifest;
}

/** Sicherung als Datei in /data/sicherungen ablegen */
async function saveToDir(kind, opts) {
  fs.mkdirSync(DIR, { recursive: true });
  let name = `alert-server-${kind}-${stamp(kind !== 'auto')}.zip`;
  if (fs.existsSync(path.join(DIR, name))) name = name.replace(/\.zip$/, `-${crypto.randomBytes(2).toString('hex')}.zip`);
  const tmp = path.join(DIR, `.${name}.tmp`);
  const out = fs.createWriteStream(tmp);
  try {
    const manifest = await writeArchive(out, { ...opts, kind });
    await new Promise((resolve, reject) => { out.on('error', reject); out.end(resolve); });
    fs.renameSync(tmp, path.join(DIR, name));
    log(`Sicherung gespeichert: ${name} (${(fs.statSync(path.join(DIR, name)).size / 1048576).toFixed(1)} MB)`);
    return { file: name, manifest };
  } catch (e) {
    out.destroy();
    try { fs.unlinkSync(tmp); } catch { /* egal */ }
    throw e;
  }
}

async function exclusive(what, fn) {
  if (busy) throw new HttpError(409, `Bitte warten – ${busy} läuft gerade`);
  busy = what;
  try { return await fn(); } finally { busy = ''; }
}

const download = (res, opts) => exclusive('eine Sicherung', async () => {
  const name = `alert-server-backup-${stamp(false)}.zip`;
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${name}"`,
    'Cache-Control': 'no-store',
  });
  try {
    const m = await writeArchive(res, opts);
    res.end();
    log(`Sicherung heruntergeladen: ${m.parts.map((p) => PART_LABEL[p]).join(', ')}${m.credentials ? '' : ' (ohne Zugangsdaten)'} – ${m.files} Dateien`);
  } catch (e) {
    log(`Sicherung abgebrochen: ${e.message}`);
    res.destroy();
  }
});

const saveNow = (opts) => exclusive('eine Sicherung', async () => {
  const r = await saveToDir('manuell', opts);
  return r;
});

// ------------------------------------------------------------ Liste
function safeName(name) {
  const n = String(name || '');
  if (!/^[\w.-]+\.zip$/.test(n) || n.startsWith('.')) throw new HttpError(400, 'Ungültiger Dateiname');
  const full = path.join(DIR, n);
  if (!fs.existsSync(full)) throw new HttpError(404, 'Sicherung nicht gefunden');
  return full;
}
function readManifest(file) {
  const z = openZip(file);
  try {
    const e = z.entries.find((x) => x.name === 'backup.json');
    if (!e) throw new HttpError(400, 'Das ist keine Sicherung des Alert-Servers (backup.json fehlt)');
    let m;
    try { m = JSON.parse(z.read(e, 1048576).toString('utf8')); } catch (err) { throw err instanceof HttpError ? err : new HttpError(400, 'backup.json ist beschädigt'); }
    if (!m || m.app !== APP_ID) throw new HttpError(400, 'Das ist keine Sicherung des Alert-Servers');
    m.parts = cleanParts(m.parts);
    return m;
  } finally {
    z.close();
  }
}
function list() {
  let names = [];
  try { names = fs.readdirSync(DIR).filter((n) => n.endsWith('.zip') && !n.startsWith('.')); } catch { return []; }
  const out = [];
  for (const name of names) {
    const full = path.join(DIR, name);
    let st;
    try { st = fs.statSync(full); } catch { continue; }
    let manifest = null;
    const c = manifestCache.get(name);
    if (c && c.mtime === st.mtimeMs) manifest = c.manifest;
    else {
      try { manifest = readManifest(full); } catch { manifest = null; }
      manifestCache.set(name, { mtime: st.mtimeMs, manifest });
    }
    const kind = (name.match(/^alert-server-(auto|manuell|vor-wiederherstellung)-/) || [])[1] || 'manuell';
    out.push({ file: name, size: st.size, at: manifest ? manifest.createdAt : st.mtimeMs, kind, kindLabel: KINDS[kind], manifest, valid: !!manifest });
  }
  return out.sort((a, b) => b.at - a.at);
}
function prune() {
  const all = list();
  const keepFile = settings.lastRestore && settings.lastRestore.file;
  const del = [
    ...all.filter((b) => b.kind === 'auto').slice(settings.auto.keep),
    ...all.filter((b) => b.kind === 'vor-wiederherstellung' && b.file !== keepFile).slice(KEEP_SAFETY - (keepFile ? 1 : 0)),
  ];
  for (const b of del) {
    try { fs.unlinkSync(path.join(DIR, b.file)); log(`Alte Sicherung gelöscht: ${b.file}`); } catch { /* egal */ }
  }
}
function remove(name) {
  const full = safeName(name);
  fs.unlinkSync(full);
  if (settings.lastRestore && settings.lastRestore.file === name) { settings.lastRestore = null; saveSettings(); }
  log(`Sicherung gelöscht: ${name}`);
}
function serveFile(res, name) {
  const full = safeName(name);
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${path.basename(full)}"`,
    'Content-Length': fs.statSync(full).size,
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(full).pipe(res);
}

// ------------------------------------------------------------ Hochladen + Prüfen
function cmpVersion(a, b) {
  const pa = String(a || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
function cleanUploads() {
  for (const [id, u] of uploads) {
    if (Date.now() - u.at > 2 * 3600 * 1000) {
      try { fs.unlinkSync(u.file); } catch { /* egal */ }
      uploads.delete(id);
    }
  }
}
/** Inhalt einer Sicherung prüfen und beschreiben */
function describe(file) {
  const m = readManifest(file);
  if (cmpVersion(m.version, cfg.VERSION) > 0) {
    throw new HttpError(400, `Diese Sicherung stammt von Version ${m.version} – dieser Server hat ${cfg.VERSION}. Bitte zuerst den Server aktualisieren.`);
  }
  if ((m.format || 1) > FORMAT) throw new HttpError(400, 'Diese Sicherung hat ein neueres Format – bitte zuerst den Server aktualisieren.');
  return { manifest: m, current: currentCounts(), labels: PART_LABEL, size: fs.statSync(file).size };
}

function receiveUpload(req) {
  cleanUploads();
  fs.mkdirSync(DIR, { recursive: true });
  const id = crypto.randomBytes(8).toString('hex');
  const file = path.join(DIR, `.upload-${id}.zip`);
  const max = cfg.BACKUP_UPLOAD_MAX_MB * 1048576;
  return new Promise((resolve, reject) => {
    let size = 0;
    let failed = false;
    const out = fs.createWriteStream(file);
    const fail = (err) => {
      if (failed) return;
      failed = true;
      req.unpipe(out);
      out.destroy();
      fs.unlink(file, () => {});
      req.resume();
      reject(err);
    };
    req.on('data', (c) => {
      size += c.length;
      if (size > max) fail(new HttpError(413, `Datei zu groß (max. ${cfg.BACKUP_UPLOAD_MAX_MB} MB, einstellbar mit BACKUP_UPLOAD_MAX_MB)`));
    });
    req.on('aborted', () => fail(new HttpError(400, 'Hochladen abgebrochen')));
    req.on('error', fail);
    out.on('error', (e) => fail(new HttpError(507, `Speichern fehlgeschlagen: ${e.message}`)));
    out.on('finish', () => {
      if (failed) return;
      if (!size) return fail(new HttpError(400, 'Leere Datei'));
      try {
        const info = describe(file);
        uploads.set(id, { file, at: Date.now() });
        resolve({ upload: id, ...info });
      } catch (e) {
        fs.unlink(file, () => {});
        reject(e);
      }
    });
    req.pipe(out);
  });
}
function inspect(name) {
  return { file: name, ...describe(safeName(name)) };
}

// ------------------------------------------------------------ Zurückspielen
const SEG_OK = (s) => s && s !== '.' && s !== '..' && !/[\\:\0]/.test(s);
/** ZIP-Eintrag -> { part, target } (oder null, wenn er nicht dazugehört) */
function mapEntry(name) {
  const segs = name.split('/');
  if (!segs.every(SEG_OK)) return null;
  const within = (base, rest) => {
    const t = path.resolve(base, ...rest);
    return t.startsWith(path.resolve(base) + path.sep) ? t : null;
  };
  if (segs[0] === 'config') {
    if (segs.length === 2 && SETTINGS_FILES.includes(segs[1])) return { part: 'settings', target: path.join(cfg.CONFIG_DIR, segs[1]), json: segs[1] };
    if (segs.length === 2 && EVENT_FILES.includes(segs[1])) return { part: 'events', target: path.join(cfg.CONFIG_DIR, segs[1]), json: segs[1] };
    if (segs[1] === 'assets' && segs.length > 2) return { part: 'settings', target: within(path.join(cfg.CONFIG_DIR, 'assets'), segs.slice(2)) };
    if (segs[1] === 'widget-data' && segs.length > 2) return { part: 'widgets', target: within(path.join(cfg.CONFIG_DIR, 'widget-data'), segs.slice(2)) };
    return null;
  }
  if (segs[0] === 'media' && segs.length > 1) return { part: 'media', target: within(cfg.MEDIA_DIR, segs.slice(1)) };
  if (segs[0] === 'widgets' && segs.length > 2) return { part: 'widgets', target: within(cfg.WIDGETS_DIR, segs.slice(1)) };
  return null;
}
function clearPart(part) {
  const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
  const clearDir = (dir) => { try { for (const n of fs.readdirSync(dir)) if (!n.startsWith('.')) rm(path.join(dir, n)); } catch { /* gibt es nicht */ } };
  if (part === 'settings') {
    for (const f of SETTINGS_FILES) rm(path.join(cfg.CONFIG_DIR, f));
    rm(path.join(cfg.CONFIG_DIR, 'assets'));
  }
  if (part === 'media') clearDir(cfg.MEDIA_DIR);
  if (part === 'widgets') { clearDir(cfg.WIDGETS_DIR); rm(path.join(cfg.CONFIG_DIR, 'widget-data')); }
  if (part === 'events') for (const f of EVENT_FILES) rm(path.join(cfg.CONFIG_DIR, f));
}

// Ergänzen: Listen werden zusammengeführt (Gleichnamiges aus der Sicherung gewinnt), einzelne Werte aus der Sicherung
const byKey = (cur, add, key) => {
  const out = Array.isArray(cur) ? [...cur] : [];
  for (const x of Array.isArray(add) ? add : []) {
    const i = out.findIndex((y) => y && x && y[key] === x[key]);
    if (i >= 0) out[i] = x; else out.push(x);
  }
  return out;
};
const union = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
const MERGE = {
  'alerts.json': (cur, b) => {
    deps.migrateAlerts(cur);
    deps.migrateAlerts(b);
    return { ...cur, version: cur.version, alerts: byKey(cur.alerts, b.alerts, 'name') };
  },
  'overlays.json': (cur, b) => ({ ...cur, overlays: { ...(cur.overlays || {}), ...(b.overlays || {}) } }),
  'widgets.json': (cur, b) => ({ ...cur, widgets: { ...(cur.widgets || {}), ...(b.widgets || {}) } }),
  'views.json': (cur, b) => ({ ...cur, ...b, views: byKey(cur.views, b.views, 'slug'), devices: byKey(cur.devices, b.devices, 'id') }),
  'senders.json': (cur, b) => ({ ...cur, ...b, approved: byKey(cur.approved, b.approved, 'id'), ignored: union(cur.ignored, b.ignored), unknown: cur.unknown || [] }),
  'sblibrary.json': (cur, b) => ({
    ...cur, ...b, baseline: !!(cur.baseline || b.baseline), known: union(cur.known, b.known),
    docVars: { ...(cur.docVars || {}), ...(b.docVars || {}) }, types: { ...(cur.types || {}), ...(b.types || {}) },
  }),
  'chat.json': (cur, b) => ({ ...cur, ...b, selected: union(cur.selected, b.selected), sources: b.sources === null || cur.sources === null ? null : union(cur.sources, b.sources) }),
  'notices.json': (cur) => cur,
  'unknown.json': (cur, b) => ({ ...cur, confirmed: { ...(cur.confirmed || {}), ...(b.confirmed || {}) } }),
  'verlauf.json': (cur, b) => ({ ...cur, limits: b.limits || cur.limits, keep: b.keep || cur.keep }),
  'sbevents.json': (cur, b) => {
    const seen = new Set();
    const events = [...(cur.events || []), ...(b.events || [])]
      .filter((e) => { const k = JSON.stringify([e.at, e.type, e.data]); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((x, y) => (x.at || 0) - (y.at || 0));
    return { ...cur, events: events.slice(-2000) };
  },
  'feed.json': (cur) => cur,
};
function writeRaw(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.restore-tmp`;
  fs.writeFileSync(tmp, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}
const readCur = (f) => readJson(path.join(cfg.CONFIG_DIR, f), null);

async function apply(file, parts, mode, manifest) {
  const z = openZip(file);
  try {
    const creds = {};
    for (const f of Object.keys(INJECT)) creds[f] = readCur(f) || {};
    const entries = z.entries.filter((e) => !e.dir && e.name !== 'backup.json').map((e) => ({ e, m: mapEntry(e.name) })).filter((x) => x.m && x.m.target);
    for (const part of parts) {
      const mine = entries.filter((x) => x.m.part === part);
      if (mode === 'ersetzen') clearPart(part);
      for (const { e, m } of mine) {
        fs.mkdirSync(path.dirname(m.target), { recursive: true });
        if (m.json && m.json.endsWith('.json') && (mode === 'ergaenzen' || (!manifest.credentials && INJECT[m.json]))) {
          let d;
          try { d = JSON.parse(z.read(e).toString('utf8')); } catch (err) { throw err instanceof HttpError ? err : new HttpError(400, `${e.name} ist beschädigt`); }
          if (mode === 'ergaenzen' && MERGE[m.json]) {
            const cur = readCur(m.json);
            if (cur) d = MERGE[m.json](cur, d);
          }
          if (!manifest.credentials && INJECT[m.json]) INJECT[m.json](d, creds[m.json]);
          writeRaw(m.target, d);
        } else {
          await z.extract(e, m.target);
        }
      }
    }
  } finally {
    z.close();
  }
}

/**
 * Sicherung zurückspielen. src: { upload } oder { file }; parts: Teile; mode: 'ersetzen' | 'ergaenzen'.
 * Vorher wird der komplette aktuelle Stand gesichert. Danach muss der Server neu starten (deps.restart).
 */
const restore = (src, parts, mode) => exclusive('das Zurückspielen', async () => {
  let file;
  let uploadId = null;
  if (src.upload) {
    const u = uploads.get(String(src.upload));
    if (!u || !fs.existsSync(u.file)) throw new HttpError(404, 'Hochgeladene Datei nicht mehr vorhanden – bitte erneut hochladen');
    file = u.file;
    uploadId = String(src.upload);
  } else {
    file = safeName(src.file);
  }
  const { manifest } = describe(file);
  mode = mode === 'ergaenzen' ? 'ergaenzen' : 'ersetzen';
  parts = cleanParts(parts).filter((p) => manifest.parts.includes(p));
  if (!parts.length) throw new HttpError(400, 'Keine Teile ausgewählt, die in der Sicherung enthalten sind');

  deps.flush();
  const safety = await saveToDir('vor-wiederherstellung', { parts: PARTS, credentials: true });
  stopTimer();
  require('./util').freezeWrites();
  const label = `${new Date(manifest.createdAt).toLocaleString('de-DE')} – ${parts.map((p) => PART_LABEL[p]).join(', ')} (${mode === 'ergaenzen' ? 'ergänzt' : 'ersetzt'})`;
  try {
    await apply(file, parts, mode, manifest);
  } catch (e) {
    log(`Zurückspielen fehlgeschlagen: ${e.message} – vorheriger Stand wird wiederhergestellt`);
    try {
      await apply(path.join(DIR, safety.file), PARTS, 'ersetzen', safety.manifest);
    } catch (e2) {
      log(`Auch das Wiederherstellen ist fehlgeschlagen: ${e2.message} – Sicherung liegt unter ${path.join(DIR, safety.file)}`);
    }
    deps.restart();
    throw new HttpError(500, `Zurückspielen fehlgeschlagen: ${e.message}. Der vorherige Stand wurde wiederhergestellt, der Server startet neu.`, { restart: true });
  }
  // eingespielte sicherung.json übernehmen (Zeitplan), Rückgängig-Info dazu
  loadSettings();
  settings.lastRestore = { at: Date.now(), file: safety.file, summary: label };
  saveSettings();
  if (uploadId) {
    try { fs.unlinkSync(file); } catch { /* egal */ }
    uploads.delete(uploadId);
  }
  prune();
  log(`Sicherung zurückgespielt: ${label} – Server startet neu`);
  return { restart: true, summary: label, safety: safety.file };
});

function undo() {
  const r = settings.lastRestore;
  if (!r || !r.file) throw new HttpError(404, 'Es gibt nichts rückgängig zu machen');
  const full = safeName(r.file);
  const m = readManifest(full);
  return restore({ file: r.file }, m.parts, 'ersetzen').then((res) => {
    // das Rückgängigmachen selbst lässt sich wieder rückgängig machen (neue Sicherung davor)
    log(`Zurückspielen rückgängig gemacht (Stand von ${new Date(m.createdAt).toLocaleString('de-DE')})`);
    return res;
  });
}

// ------------------------------------------------------------ Zeitplan
let timer = null;
function slotBefore(now, a) {
  const [h, m] = a.time.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  if (a.interval === 'woechentlich') while (d.getDay() !== a.weekday) d.setDate(d.getDate() - 1);
  return d.getTime();
}
function nextSlot(now, a) {
  const [h, m] = a.time.split(':').map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  if (a.interval === 'woechentlich') while (d.getDay() !== a.weekday) d.setDate(d.getDate() + 1);
  return d.getTime();
}
async function tick() {
  const a = settings.auto;
  if (!a.enabled || busy) return;
  if (settings.lastAuto >= slotBefore(Date.now(), a)) return;
  try {
    await exclusive('die automatische Sicherung', () => saveToDir('auto', { parts: a.media ? ['settings', 'media', 'widgets'] : ['settings', 'widgets'], credentials: true }));
    settings.lastAuto = Date.now();
    saveSettings();
    prune();
  } catch (e) {
    log(`Automatische Sicherung fehlgeschlagen: ${e.message}`);
    settings.lastAuto = Date.now(); // nicht jede Minute neu versuchen – nächster Termin
    try { saveSettings(); } catch { /* egal */ }
  }
}
function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function init(d) {
  deps = { ...deps, ...d };
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { log(`Ordner ${DIR}: ${e.message}`); }
  loadSettings();
  if (!fs.existsSync(SETTINGS_FILE)) {
    try { saveSettings(); } catch { /* egal */ }
  }
  // übrig gebliebene Uploads / halbe Dateien entfernen
  try {
    for (const n of fs.readdirSync(DIR)) if (n.startsWith('.upload-') || (n.startsWith('.') && n.endsWith('.tmp'))) fs.rmSync(path.join(DIR, n), { force: true });
  } catch { /* egal */ }
  // erster Blick nach 2 Minuten, danach jede Minute
  setTimeout(() => {
    tick();
    timer = setInterval(tick, 60 * 1000);
    timer.unref();
  }, 2 * 60 * 1000).unref();
}

function state() {
  const sizes = {};
  for (const p of PARTS) {
    const f = partFiles(p);
    sizes[p] = { bytes: sizeOf(f), files: f.length };
  }
  return {
    parts: PARTS, labels: PART_LABEL, sizes, counts: currentCounts(),
    auto: settings.auto, lastAuto: settings.lastAuto || null, nextAuto: settings.auto.enabled ? nextSlot(Date.now(), settings.auto) : null,
    lastRestore: settings.lastRestore, list: list(), dir: DIR, busy, maxUploadMb: cfg.BACKUP_UPLOAD_MAX_MB,
  };
}

module.exports = { init, state, setAuto, download, saveNow, receiveUpload, inspect, restore, undo, remove, serveFile, list, PARTS, _tick: tick };
