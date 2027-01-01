'use strict';
/* Alert-Definitionen (config/alerts.json), Text-Vorlagen und Aufbau abspielbarer Alerts */
const path = require('path');
const targets = require('./targets');
const cfg = require('./config');
const media = require('./media');
const { HttpError, log, clampInt, slugName, readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'alerts.json');
const FORMAT = 6; // Formatversion von alerts.json – bei Änderungen hochzählen und unten migrieren
let data = { alerts: [] };
let saver = null;
let changeHook = () => {};
const onChange = (fn) => { changeHook = fn || changeHook; };
const changed = () => { try { changeHook(); } catch (e) { log(`Alerts: ${e.message}`); } };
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
  changed();
}

/** Hebt ältere Datenformate auf den aktuellen Stand (Updates dürfen keine Daten verlieren) */
function migrate() {
  const from = data.version || 0;
  if (from > FORMAT) {
    log(`WARNUNG: alerts.json stammt von einer neueren Version (Format ${from}) – Downgrade nicht empfohlen`);
    return;
  }
  if (!migrateData(data)) return;
  saver.now();
  log(`alerts.json auf Format ${FORMAT} aktualisiert`);
}

/** Hebt ein alerts.json-Objekt auf das aktuelle Format (auch für Sicherungen beim Ergänzen). true = geändert */
function migrateData(d) {
  const from = d.version || 0;
  if (from >= FORMAT) return false;
  if (!Array.isArray(d.alerts)) d.alerts = [];
  // Format 0 -> 1: nur Versionsfeld ergänzt
  // Format 1 -> 2: Dauer in Sekunden statt Millisekunden
  if (from < 2) {
    for (const a of d.alerts) {
      if (Number.isFinite(Number(a.duration))) a.duration = Math.round(Number(a.duration) / 100) / 10;
    }
  }
  // Format 3 -> 4: Quelle (Link / WebSocket / beides), Streamer.bot-Ereignis und Filter
  if (from < 4) {
    for (const a of d.alerts) {
      if (!a.source) a.source = 'link';
      if (a.wsEvent === undefined) a.wsEvent = '';
      if (!a.filter) a.filter = { mode: 'und', invert: false, conds: [] };
    }
  }
  // Format 2 -> 3: zusätzlicher Sound (parallel zum Medium), Originalton stumm, Ende-Regel
  if (from < 3) {
    for (const a of d.alerts) {
      if (!Array.isArray(a.sounds)) a.sounds = [];
      if (a.soundVolume === undefined) a.soundVolume = a.volume ?? cfg.DEFAULT_VOLUME;
      if (a.mediaMuted === undefined) a.mediaMuted = false;
      if (a.endWith === undefined) a.endWith = '';
    }
  }
  // Format 5 -> 6: Link-Name (mehrere Alerts können denselben Link haben) – bisher = Alert-Name
  if (from < 6) {
    for (const a of d.alerts) if (!a.linkName) a.linkName = a.name;
  }
  // Format 4 -> 5: Alert-Ziele (bisher zeigten alle Overlays mit Alerts jeden Alert -> „Standard“)
  if (from < 5) {
    for (const a of d.alerts) if (a.targets === undefined) a.targets = ['standard'];
  }
  d.version = FORMAT;
  return true;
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
  const out = { x: num(o.x, -20000, 20000, d.x), y: num(o.y, -20000, 20000, d.y), scale: num(o.scale, 1, 1000, d.scale) };
  if (Number(o.w) > 0) out.w = num(o.w, 20, 20000, 800); // Text: feste Breite in Pixeln (Höhe ergibt sich)
  if (out.w && Number(o.h) > 0) out.h = num(o.h, 10, 20000, 200); // Text: Feld mit Höhe -> Schrift passt sich an
  return out;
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

// ------------------------------------------------------------ Filter (WebSocket-Auslöser)
const SOURCES = ['link', 'ws', 'beide'];
const OPS = ['gleich', 'ungleich', 'enthaelt', 'beginnt', 'groesser', 'groessergleich', 'kleiner', 'kleinergleich', 'leer', 'nichtleer'];
const OP_TEXT = {
  gleich: '=', ungleich: '≠', enthaelt: 'enthält', beginnt: 'beginnt mit', groesser: '>', groessergleich: '≥',
  kleiner: '<', kleinergleich: '≤', leer: 'ist leer', nichtleer: 'ist nicht leer',
};
function normFilter(f) {
  const o = f && typeof f === 'object' ? f : {};
  return {
    mode: o.mode === 'oder' ? 'oder' : 'und',
    invert: o.invert === true,
    conds: (Array.isArray(o.conds) ? o.conds : []).slice(0, 20).map((c) => ({
      var: String((c && c.var) || '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 120),
      op: OPS.includes(c && c.op) ? c.op : 'gleich',
      value: String((c && c.value) ?? '').slice(0, 200),
    })).filter((c) => c.var),
  };
}
const condText = (c) => `${c.var} ${OP_TEXT[c.op]}${['leer', 'nichtleer'].includes(c.op) ? '' : ` ${c.value}`}`;
function testCond(c, flat) {
  const raw = flat[c.var];
  const v = raw === undefined || raw === null ? '' : String(raw);
  const a = v.toLowerCase();
  const b = String(c.value).toLowerCase();
  const na = Number(v);
  const nb = Number(c.value);
  const num = v !== '' && Number.isFinite(na) && c.value !== '' && Number.isFinite(nb);
  switch (c.op) {
    case 'gleich': return num ? na === nb : a === b;
    case 'ungleich': return num ? na !== nb : a !== b;
    case 'enthaelt': return a.includes(b);
    case 'beginnt': return a.startsWith(b);
    case 'groesser': return num && na > nb;
    case 'groessergleich': return num && na >= nb;
    case 'kleiner': return num && na < nb;
    case 'kleinergleich': return num && na <= nb;
    case 'leer': return v === '';
    case 'nichtleer': return v !== '';
    default: return false;
  }
}
/** Filter auswerten: { match, results: [{ text, value, ok }] } – ohne Bedingungen passt alles */
function evalFilter(filter, flat = {}) {
  const f = normFilter(filter);
  const results = f.conds.map((c) => ({ text: condText(c), value: flat[c.var] === undefined ? '(fehlt)' : String(flat[c.var]), ok: testCond(c, flat) }));
  let match = !results.length || (f.mode === 'oder' ? results.some((r) => r.ok) : results.every((r) => r.ok));
  if (f.invert) match = !match;
  return { match, results, invert: f.invert, mode: f.mode };
}
/** Schließen sich zwei Filter sicher aus? (sonst können beide Alerts beim selben Ereignis auslösen) */
function exclusive(fa, fb) {
  const A = normFilter(fa);
  const B = normFilter(fb);
  if (A.invert || B.invert || A.mode !== 'und' || B.mode !== 'und') return false;
  const range = (conds) => {
    const r = { lo: -Infinity, loIn: true, hi: Infinity, hiIn: true, eq: null, neq: [] };
    for (const c of conds) {
      const n = Number(c.value);
      if (c.op === 'gleich') r.eq = c.value.toLowerCase();
      else if (c.op === 'ungleich') r.neq.push(c.value.toLowerCase());
      else if (Number.isFinite(n) && c.value !== '') {
        if (c.op === 'groesser' && n >= r.lo) { r.lo = n; r.loIn = false; }
        if (c.op === 'groessergleich' && n > r.lo) { r.lo = n; r.loIn = true; }
        if (c.op === 'kleiner' && n <= r.hi) { r.hi = n; r.hiIn = false; }
        if (c.op === 'kleinergleich' && n < r.hi) { r.hi = n; r.hiIn = true; }
      }
    }
    return r;
  };
  const inRange = (x, r) => {
    const n = Number(x);
    if (!Number.isFinite(n)) return true;
    return (n > r.lo || (r.loIn && n === r.lo)) && (n < r.hi || (r.hiIn && n === r.hi));
  };
  const vars = new Set([...A.conds.map((c) => c.var), ...B.conds.map((c) => c.var)]);
  for (const v of vars) {
    const ra = range(A.conds.filter((c) => c.var === v));
    const rb = range(B.conds.filter((c) => c.var === v));
    if (ra.eq !== null && rb.eq !== null && ra.eq !== rb.eq) return true;
    if (ra.eq !== null && rb.neq.includes(ra.eq)) return true;
    if (rb.eq !== null && ra.neq.includes(rb.eq)) return true;
    if (ra.eq !== null && !inRange(ra.eq, rb)) return true;
    if (rb.eq !== null && !inRange(rb.eq, ra)) return true;
    const lo = Math.max(ra.lo, rb.lo);
    const hi = Math.min(ra.hi, rb.hi);
    if (lo > hi) return true;
    if (lo === hi && !((ra.lo < lo || ra.loIn) && (rb.lo < lo || rb.loIn) && (ra.hi > hi || ra.hiIn) && (rb.hi > hi || rb.hiIn))) return true;
  }
  return false;
}
const filterText = (f) => {
  const n = normFilter(f);
  if (!n.conds.length) return n.invert ? 'nie (alles außer: alles)' : 'jedes Ereignis';
  return `${n.invert ? 'alles außer: ' : ''}${n.conds.map(condText).join(n.mode === 'oder' ? ' ODER ' : ' UND ')}`;
};
/** Andere aktive Alerts, die beim selben Ereignis ebenfalls auslösen können */
function normVariables(v) {
  const o = v && typeof v === 'object' ? v : {};
  const key = (k) => String(k || '').trim().replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60);
  const manual = [...new Set((Array.isArray(o.manual) ? o.manual : []).map(key).filter(Boolean))].slice(0, 50);
  const sb = {};
  for (const [k, val] of Object.entries(o.sb && typeof o.sb === 'object' ? o.sb : {}).slice(0, 80)) {
    const kk = key(k);
    const vv = String(val || '').trim().slice(0, 100);
    if (kk && vv) sb[kk] = vv;
  }
  return { manual, sb };
}
/** Variablen, die ein Alert benutzt (Texte, HTML-Parameter, Filter, von Hand hinzugefügte), klein geschrieben */
const usedVars = (a) => (!a ? [] : [...new Set([
  ...placeholders(a.text), ...placeholders(a.htmlParams), ...placeholders(a.feedText),
  ...normFilter(a.filter).conds.map((c) => c.var), ...((a.variables || {}).manual || []),
].map((v) => String(v).toLowerCase()))]);
/** Hat der Alert Bedingungen? Ohne Bedingungen gilt er als „sonst“ */
const hasFilter = (a) => normFilter(a.filter).conds.length > 0;
/**
 * Aus mehreren Alerts (gleicher Link-Name bzw. gleiches Ereignis) die auszulösenden wählen:
 * alle gefilterten, deren Bedingungen passen – sonst alle ohne Bedingungen („sonst“)
 */
function pick(cands, flat = {}) {
  const hit = cands.filter((a) => hasFilter(a) && evalFilter(a.filter, flat).match);
  return hit.length ? hit : cands.filter((a) => !hasFilter(a));
}
/** Können zwei Alerts derselben Gruppe gleichzeitig auslösen? (gefiltert + „sonst“ schließen sich aus) */
function overlap(a, b) {
  const fa = hasFilter(a);
  if (fa !== hasFilter(b)) return false;
  return !fa || !exclusive(a.filter, b.filter);
}
const linkOf = (a) => a.linkName || a.name;
/** Aktive Alerts, die per Link mit diesem Namen ausgelöst werden (Quelle Link oder beides) */
const linkCandidates = (name, withDisabled = false) => data.alerts.filter((a) => (a.enabled || withDisabled) && a.source !== 'ws' && linkOf(a) === name);
const hasLink = (name) => data.alerts.some((a) => linkOf(a) === name);
const linkNames = () => [...new Set(data.alerts.map(linkOf))].sort();
/** Überschneidungen: gleiches WebSocket-Ereignis bzw. gleicher Link-Name, Filter schließen sich nicht aus */
function overlapsFor(alert) {
  if (!alert || !alert.enabled) return [];
  const out = [];
  if (alert.source !== 'link' && alert.wsEvent) {
    for (const o of data.alerts) if (o.name !== alert.name && o.enabled && o.source !== 'link' && o.wsEvent === alert.wsEvent && overlap(alert, o)) out.push({ name: o.name, filter: filterText(o.filter), via: alert.wsEvent });
  }
  if (alert.source !== 'ws') {
    for (const o of data.alerts) {
      if (o.name !== alert.name && o.enabled && o.source !== 'ws' && linkOf(o) === linkOf(alert) && overlap(alert, o) && !out.some((x) => x.name === o.name)) out.push({ name: o.name, filter: filterText(o.filter), via: `Link „${linkOf(alert)}“` });
    }
  }
  return out;
}
/** Aktive Alerts mit WebSocket-Auslöser, gruppiert nach Ereignis */
/** Ereignis -> Alert-Namen (WebSocket-Auslöser); withDisabled = auch deaktivierte (zählen als Zuordnung) */
function wsTriggers(withDisabled = false) {
  const out = {};
  for (const a of data.alerts) if ((a.enabled || withDisabled) && a.source !== 'link' && a.wsEvent) (out[a.wsEvent] = out[a.wsEvent] || []).push(a.name);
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
    media: [...new Set(mediaList.map(String).filter(Boolean))].slice(0, 100), // Datei oder Ordner ("Raids/")
    text: String(input.text || '').replace(/\r\n/g, '\n').slice(0, 500),
    volume: clampInt(input.volume, 0, 100, cfg.DEFAULT_VOLUME),
    // Zusätzlicher Sound: läuft gleichzeitig zum Medium (mehrere = Zufallsauswahl)
    sounds: [...new Set(soundList.map(String).filter(Boolean))].slice(0, 100),
    soundVolume: clampInt(input.soundVolume, 0, 100, clampInt(input.volume, 0, 100, cfg.DEFAULT_VOLUME)),
    mediaMuted: input.mediaMuted === true, // Originalton von Video/HTML stumm
    endWith: END_WITH.includes(input.endWith) ? input.endWith : '', // '' = das Längere zählt
    // Auslöser: Link (/alert), WebSocket (Streamer.bot-Ereignis mit Filter) oder beides
    source: SOURCES.includes(input.source) ? input.source : 'link',
    wsEvent: /^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(String(input.wsEvent || '')) ? String(input.wsEvent) : '',
    filter: normFilter(input.filter),
    duration: durationSec(input.duration),
    style: String(input.style || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40),
    htmlParams: String(input.htmlParams || '').replace(/[\r\n]/g, '').slice(0, 500),
    layout: normalizeLayout(input.layout),
    sizeNote: ['ignoriert', 'bestaetigt'].includes(input.sizeNote) ? input.sizeNote : '',
    // Textfeld mit Größe: maximale Schriftgröße in px (fehlt = wie Aussehen)
    ...(clampInt(input.fontMax, 0, 1000, 0) > 0 ? { fontMax: clampInt(input.fontMax, 0, 1000, 0) } : {}),
    // Ereignisliste der Webansichten: eigener Text (leer = Alert-Text) und Geld-Ereignis (fehlt = automatisch)
    ...(String(input.feedText || '').trim() ? { feedText: String(input.feedText).replace(/\r\n/g, '\n').slice(0, 500) } : {}),
    ...(['ja', 'nein'].includes(input.money) ? { money: input.money } : {}),
    // Variablen: von Hand hinzugefügte (manual) und eigene Streamer.bot-Werte für den Link (sb: name -> "%wert%")
    variables: normVariables(input.variables),
    // Link-Name: so ruft Streamer.bot den Alert auf (/alert?alert=…) – mehrere Alerts dürfen ihn teilen
    linkName: slugName(input.linkName) || (existing && existing.linkName) || name,
    // Ziele: auf welchen Overlays/Webansichten der Alert erscheint ('alle' = auch künftige Ziele)
    targets: targets.norm(input.targets, ['standard']),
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
  if (alert.linkName) unknown.delete(alert.linkName);
  saver.now();
  changed();
  return alert;
}

function remove(name) {
  const a = get(name);
  if (!a) throw new HttpError(404, `Alert „${name}“ nicht gefunden`);
  data.alerts.splice(data.alerts.indexOf(a), 1);
  saver.now();
  changed();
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
      if (!arr.some((m) => media.movedName(m, from, to) !== null)) continue;
      a[key] = [...new Set(arr.map((m) => media.movedName(m, from, to) ?? m))];
      changed = true;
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
  // Ordner: alle Dateien daraus; als Medium zählen Töne nur, wenn nichts Sichtbares darin liegt
  const names = files.flatMap((f) => {
    if (!media.isFolder(f)) return [f];
    const all = media.inFolder(f);
    if (onlyKind) return all;
    const seen = all.filter((n) => !['audio', 'css'].includes(media.kindOf(n)));
    return seen.length ? seen : all;
  });
  const available = [...new Map(names.map((f) => media.playable(f)).filter((p) => p && (!onlyKind || p.kind === onlyKind)).map((p) => [p.file, p])).values()];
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
    targets: targets.norm(def.targets, ['standard']),
  };
  if (Number(def.fontMax) > 0) play.fontMax = Number(def.fontMax);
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
  init, reload, FILE, flush, migrateData, pick, hasFilter, usedVars, linkCandidates, hasLink, linkNames, removeTarget: (id) => { for (const a of data.alerts) a.targets = targets.without(a.targets, id); saver.now(); changed(); }, rawData: () => data, saveRaw: () => { saver.now(); changed(); }, END_TOLERANCE, onChange, evalFilter, exclusive, overlapsFor, wsTriggers, filterText, normFilter, OPS, SOURCES, placeholders, renderTemplate, renderParams, cleanVars, normalize, list, get, save, remove, DEFAULT_LAYOUT,
  recordReceived, recordUnknown, listUnknown, dismissUnknown,
  mediaUsage, renameMediaRefs, removeMediaRefs, buildPlayable,
};
