'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, safeFileName } = require('./util');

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

/** Prüft, ob eine Datei existiert und abspielbar ist. Gibt { kind, src } zurück oder null. */
function playable(rel) {
  let r;
  try {
    r = resolveMedia(rel);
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
function list() {
  let entries = [];
  try {
    entries = fs.readdirSync(cfg.MEDIA_DIR, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith('.')) continue;
    const kind = kindOf(e.name);
    if (!kind) continue;
    const full = path.join(cfg.MEDIA_DIR, e.name);
    let st;
    try {
      st = fs.statSync(full);
    } catch {
      continue;
    }
    out.push({
      name: e.name,
      kind,
      size: st.size,
      mtime: Math.round(st.mtimeMs),
      src: '/media/' + encodeURIComponent(e.name) + `?v=${Math.round(st.mtimeMs)}`,
      warning: codecWarning(full, st),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

function flatPath(name) {
  const n = String(name || '');
  if (!n || n.includes('/') || n.includes('\\') || n.startsWith('.')) throw new HttpError(400, 'Ungültiger Dateiname');
  return path.join(cfg.MEDIA_DIR, n);
}

function writeError(e) {
  if (e instanceof HttpError) return e;
  if (['EACCES', 'EROFS', 'EPERM'].includes(e.code)) {
    return new HttpError(500, 'Der Medienordner ist nicht beschreibbar – im Container als Read/Write mounten bzw. Rechte prüfen.');
  }
  return e;
}

function checkName(name) {
  const safe = safeFileName(name);
  if (!kindOf(safe)) throw new HttpError(400, `Dateityp nicht unterstützt: ${path.extname(safe) || '(keine Endung)'}`);
  return { name: safe, exists: fs.existsSync(path.join(cfg.MEDIA_DIR, safe)) };
}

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

    const dest = path.join(cfg.MEDIA_DIR, safe);
    const tmp = path.join(cfg.MEDIA_DIR, `.upload-${crypto.randomBytes(6).toString('hex')}.tmp`);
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
      fs.rename(tmp, dest, (err) => (err ? fail(err) : resolve({ name: safe, size, replaced: exists })));
    });
    req.pipe(out);
  });
}

function rename(from, to) {
  const src = flatPath(from);
  if (!fs.existsSync(src)) throw new HttpError(404, `Datei nicht gefunden: ${from}`);
  let target = String(to || '').trim();
  if (!path.extname(target)) target += path.extname(from);
  const { name: safe, exists } = checkName(target);
  if (safe === from) return safe;
  if (exists) throw new HttpError(409, `Es gibt bereits eine Datei „${safe}“`);
  try {
    fs.renameSync(src, path.join(cfg.MEDIA_DIR, safe));
  } catch (e) {
    throw writeError(e);
  }
  return safe;
}

function remove(name) {
  const full = flatPath(name);
  try {
    fs.unlinkSync(full);
  } catch (e) {
    if (e.code === 'ENOENT') throw new HttpError(404, `Datei nicht gefunden: ${name}`);
    throw writeError(e);
  }
}

/** Datei aus einem Puffer speichern (z.B. über die MCP-Schnittstelle) */
function writeBuffer(name, buf, overwrite = false) {
  const { name: safe, exists } = checkName(name);
  if (exists && !overwrite) throw new HttpError(409, `Datei existiert bereits: ${safe}`, { exists: true, name: safe });
  if (!buf || !buf.length) throw new HttpError(400, 'Leere Datei');
  if (buf.length > cfg.MAX_UPLOAD_MB * 1024 * 1024) throw new HttpError(413, `Datei zu groß (max. ${cfg.MAX_UPLOAD_MB} MB)`);
  const dest = path.join(cfg.MEDIA_DIR, safe);
  const tmp = path.join(cfg.MEDIA_DIR, `.upload-${crypto.randomBytes(6).toString('hex')}.tmp`);
  try {
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, dest);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* egal */ }
    throw writeError(e);
  }
  return { name: safe, size: buf.length, replaced: exists };
}

/** Textinhalt einer HTML-/SVG-/CSS-Datei aus den Medien (max. 1 MB) */
const TEXT_EXT = new Set(['.html', '.htm', '.svg', '.css']);
function readText(name) {
  const full = flatPath(name);
  if (!TEXT_EXT.has(path.extname(full).toLowerCase())) throw new HttpError(400, 'Nur HTML-, SVG- und CSS-Dateien lassen sich als Text lesen');
  let st;
  try { st = fs.statSync(full); } catch { throw new HttpError(404, `Datei nicht gefunden: ${name}`); }
  if (st.size > 1024 * 1024) throw new HttpError(413, 'Datei zu groß zum Lesen (max. 1 MB)');
  return fs.readFileSync(full, 'utf8');
}
const fullPath = (name) => flatPath(name);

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
  MIME, TEXT_EXT, kindOf, resolveMedia, playable, list, checkName, saveUpload, writeBuffer, readText, fullPath, rename, remove, serveFile,
};
