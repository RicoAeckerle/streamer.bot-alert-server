'use strict';
/*
 * Webansichten (Monitoring → Webansichten): frei zusammengestellte Seiten z.B. fürs Tablet am Tisch.
 * Datei: config/views.json – { version, enabled, views: [...], devices: [...] }
 * Zugriff je Ansicht: "frei" oder "geschuetzt" (Admin-Passwort, eigenes Passwort der Ansicht oder freigegebenes Gerät).
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const types = require('./viewtypes');
const targets = require('./targets');
const media = require('./media');
const { HttpError, log, slugName, readJson, writeJsonAtomic } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'views.json');
const FORMAT = 1;
let data = { version: FORMAT, enabled: false, views: [], devices: [] };
let onChange = () => {};
const requests = new Map(); // pollId -> { code, view, ua, ip, at, status, token, deviceId }

function init(changeFn) {
  onChange = changeFn || onChange;
  load();
}
function load() {
  const d = readJson(FILE, null);
  data = { version: FORMAT, enabled: false, views: [], devices: [] };
  if (d && typeof d === 'object') {
    data.enabled = d.enabled === true;
    data.views = (Array.isArray(d.views) ? d.views : []).map((v) => {
      try { return normalize(v, v); } catch { return null; }
    }).filter(Boolean);
    data.devices = (Array.isArray(d.devices) ? d.devices : []).filter((x) => x && x.id && x.tokenHash);
  }
}
function save() {
  writeJsonAtomic(FILE, data);
  onChange();
}
const reload = () => { load(); onChange(); };

// ------------------------------------------------------------ Normalisieren
const num = (v, min, max, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};
function normalizeElement(e) {
  if (!e || typeof e !== 'object' || !types.TYPES[e.type]) return null;
  const size = types.TYPES[e.type].size;
  return {
    id: /^[a-z0-9]{4,16}$/.test(String(e.id || '')) ? String(e.id) : crypto.randomBytes(4).toString('hex'),
    type: e.type,
    name: String(e.name || '').slice(0, 60),
    x: num(e.x, -5000, 20000, 20),
    y: num(e.y, -5000, 20000, 20),
    w: num(e.w, 20, 8000, size.w),
    h: num(e.h, 20, 8000, size.h),
    settings: types.settingsFor(e.type, e.settings || {}),
  };
}
const hashPw = (pw) => {
  const salt = crypto.randomBytes(12).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(pw), salt, 32).toString('hex')}`;
};
function pwMatches(hash, pw) {
  const [kind, salt, h] = String(hash || '').split('$');
  if (kind !== 'scrypt' || !salt || !h || !pw) return false;
  const a = Buffer.from(h, 'hex');
  const b = crypto.scryptSync(String(pw), salt, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/** input = Daten aus der Verwaltung, existing = gespeicherter Stand (für das Passwort) */
function normalize(input, existing) {
  const name = String(input.name || '').trim().slice(0, 60);
  const slug = slugName(name);
  if (!name || !slug) throw new HttpError(400, 'Bitte einen Namen vergeben (daraus entsteht der Link)');
  const a = input.alerts && typeof input.alerts === 'object' ? input.alerts : {};
  let pwHash = existing ? existing.pwHash || '' : '';
  if (input.password === null || input.clearPassword) pwHash = '';
  else if (typeof input.password === 'string' && input.password) pwHash = hashPw(input.password.slice(0, 200));
  return {
    name,
    slug,
    width: num(input.width, 200, 7680, 1280),
    height: num(input.height, 100, 8000, 800),
    heightMode: input.heightMode === 'dynamisch' ? 'dynamisch' : 'fest',
    background: /^#[0-9a-fA-F]{3,8}$/.test(String(input.background || '')) ? input.background : '#0e0e10',
    access: input.access === 'geschuetzt' ? 'geschuetzt' : 'frei',
    pwHash,
    alerts: {
      mode: ['keine', 'auswahl', 'alle'].includes(a.mode) ? a.mode : 'keine',
      list: [...new Set((Array.isArray(a.list) ? a.list : []).map((x) => slugName(x)).filter(Boolean))].slice(0, 200),
      sound: a.sound === true,
      // Modus „alle“: nur Alerts dieser Ziele ('alle' = jedes Ziel), dazu „außer …“ (list)
      targets: targets.norm(a.targets, ['standard']),
    },
    elements: (Array.isArray(input.elements) ? input.elements : []).slice(0, 100).map(normalizeElement).filter(Boolean),
  };
}

// ------------------------------------------------------------ Lesen / Ändern
const isEnabled = () => data.enabled;
const get = (slug) => data.views.find((v) => v.slug === slugName(slug)) || null;
const list = () => data.views;
/** Ansicht ohne Passwort-Hash (für Verwaltung, Seite und KI) */
const publicView = (v) => {
  const { pwHash, ...rest } = v;
  return { ...rest, hasPassword: !!pwHash };
};
function setEnabled(on) {
  data.enabled = !!on;
  save();
  log(`Webansichten ${data.enabled ? 'eingeschaltet' : 'ausgeschaltet'}`);
}
function saveView(originalSlug, input) {
  const existing = originalSlug ? get(originalSlug) : null;
  if (originalSlug && !existing) throw new HttpError(404, `Webansicht „${originalSlug}“ nicht gefunden`);
  const v = normalize(input, existing);
  const clash = get(v.slug);
  if (clash && clash !== existing) throw new HttpError(409, `Es gibt bereits eine Webansicht mit dem Link „${v.slug}“`);
  if (existing) {
    data.views[data.views.indexOf(existing)] = v;
    // Gerätefreigaben auf den neuen Link umziehen
    if (existing.slug !== v.slug) {
      for (const d of data.devices) if (Array.isArray(d.views)) d.views = d.views.map((s) => (s === existing.slug ? v.slug : s));
    }
  } else data.views.push(v);
  save();
  return v;
}
function removeView(slug) {
  const v = get(slug);
  if (!v) throw new HttpError(404, `Webansicht „${slug}“ nicht gefunden`);
  data.views.splice(data.views.indexOf(v), 1);
  for (const d of data.devices) if (Array.isArray(d.views)) d.views = d.views.filter((s) => s !== v.slug);
  save();
}

// ------------------------------------------------------------ Medien in Elementen (Bilder, Töne)
const mediaFields = (e) => Object.entries((types.TYPES[e.type] || {}).fields || {}).filter(([, f]) => f.type === 'media');
/** Datei -> [Fundstellen] */
function mediaUsage() {
  const map = {};
  for (const v of data.views) {
    for (const e of v.elements) {
      for (const [k] of mediaFields(e)) {
        const file = e.settings[k];
        const label = `${v.name} → ${e.name || types.TYPES[e.type].label}`;
        if (file && !(map[file] = map[file] || []).includes(label)) map[file].push(label);
      }
    }
  }
  return map;
}
/** Datei oder Ordner (from mit "/" am Ende) umbenannt */
function renameMediaRefs(from, to) {
  let n = 0;
  for (const v of data.views) {
    for (const e of v.elements) {
      for (const [k] of mediaFields(e)) {
        const neu = e.settings[k] ? media.movedName(e.settings[k], from, to) : null;
        if (neu !== null) { e.settings[k] = neu; n++; }
      }
    }
  }
  if (n) save();
  return n;
}

// ------------------------------------------------------------ Geräte freigeben
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
function deviceFor(token) {
  if (!token) return null;
  const h = sha(token);
  return data.devices.find((d) => d.tokenHash === h) || null;
}
function prune() {
  const now = Date.now();
  for (const [id, r] of requests) if (now - r.at > 15 * 60000) requests.delete(id);
}
function request(view, ua, ip) {
  prune();
  if (requests.size >= 30) throw new HttpError(429, 'Zu viele offene Anfragen – bitte später erneut versuchen');
  const pollId = crypto.randomBytes(16).toString('hex');
  const code = String(crypto.randomInt(1000, 10000));
  requests.set(pollId, { code, view, ua: String(ua || '').slice(0, 200), ip, at: Date.now(), status: 'offen' });
  log(`Gerät fragt Freigabe für Webansicht „${view}“ an (Code ${code}, ${ip})`);
  onChange();
  return { pollId, code };
}
/** Abfragen des Geräts; bei Freigabe wird der Schlüssel genau einmal übergeben */
function poll(pollId) {
  const r = requests.get(String(pollId));
  if (!r) return { status: 'abgelaufen' };
  if (r.status === 'freigegeben' && r.token) {
    const token = r.token;
    requests.delete(String(pollId));
    return { status: 'freigegeben', token };
  }
  return { status: r.status };
}
const pending = () => [...requests.entries()].filter(([, r]) => r.status === 'offen')
  .map(([pollId, r]) => ({ pollId, code: r.code, view: r.view, ua: r.ua, ip: r.ip, at: r.at }));
function approve(pollId, scope, name) {
  const r = requests.get(String(pollId));
  if (!r || r.status !== 'offen') throw new HttpError(404, 'Anfrage nicht (mehr) vorhanden');
  const token = crypto.randomBytes(32).toString('base64url');
  const dev = {
    id: crypto.randomBytes(4).toString('hex'),
    name: String(name || '').trim().slice(0, 60) || `Gerät ${r.code}`,
    tokenHash: sha(token),
    views: scope === 'alle' ? '*' : [r.view],
    ua: r.ua, ip: r.ip, createdAt: Date.now(), lastSeen: null,
  };
  data.devices.push(dev);
  r.status = 'freigegeben';
  r.token = token;
  save();
  log(`Gerät „${dev.name}“ freigegeben (${scope === 'alle' ? 'alle Ansichten' : r.view})`);
  return dev;
}
function deny(pollId) {
  const r = requests.get(String(pollId));
  if (r) r.status = 'abgelehnt';
  onChange();
}
function updateDevice(id, changes) {
  const d = data.devices.find((x) => x.id === id);
  if (!d) throw new HttpError(404, 'Gerät nicht gefunden');
  if (changes.name !== undefined) d.name = String(changes.name).trim().slice(0, 60) || d.name;
  if (changes.views !== undefined) d.views = changes.views === '*' ? '*' : (Array.isArray(changes.views) ? changes.views.map(slugName).filter(Boolean) : d.views);
  save();
  return d;
}
function revoke(id) {
  const i = data.devices.findIndex((x) => x.id === id);
  if (i === -1) throw new HttpError(404, 'Gerät nicht gefunden');
  log(`Gerätefreigabe „${data.devices[i].name}“ widerrufen`);
  data.devices.splice(i, 1);
  save();
}
const devices = () => data.devices.map(({ tokenHash, ...d }) => d);

// ------------------------------------------------------------ Zugriff
/**
 * Darf diese Anfrage die Ansicht sehen? ctx = { admin, scopes (Set), deviceToken }
 * Gibt { ok, how } zurück; how = 'frei' | 'admin' | 'passwort' | 'geraet'
 */
function access(v, ctx) {
  if (v.access === 'frei') return { ok: true, how: 'frei' };
  if (ctx.admin) return { ok: true, how: 'admin' };
  if (ctx.scopes && (ctx.scopes.has('*') || ctx.scopes.has(v.slug))) return { ok: true, how: 'passwort' };
  const d = deviceFor(ctx.deviceToken);
  if (d && (d.views === '*' || (Array.isArray(d.views) && d.views.includes(v.slug)))) {
    if (!d.lastSeen || Date.now() - d.lastSeen > 60000) {
      d.lastSeen = Date.now();
      try { writeJsonAtomic(FILE, data); } catch { /* egal */ }
    }
    return { ok: true, how: 'geraet' };
  }
  return { ok: false };
}

module.exports = {
  mediaUsage, renameMediaRefs,
  removeTarget: (id) => { for (const v of data.views) v.alerts.targets = targets.without(v.alerts.targets, id); save(); },
  init, reload, FILE, isEnabled, setEnabled, get, list, publicView, saveView, removeView, pwMatches,
  request, poll, pending, approve, deny, updateDevice, revoke, devices, access, deviceFor,
};
