'use strict';
/*
 * Stream-Protokoll: alle Alerts und Ereignisse seit dem letzten Zurücksetzen.
 * Gedacht für Widgets wie einen Abspann (Chatter, Follower, Subs, ...).
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { log, readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'session.json');
const FORMAT = 1;
let data = { version: FORMAT, startedAt: Date.now(), events: [] };
let saver = null;

function init() {
  data = readJson(FILE, { version: FORMAT, startedAt: Date.now(), events: [] });
  if (!Array.isArray(data.events)) data.events = [];
  if (!data.startedAt) data.startedAt = Date.now();
  data.version = FORMAT;
  saver = debouncedSaver(FILE, () => data, 2000);
}

/** kind: 'alert' | 'event', type: Alert-Name bzw. Ereignistyp */
function add(kind, type, vars) {
  const entry = { id: crypto.randomBytes(5).toString('hex'), at: Date.now(), kind, type: String(type || ''), data: vars || {} };
  data.events.push(entry);
  if (data.events.length > cfg.SESSION_MAX_EVENTS) data.events.splice(0, data.events.length - cfg.SESSION_MAX_EVENTS);
  saver.later();
  return entry;
}

function reset() {
  const n = data.events.length;
  data = { version: FORMAT, startedAt: Date.now(), events: [] };
  saver.now();
  log(`Stream-Protokoll zurückgesetzt (${n} Einträge entfernt)`);
  return n;
}

/** Filter: kind, type (kommagetrennt), since (Zeitstempel), limit */
function query({ kind, type, since, limit } = {}) {
  let ev = data.events;
  if (kind) ev = ev.filter((e) => e.kind === kind);
  if (type) {
    const types = new Set(String(type).split(',').map((t) => t.trim().toLowerCase()).filter(Boolean));
    ev = ev.filter((e) => types.has(e.type.toLowerCase()));
  }
  if (since) ev = ev.filter((e) => e.at > Number(since));
  const lim = parseInt(limit, 10);
  if (lim > 0) ev = ev.slice(-lim);
  return { startedAt: data.startedAt, count: ev.length, events: ev };
}

function summary() {
  const types = {};
  for (const e of data.events) {
    const k = `${e.kind}:${e.type}`;
    types[k] = (types[k] || 0) + 1;
  }
  return { startedAt: data.startedAt, total: data.events.length, types, last: data.events.slice(-30).reverse() };
}

const flush = () => saver && saver.flush();

module.exports = { init, add, reset, query, summary, flush };
