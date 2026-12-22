'use strict';
/*
 * Stream-Protokoll: alle Alerts und Ereignisse seit dem letzten Zurücksetzen.
 * Gedacht für Widgets wie einen Abspann (Chatter, Follower, Subs, ...).
 * Einträge als JSON-Zeilen (session.jsonl, nur anhängen), Beginn in session.json. Obergrenze einstellbar (0 = unbegrenzt).
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cfg = require('./config');
const { log, readJson, writeJsonAtomic } = require('./util');
const { JsonlStore } = require('./jsonl');

const FILE = path.join(cfg.CONFIG_DIR, 'session.json');
const JSONL = path.join(cfg.CONFIG_DIR, 'session.jsonl');
const FORMAT = 2;
let data = { version: FORMAT, startedAt: Date.now(), events: [] };
let store = null;
let limit = () => cfg.SESSION_MAX_EVENTS;

function init() {
  const meta = readJson(FILE, {}) || {};
  store = new JsonlStore(JSONL);
  let events = store.load();
  // bis 0.6.3: alle Einträge in session.json
  if (Array.isArray(meta.events) && meta.events.length) {
    const ids = new Set(events.map((e) => e.id));
    events = [...events, ...meta.events.filter((e) => e && !ids.has(e.id))].sort((a, b) => (a.at || 0) - (b.at || 0));
    store.rewrite(events);
  }
  data = { version: FORMAT, startedAt: meta.startedAt || Date.now(), events };
  saveMeta();
  trim();
}
function saveMeta() { writeJsonAtomic(FILE, { version: FORMAT, startedAt: data.startedAt }); }
function trim() {
  const max = limit();
  if (max > 0 && data.events.length > max) data.events.splice(0, data.events.length - max);
  store.maybeCompact(data.events);
}
function setLimit(fn) { limit = fn; trim(); }

/** kind: 'alert' | 'event', type: Alert-Name bzw. Ereignistyp */
function add(kind, type, vars) {
  const entry = { id: crypto.randomBytes(5).toString('hex'), at: Date.now(), kind, type: String(type || ''), data: vars || {} };
  data.events.push(entry);
  store.append(entry);
  trim();
  return entry;
}

function reset() {
  const n = data.events.length;
  data = { version: FORMAT, startedAt: Date.now(), events: [] };
  store.rewrite([]);
  saveMeta();
  log(`Stream-Protokoll zurückgesetzt (${n} Einträge entfernt)`);
  return n;
}

/** Filter: kind, type (kommagetrennt), since (Zeitstempel), limit */
function query({ kind, type, since, limit: lim0 } = {}) {
  let ev = data.events;
  if (kind) ev = ev.filter((e) => e.kind === kind);
  if (type) {
    const types = new Set(String(type).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean));
    ev = ev.filter((e) => types.has(e.type.toLowerCase()));
  }
  if (since) ev = ev.filter((e) => e.at > Number(since));
  const lim = parseInt(lim0, 10);
  if (lim > 0) ev = ev.slice(-lim);
  return { startedAt: data.startedAt, count: ev.length, events: ev };
}

/** Übersicht für die Verwaltung: neueste zuerst, offset/limit für „mehr laden“ */
function summary({ offset = 0, limit: lim = 500 } = {}) {
  const types = {};
  for (const e of data.events) {
    const k = `${e.kind}:${e.type}`;
    types[k] = (types[k] || 0) + 1;
  }
  const end = data.events.length - Math.max(0, offset);
  return { startedAt: data.startedAt, total: data.events.length, types, last: data.events.slice(Math.max(0, end - lim), Math.max(0, end)).reverse() };
}
const all = () => ({ startedAt: data.startedAt, events: data.events.slice() });
const count = () => data.events.length;
const flush = () => store && store.flush();

module.exports = { init, add, reset, query, summary, all, count, setLimit, flush, FILE, JSONL };
