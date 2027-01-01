'use strict';
const fs = require('fs');
const path = require('path');

class HttpError extends Error {
  constructor(status, msg, extra) {
    super(msg);
    this.status = status;
    this.extra = extra;
  }
}

const log = (...a) => console.log(new Date().toISOString(), ...a);

function sendJson(res, status, obj, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(obj));
}

/** Liest den Body komplett ein. Ist er zu groß, wird der Rest verworfen und 413 geworfen. */
function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooBig = false;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) tooBig = true;
      if (!tooBig) chunks.push(c);
    });
    req.on('end', () => (tooBig ? reject(new HttpError(413, 'Anfrage zu groß')) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

async function readBody(req, limit = 256 * 1024) {
  if (req.method === 'GET' || req.method === 'HEAD') return {};
  const raw = (await readRaw(req, limit)).toString('utf8');
  if (!raw.trim()) return {};
  const type = (req.headers['content-type'] || '').toLowerCase();
  try {
    if (type.includes('json') || /^\s*[{[]/.test(raw)) return JSON.parse(raw);
    return Object.fromEntries(new URLSearchParams(raw));
  } catch (e) {
    throw new HttpError(400, 'Ungültige Daten: ' + e.message);
  }
}

function clampInt(v, min, max, def) {
  const n = parseInt(v, 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
}

const TRANSLIT = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };
const translit = (s) =>
  String(s)
    .replace(/[äöüÄÖÜß]/g, (c) => TRANSLIT[c])
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

/** Alert-Namen: klein, a-z 0-9 _ - */
function slugName(s) {
  return translit(s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
}

/** Dateinamen für Uploads: keine Pfade, keine Sonderzeichen */
function safeFileName(s) {
  const base = path.basename(String(s || '').replace(/\\/g, '/'));
  const ext = path.extname(base).toLowerCase();
  let stem = translit(base.slice(0, base.length - ext.length))
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9._-]+/g, '')
    .replace(/^\.+/, '')
    .slice(0, 80);
  if (!stem) stem = 'datei';
  return stem + ext;
}

/** Name eines Medien-Ordners – bereinigt wie Dateinamen */
function safeFolderName(s) {
  return translit(String(s || '').trim())
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9._-]+/g, '')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 60)
    .replace(/\.+$/, '') || 'ordner';
}

function readJson(file, def) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') log(`Konnte ${file} nicht lesen: ${e.message}`);
    return def;
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    const backup = `${file}.defekt-${Date.now()}`;
    log(`${file} ist beschädigt (${e.message}) – gesichert als ${backup}`);
    try { fs.renameSync(file, backup); } catch { /* egal */ }
    return def;
  }
}

// Nach dem Zurückspielen einer Sicherung darf bis zum Neustart nichts mehr den eingespielten Stand überschreiben
let writesFrozen = false;
const freezeWrites = () => { writesFrozen = true; };
const isFrozen = () => writesFrozen;
function writeJsonAtomic(file, data) {
  if (writesFrozen) return;
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

/** Speichert verzögert (bündelt viele Änderungen) */
function debouncedSaver(file, getData, delay = 1000) {
  let timer = null;
  const now = () => {
    clearTimeout(timer);
    timer = null;
    try {
      writeJsonAtomic(file, getData());
    } catch (e) {
      log(`Speichern von ${file} fehlgeschlagen: ${e.message}`);
    }
  };
  const later = () => {
    if (!timer) timer = setTimeout(now, delay);
  };
  return { now, later, flush: () => timer && now() };
}

module.exports = {
  HttpError, log, sendJson, readRaw, readBody, clampInt, slugName, safeFileName, safeFolderName,
  readJson, writeJsonAtomic, debouncedSaver, freezeWrites, isFrozen,
};
