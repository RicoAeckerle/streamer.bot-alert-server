'use strict';
/*
 * Freigaben: Nur freigegebene Absender dürfen Aktionen auslösen (/alert, /event, /skip, /clear,
 * Widget starten/stoppen, Stream-Protokoll zurücksetzen). Anschauen bleibt für alle aus ALLOWED_NETWORKS offen.
 * Zwei Arten: System (IP-Adresse) oder Schlüssel (?key=… bzw. Header X-Alert-Key).
 * Datei: config/senders.json
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson, writeJsonAtomic, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'senders.json');
let data = { version: 1, enforce: false, approved: [], ignored: [], unknown: [] };
let saver = null;
let onChange = () => {};

/** fresh = Neuinstallation (Sperre sofort an); nach einem Update aus, bis Absender freigegeben sind */
function init(fresh, changeFn) {
  onChange = changeFn || onChange;
  const d = readJson(FILE, null);
  if (d && typeof d === 'object') {
    data = {
      version: 1,
      enforce: d.enforce === true,
      approved: Array.isArray(d.approved) ? d.approved.filter((a) => a && a.id && (a.ip || a.key)) : [],
      ignored: Array.isArray(d.ignored) ? d.ignored.map(String) : [],
      unknown: Array.isArray(d.unknown) ? d.unknown.slice(-50) : [],
    };
  } else {
    data.enforce = !!fresh;
    writeJsonAtomic(FILE, data);
    log(fresh ? 'Freigaben: nur freigegebene Absender dürfen Alerts auslösen' : 'Freigaben: Sperre noch aus – Absender werden gesammelt (Verwaltung → Freigaben)');
  }
  saver = debouncedSaver(FILE, () => data, 3000);
}
const save = () => { saver.now(); onChange(); };

const newId = () => crypto.randomBytes(4).toString('hex');
const sameKey = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/**
 * Darf dieser Absender eine Aktion auslösen? what = z.B. "/alert?alert=follow".
 * Unbekannte Absender werden gesammelt; abgewiesen wird nur, wenn die Sperre an ist.
 */
function check(ip, key, what) {
  key = String(key || '').trim();
  const hit = (key && data.approved.find((a) => a.kind === 'key' && sameKey(a.key, key)))
    || data.approved.find((a) => a.kind === 'ip' && a.ip === ip);
  if (hit) {
    const now = Date.now();
    hit.count = (hit.count || 0) + 1;
    if (!hit.lastSeen || now - hit.lastSeen > 30000) { hit.lastSeen = now; saver.later(); }
    hit.lastSeenAt = now;
    return { ok: true, sender: hit };
  }
  if (!data.ignored.includes(ip) || key) {
    let u = data.unknown.find((x) => x.ip === ip && !!x.withKey === !!key);
    if (!u) {
      u = { id: newId(), ip, withKey: !!key, first: Date.now(), count: 0 };
      data.unknown.push(u);
      if (data.unknown.length > 50) data.unknown.shift();
      log(`Unbekannter Absender ${ip}${key ? ' (unbekannter Schlüssel)' : ''}: ${what}${data.enforce ? ' – abgewiesen' : ''}`);
      onChange();
    }
    u.count++;
    u.last = Date.now();
    u.what = String(what || '').slice(0, 200);
    saver.later();
  }
  return { ok: !data.enforce };
}

function setEnforce(on) {
  data.enforce = !!on;
  save();
  log(`Freigaben: Sperre ${data.enforce ? 'an – nur freigegebene Absender' : 'aus'}`);
}
function approveIp(unknownId, name) {
  const u = data.unknown.find((x) => x.id === unknownId);
  if (!u) throw new HttpError(404, 'Absender nicht (mehr) in der Liste');
  if (!data.approved.some((a) => a.kind === 'ip' && a.ip === u.ip)) {
    data.approved.push({ id: newId(), kind: 'ip', ip: u.ip, name: String(name || '').trim().slice(0, 60) || `System ${u.ip}`, createdAt: Date.now(), lastSeen: u.last || null, count: 0 });
  }
  data.unknown = data.unknown.filter((x) => x.ip !== u.ip || x.withKey);
  data.ignored = data.ignored.filter((x) => x !== u.ip);
  save();
  log(`Freigabe: System ${u.ip} freigegeben`);
}
function addIp(ip, name) {
  const v = String(ip || '').trim();
  if (!/^[0-9a-fA-F:.]{3,45}$/.test(v)) throw new HttpError(400, 'Ungültige IP-Adresse');
  if (data.approved.some((a) => a.kind === 'ip' && a.ip === v)) throw new HttpError(409, 'Diese IP ist schon freigegeben');
  data.approved.push({ id: newId(), kind: 'ip', ip: v, name: String(name || '').trim().slice(0, 60) || `System ${v}`, createdAt: Date.now(), lastSeen: null, count: 0 });
  save();
}
function createKey(name) {
  const key = crypto.randomBytes(18).toString('base64url');
  const e = { id: newId(), kind: 'key', key, name: String(name || '').trim().slice(0, 60) || 'Schlüssel', createdAt: Date.now(), lastSeen: null, count: 0 };
  data.approved.push(e);
  save();
  log(`Freigabe: Schlüssel „${e.name}“ erzeugt`);
  return e;
}
function regenerate(id) {
  const e = data.approved.find((a) => a.id === id && a.kind === 'key');
  if (!e) throw new HttpError(404, 'Schlüssel nicht gefunden');
  e.key = crypto.randomBytes(18).toString('base64url');
  save();
  return e;
}
function rename(id, name) {
  const e = data.approved.find((a) => a.id === id);
  if (!e) throw new HttpError(404, 'Freigabe nicht gefunden');
  e.name = String(name || '').trim().slice(0, 60) || e.name;
  save();
}
function revoke(id) {
  const e = data.approved.find((a) => a.id === id);
  if (!e) throw new HttpError(404, 'Freigabe nicht gefunden');
  data.approved = data.approved.filter((a) => a.id !== id);
  save();
  log(`Freigabe „${e.name}“ widerrufen`);
}
function ignore(unknownId) {
  const u = data.unknown.find((x) => x.id === unknownId);
  if (!u) return;
  data.unknown = data.unknown.filter((x) => x.id !== unknownId);
  if (!u.withKey && !data.ignored.includes(u.ip)) data.ignored.push(u.ip);
  save();
}
function unignore(ip) {
  data.ignored = data.ignored.filter((x) => x !== ip);
  save();
}
const state = () => ({
  enforce: data.enforce,
  approved: data.approved.map(({ lastSeenAt, ...a }) => ({ ...a, lastSeen: lastSeenAt || a.lastSeen })),
  unknown: data.unknown.slice().reverse(),
  ignored: data.ignored,
});
const keys = () => data.approved.filter((a) => a.kind === 'key').map((a) => ({ id: a.id, name: a.name, key: a.key }));
const flush = () => saver && saver.flush();

module.exports = { init, FILE, check, setEnforce, approveIp, addIp, createKey, regenerate, rename, revoke, ignore, unignore, state, keys, flush };
