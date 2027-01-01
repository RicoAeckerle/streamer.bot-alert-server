'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, safeFileName, safeFolderName } = require('./util');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.cs': 'text/plain; charset=utf-8',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4', // Chromium spielt H.264-MOVs nur als video/mp4
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};
const VIDEO_EXT = new Set(['.webm', '.mp4', '.m4v', '.mov', '.ogv']);
const AUDIO_EXT = new Set(['.mp3', '.ogg', '.oga', '.wav', '.m4a']);
const IMAGE_EXT = new Set(['.png', '.gif', '.jpg', '.jpeg', '.webp', '.svg']);
const HTML_EXT = new Set(['.html', '.htm']); // HTML-Alerts (eigene Animationen mit Video, Canvas …)
const CSS_EXT = new Set(['.css']); // CSS für Widgets (Medien-Feld mit accept "css") – in Alerts nicht abspielbar
const HTML_BIG = 3 * 1024 * 1024;

function kindOf(name) {
  const ext = path.extname(name).toLowerCase();
  if (VIDEO_EXT.has(ext)) return 'video';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (HTML_EXT.has(ext)) return 'html';
  if (CSS_EXT.has(ext)) return 'css';
  return null;
}

/** Sicherer Pfad im Medienordner (Unterordner erlaubt, aber kein Ausbruch) */
function resolveMedia(rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(cfg.MEDIA_DIR, clean);
  if (!clean || !full.startsWith(cfg.MEDIA_DIR + path.sep)) throw new HttpError(400, 'Ungültiger Dateipfad');
  return { full, clean };
}

// ------------------------------------------------------------ Ordner
/*
 * Medienname = Pfad im Medienordner mit "/", z.B. "Raids/Gross/raid.webm". Ordner enden in Verweisen mit "/"
 * ("Raids/" = eine zufällige Datei daraus, inkl. Unterordner).
 */
const DEPTH_MAX = 12;
const SKIP_DIR = new Set(['@eadir', '#recycle', '$recycle.bin', 'system volume information']);
const JUNK = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);
const isFolder = (name) => String(name || '').endsWith('/');
const baseName = (name) => String(name || '').split('/').pop();
const isFile = (full) => { try { return fs.statSync(full).isFile(); } catch { return false; } };
const isDir = (full) => { try { return fs.statSync(full).isDirectory(); } catch { return false; } };

let treeCache = null; // { at, files, dirs } – kurz zwischengespeichert, Änderungen über die Freigabe sind nach 2 s da
const touched = () => { treeCache = null; };
/** Alle Dateien (jede Art) und Ordner als Pfade relativ zum Medienordner; Verknüpfungen werden nicht verfolgt */
function tree() {
  if (treeCache && Date.now() - treeCache.at < 2000) return treeCache;
  const files = [];
  const dirs = [];
  const walk = (rel, depth) => {
    let entries;
    try { entries = fs.readdirSync(path.join(cfg.MEDIA_DIR, rel), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isFile()) files.push(r);
      else if (e.isDirectory() && depth < DEPTH_MAX && !SKIP_DIR.has(e.name.toLowerCase())) { dirs.push(r); walk(r, depth + 1); }
    }
  };
  walk('', 0);
  treeCache = { at: Date.now(), files, dirs };
  return treeCache;
}

/**
 * Datei zu einem Namen: genau dieser Pfad, sonst derselbe Pfad bereinigt (Leerzeichen, Umlaute), sonst der Dateiname in
 * irgendeinem Ordner – nur wenn es ihn genau einmal gibt. So laufen feste Namen in HTML-Dateien und Streamer.bot-Aktionen
 * nach dem Verschieben weiter. null = nicht gefunden.
 */
function locate(rel) {
  let r;
  try { r = resolveMedia(rel); } catch { return null; }
  if (isFile(r.full)) return r.clean;
  const segs = r.clean.split('/').filter(Boolean);
  if (!segs.length) return null;
  const base = segs[segs.length - 1];
  const clean = [...segs.slice(0, -1).map(safeFolderName), safeFileName(base)].join('/');
  const { files } = tree();
  if (files.includes(clean)) return clean;
  for (const want of new Set([base, safeFileName(base)])) {
    const hits = files.filter((f) => baseName(f) === want);
    if (hits.length === 1) return hits[0];
  }
  return null;
}
/** Dateien eines Ordner-Verweises ("Raids/"), inkl. Unterordner */
const inFolder = (folder) => tree().files.filter((f) => f.startsWith(folder) && kindOf(f));
/** Neuer Name nach dem Verschieben von "from" (Datei oder Ordner mit "/" am Ende) nach "to"; null = nicht betroffen */
function movedName(name, from, to) {
  if (isFolder(from)) return String(name).startsWith(from) ? to + String(name).slice(from.length) : null;
  return name === from ? to : null;
}

/** Prüft, ob eine Datei existiert und abspielbar ist. Gibt { kind, src } zurück oder null. */
function playable(rel) {
  let r;
  try {
    const found = locate(rel);
    if (!found) return null;
    r = resolveMedia(found);
  } catch {
    return null;
  }
  const kind = kindOf(r.full);
  if (!kind || kind === 'css') return null; // CSS ist kein Alert-Medium
  let st;
  try {
    st = fs.statSync(r.full);
  } catch {
    return null;
  }
  if (!st.isFile()) return null;
  const src = '/media/' + r.clean.split('/').map(encodeURIComponent).join('/') + `?v=${Math.round(st.mtimeMs)}`;
  return { kind, src, file: r.clean };
}

// ------------------------------------------------------------ Codec-Prüfung
const warnCache = new Map();

/** Liest die Codec-Kennungen (stsd-Box) aus MP4/MOV, um HEVC/ProRes zu erkennen */
function codecWarning(full, st) {
  const ext = path.extname(full).toLowerCase();
  if (HTML_EXT.has(ext)) {
    return st.size > HTML_BIG
      ? `Große HTML-Datei (${(st.size / 1048576).toFixed(1)} MB) – vermutlich mit eingebettetem Video. Das verzögert jeden Start; besser das Video als eigene Datei in die Medien legen und relativ einbinden.`
      : null;
  }
  if (!['.mp4', '.m4v', '.mov'].includes(ext)) return null;
  const key = `${full}:${st.size}:${st.mtimeMs}`;
  if (warnCache.has(key)) return warnCache.get(key);
  let warning = null;
  try {
    const fd = fs.openSync(full, 'r');
    const part = Math.min(st.size, 4 * 1024 * 1024);
    const head = Buffer.alloc(part);
    fs.readSync(fd, head, 0, part, 0);
    let tail = Buffer.alloc(0);
    if (st.size > part) {
      const tl = Math.min(st.size - part, 4 * 1024 * 1024);
      tail = Buffer.alloc(tl);
      fs.readSync(fd, tail, 0, tl, st.size - tl);
    }
    fs.closeSync(fd);
    const codecs = new Set();
    for (const buf of [head, tail]) {
      let i = buf.indexOf('stsd');
      while (i !== -1 && i + 20 <= buf.length) {
        codecs.add(buf.toString('latin1', i + 16, i + 20));
        i = buf.indexOf('stsd', i + 4);
      }
    }
    if (codecs.has('hvc1') || codecs.has('hev1')) {
      warning = 'H.265/HEVC wird von der OBS-Browserquelle nicht abgespielt – bitte als H.264 (MP4) oder VP9 (WebM) exportieren.';
    } else if ([...codecs].some((c) => /^ap(4h|4x|ch|cn|cs|co)$/.test(c))) {
      warning = 'ProRes wird nicht abgespielt – bitte als WebM (VP9, ggf. mit Alpha) exportieren.';
    }
  } catch { /* Prüfung ist nur ein Hinweis */ }
  warnCache.set(key, warning);
  return warning;
}

// ------------------------------------------------------------ Verwaltung
const srcOf = (name, st) => '/media/' + name.split('/').map(encodeURIComponent).join('/') + `?v=${Math.round(st.mtimeMs)}`;
const byPath = (a, b) => a.localeCompare(b, 'de', { numeric: true, sensitivity: 'base' });

/** Alle Medien aus allen Ordnern: name = Pfad, folder = Ordner ('' = Hauptordner) */
function list() {
  touched();
  const out = [];
  for (const name of tree().files) {
    const kind = kindOf(name);
    if (!kind) continue;
    const full = path.join(cfg.MEDIA_DIR, name);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    out.push({
      name,
      folder: name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '',
      kind,
      size: st.size,
      mtime: Math.round(st.mtimeMs),
      src: srcOf(name, st),
      warning: codecWarning(full, st),
    });
  }
  return out.sort((x, y) => byPath(x.name, y.name));
}
/** Alle Ordner (auch leere) */
const folders = () => [...tree().dirs].sort(byPath);

/** Segmente eines Namens; wirft bei "..", versteckten Namen usw. */
function segments(name) {
  const segs = String(name || '').replace(/\\/g, '/').split('/').map((x) => x.trim()).filter(Boolean);
  if (!segs.length || segs.length > DEPTH_MAX || segs.some((x) => x.startsWith('.') || x.includes('\0'))) throw new HttpError(400, 'Ungültiger Name');
  return segs;
}
/** Vollständiger Pfad zu einem vorhandenen Medium bzw. Ordner */
function safePath(name) {
  return resolveMedia(segments(name).join('/')).full;
}
/** Ordnersegmente für etwas Neues: vorhandene Ordner behalten ihre Schreibweise (auch bei anderer Groß-/Kleinschreibung), neue werden bereinigt */
function folderSegs(segs) {
  const out = [];
  for (const raw of segs) {
    const clean = safeFolderName(raw);
    let here = [];
    try { here = fs.readdirSync(path.join(cfg.MEDIA_DIR, ...out), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { /* neu */ }
    out.push(here.find((n) => n === raw) || here.find((n) => n === clean) || here.find((n) => n.toLowerCase() === clean.toLowerCase()) || clean);
  }
  return out;
}
function ensureDir(rel) {
  if (!rel) return;
  try {
    fs.mkdirSync(path.join(cfg.MEDIA_DIR, rel), { recursive: true });
  } catch (e) {
    if (['EEXIST', 'ENOTDIR'].includes(e.code)) throw new HttpError(409, `„${rel}“ gibt es schon als Datei`);
    throw writeError(e);
  }
}

function writeError(e) {
  if (e instanceof HttpError) return e;
  if (['EACCES', 'EROFS', 'EPERM'].includes(e.code)) {
    return new HttpError(500, 'Der Medienordner ist nicht beschreibbar – im Container als Read/Write mounten bzw. Rechte prüfen.');
  }
  return e;
}

function checkName(name) {
  const segs = String(name || '').replace(/\\/g, '/').split('/').filter((x) => x.trim());
  const file = safeFileName(segs.pop());
  if (!kindOf(file)) throw new HttpError(400, `Dateityp nicht unterstützt: ${path.extname(file) || '(keine Endung)'}`);
  const safe = [...(segs.length ? folderSegs(segments(segs.join('/'))) : []), file].join('/');
  return { name: safe, exists: fs.existsSync(path.join(cfg.MEDIA_DIR, safe)) };
}

const dirOf = (name) => (name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '');
/** Zwischendatei im Zielordner (Umbenennen klappt nur auf demselben Laufwerk) */
const tmpFor = (name) => path.join(cfg.MEDIA_DIR, dirOf(name), `.upload-${crypto.randomBytes(6).toString('hex')}.tmp`);

/** Upload als roher Request-Body (kein multipart nötig) */
function saveUpload(req, name, overwrite) {
  return new Promise((resolve, reject) => {
    const { name: safe, exists } = checkName(name);
    const drainReject = (err) => {
      req.resume();
      reject(err);
    };
    if (exists && !overwrite) return drainReject(new HttpError(409, `Datei existiert bereits: ${safe}`, { exists: true, name: safe }));
    const max = cfg.MAX_UPLOAD_MB * 1024 * 1024;
    const announced = parseInt(req.headers['content-length'] || '0', 10);
    if (announced > max) return drainReject(new HttpError(413, `Datei zu groß (max. ${cfg.MAX_UPLOAD_MB} MB)`));

    try { ensureDir(dirOf(safe)); } catch (e) { return drainReject(e); }
    const dest = path.join(cfg.MEDIA_DIR, safe);
    const tmp = tmpFor(safe);
    let size = 0;
    let failed = false;
    const out = fs.createWriteStream(tmp);
    const fail = (err) => {
      if (failed) return;
      failed = true;
      req.unpipe(out);
      out.destroy();
      fs.unlink(tmp, () => {});
      req.resume();
      reject(writeError(err));
    };
    req.on('data', (c) => {
      size += c.length;
      if (size > max) fail(new HttpError(413, `Datei zu groß (max. ${cfg.MAX_UPLOAD_MB} MB)`));
    });
    req.on('aborted', () => fail(new HttpError(400, 'Upload abgebrochen')));
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => {
      if (failed) return;
      if (size === 0) return fail(new HttpError(400, 'Leere Datei'));
      fs.rename(tmp, dest, (err) => { touched(); return err ? fail(err) : resolve({ name: safe, size, replaced: exists }); });
    });
    req.pipe(out);
  });
}

/** Datei umbenennen/verschieben: from und to sind vollständige Pfade (ohne "/" = Hauptordner) */
function rename(from, to) {
  const src = safePath(from);
  if (!isFile(src)) throw new HttpError(404, `Datei nicht gefunden: ${from}`);
  let target = String(to || '').trim();
  if (!path.extname(target)) target += path.extname(from);
  // Nur verschieben: Dateiname bleibt, auch wenn er über die Freigabe mit Leerzeichen o.ä. angelegt wurde
  let { name: safe } = checkName(target);
  if (baseName(target) === baseName(from)) safe = [dirOf(safe), baseName(from)].filter(Boolean).join('/');
  if (safe === from) return safe;
  const dest = path.join(cfg.MEDIA_DIR, safe);
  const sameFile = safe.toLowerCase() === String(from).toLowerCase(); // nur Groß-/Kleinschreibung (Windows)
  if (fs.existsSync(dest) && !sameFile) throw new HttpError(409, `Es gibt bereits eine Datei „${safe}“`);
  ensureDir(dirOf(safe));
  try {
    fs.renameSync(src, dest);
  } catch (e) {
    throw writeError(e);
  }
  touched();
  return safe;
}

/** Ordner anlegen (auch verschachtelt); gibt den bereinigten Pfad zurück */
function createFolder(name) {
  const rel = folderSegs(segments(name)).join('/');
  const exists = isDir(path.join(cfg.MEDIA_DIR, rel));
  ensureDir(rel);
  touched();
  return { name: rel, exists };
}
/** Ordner umbenennen/verschieben; gibt den neuen Pfad zurück */
function renameFolder(from, to) {
  const old = segments(from).join('/');
  const src = safePath(old);
  if (!isDir(src)) throw new HttpError(404, `Ordner nicht gefunden: ${old}`);
  const segs = segments(to);
  const last = segs.pop();
  const parent = segs.length ? folderSegs(segs).join('/') : '';
  const safe = [parent, last === baseName(old) ? last : safeFolderName(last)].filter(Boolean).join('/');
  if (safe === old) return old;
  if (`${safe}/`.startsWith(`${old}/`)) throw new HttpError(400, 'Ein Ordner lässt sich nicht in sich selbst verschieben');
  const dest = path.join(cfg.MEDIA_DIR, safe);
  if (fs.existsSync(dest) && safe.toLowerCase() !== old.toLowerCase()) throw new HttpError(409, `Es gibt dort bereits „${safe}“`);
  ensureDir(parent);
  try {
    fs.renameSync(src, dest);
  } catch (e) {
    throw writeError(e);
  }
  touched();
  return safe;
}
/** Ordner löschen – nur, wenn weder er noch seine Unterordner Dateien enthalten */
function removeFolder(name) {
  const rel = segments(name).join('/');
  const full = safePath(rel);
  if (!isDir(full)) throw new HttpError(404, `Ordner nicht gefunden: ${rel}`);
  const left = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (!JUNK.has(e.name.toLowerCase())) left.push(e.name);
    }
  };
  try {
    walk(full);
    if (left.length) throw new HttpError(409, `Der Ordner „${rel}“ ist nicht leer: ${left.slice(0, 3).join(', ')}${left.length > 3 ? ` und ${left.length - 3} weitere` : ''}`);
    fs.rmSync(full, { recursive: true });
  } catch (e) {
    throw writeError(e);
  }
  touched();
  return rel;
}

function remove(name) {
  const full = safePath(name);
  if (isDir(full)) throw new HttpError(400, `„${name}“ ist ein Ordner`);
  try {
    fs.unlinkSync(full);
  } catch (e) {
    if (e.code === 'ENOENT') throw new HttpError(404, `Datei nicht gefunden: ${name}`);
    throw writeError(e);
  }
  touched();
}

/** Datei aus einem Puffer speichern (z.B. über die MCP-Schnittstelle) */
function writeBuffer(name, buf, overwrite = false) {
  const { name: safe, exists } = checkName(name);
  if (exists && !overwrite) throw new HttpError(409, `Datei existiert bereits: ${safe}`, { exists: true, name: safe });
  if (!buf || !buf.length) throw new HttpError(400, 'Leere Datei');
  if (buf.length > cfg.MAX_UPLOAD_MB * 1024 * 1024) throw new HttpError(413, `Datei zu groß (max. ${cfg.MAX_UPLOAD_MB} MB)`);
  ensureDir(dirOf(safe));
  const dest = path.join(cfg.MEDIA_DIR, safe);
  const tmp = tmpFor(safe);
  try {
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, dest);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* egal */ }
    throw writeError(e);
  }
  touched();
  return { name: safe, size: buf.length, replaced: exists };
}

/** Textinhalt einer HTML-/SVG-/CSS-Datei aus den Medien (max. 1 MB) */
const TEXT_EXT = new Set(['.html', '.htm', '.svg', '.css']);
function readText(name) {
  const full = safePath(name);
  if (!TEXT_EXT.has(path.extname(full).toLowerCase())) throw new HttpError(400, 'Nur HTML-, SVG- und CSS-Dateien lassen sich als Text lesen');
  let st;
  try { st = fs.statSync(full); } catch { throw new HttpError(404, `Datei nicht gefunden: ${name}`); }
  if (st.size > 1024 * 1024) throw new HttpError(413, 'Datei zu groß zum Lesen (max. 1 MB)');
  return fs.readFileSync(full, 'utf8');
}
const fullPath = (name) => safePath(name);

/** Liefert eine Datei aus – mit Range-Support (wichtig für Videos) */
function serveFile(req, res, full, cache = 'no-cache') {
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Nicht gefunden');
    }
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const etag = `"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}"`;
    const headers = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': cache,
      ETag: etag,
      'Last-Modified': st.mtime.toUTCString(),
    };
    if (req.headers['if-none-match'] === etag && !req.headers.range) {
      res.writeHead(304, headers);
      return res.end();
    }
    let start = 0;
    let end = st.size - 1;
    let status = 200;
    const range = req.headers.range;
    if (range && st.size > 0) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== '' || m[2] !== '')) {
        if (m[1] === '') {
          start = Math.max(0, st.size - parseInt(m[2], 10));
        } else {
          start = parseInt(m[1], 10);
          if (m[2] !== '') end = Math.min(end, parseInt(m[2], 10));
        }
        if (start > end || start >= st.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${st.size}` });
          return res.end();
        }
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
      }
    }
    headers['Content-Length'] = st.size === 0 ? 0 : end - start + 1;
    res.writeHead(status, headers);
    if (req.method === 'HEAD' || st.size === 0) return res.end();
    fs.createReadStream(full, { start, end }).on('error', () => res.destroy()).pipe(res);
  });
}

module.exports = {
  touched,
  MIME, TEXT_EXT, EXTS: [...VIDEO_EXT, ...AUDIO_EXT, ...IMAGE_EXT, ...HTML_EXT, ...CSS_EXT],
  kindOf, resolveMedia, locate, playable, list, folders, inFolder, isFolder, movedName, baseName, createFolder, renameFolder, removeFolder, checkName, saveUpload, writeBuffer, readText, fullPath, rename, remove, serveFile,
};
