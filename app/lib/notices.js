'use strict';
/*
 * Meldungen: Warnungen (z.B. Alerts, die sich überschneiden) und Ereignis-Infos (neue/geänderte Streamer.bot-Ereignisse).
 * Unbestätigte Meldungen zeigt die Verwaltung oben als Knopf, bis sie bestätigt sind.
 * Warnungen erscheinen zusätzlich 2 s lang auf den Webansichten.  Datei: config/notices.json
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'notices.json');
const MAX = 200;
let data = { warnings: [], infos: [] };
let saver = null;
let broadcast = () => {};

function init(broadcastFn) {
  broadcast = broadcastFn || broadcast;
  const d = readJson(FILE, null);
  if (d) data = { warnings: Array.isArray(d.warnings) ? d.warnings : [], infos: Array.isArray(d.infos) ? d.infos : [] };
  saver = debouncedSaver(FILE, () => data, 1000);
}

/**
 * Warnung hinzufügen. key = gleiche Ursache (z.B. "mehrfach|Twitch.Cheer|a,b"): eine offene Warnung mit diesem key
 * wird nur hochgezählt statt doppelt angelegt.
 */
function warn(key, title, details = {}) {
  let w = data.warnings.find((x) => x.key === key && !x.confirmed);
  if (w) {
    w.count++;
    w.at = Date.now();
    w.details = details;
  } else {
    w = { id: crypto.randomBytes(5).toString('hex'), key, at: Date.now(), title, details, count: 1, confirmed: false };
    data.warnings.push(w);
    if (data.warnings.length > MAX) data.warnings.shift();
  }
  saver.later();
  broadcast('notice', { kind: 'warnung', id: w.id, title, count: w.count });
  return w;
}

/** Ereignis-Info (nicht auf den Webansichten). Offene Info zum selben Ereignis wird ergänzt. */
function info(type, kind, details = {}) {
  let i = data.infos.find((x) => x.type === type && x.kind === kind && !x.confirmed);
  if (i) {
    i.at = Date.now();
    for (const k of ['added', 'removed']) i.details[k] = [...new Set([...(i.details[k] || []), ...(details[k] || [])])];
    i.details.renamed = { ...(i.details.renamed || {}), ...(details.renamed || {}) };
    if (details.source) i.details.source = details.source;
  } else {
    i = { id: crypto.randomBytes(5).toString('hex'), at: Date.now(), type, kind, details, confirmed: false, doneAlerts: [] };
    data.infos.push(i);
    if (data.infos.length > MAX) data.infos.shift();
  }
  saver.later();
  broadcast('notice', { kind: 'info', id: i.id, type });
  return i;
}

function confirm(id) {
  const n = [...data.warnings, ...data.infos].find((x) => x.id === id);
  if (n) { n.confirmed = true; n.confirmedAt = Date.now(); saver.now(); }
  return !!n;
}
function confirmAll(kind) {
  for (const n of kind === 'info' ? data.infos : data.warnings) if (!n.confirmed) { n.confirmed = true; n.confirmedAt = Date.now(); }
  saver.now();
}
/** Info zu einem Alert erledigt (gespeichert); sind alle betroffenen Alerts erledigt, ist die Info bestätigt */
function alertDone(infoId, alertName, affected) {
  const i = data.infos.find((x) => x.id === infoId);
  if (!i) return;
  if (!i.doneAlerts.includes(alertName)) i.doneAlerts.push(alertName);
  if (!affected.length || affected.every((a) => i.doneAlerts.includes(a))) { i.confirmed = true; i.confirmedAt = Date.now(); }
  saver.now();
}
/** Alte Infos einer Art entfernen (z.B. "neu" ab 0.6.4) */
function dropKind(kind) {
  const before = data.infos.length;
  data.infos = data.infos.filter((i) => i.kind !== kind);
  if (data.infos.length !== before) saver.now();
}
const counts = () => ({ warnings: data.warnings.filter((w) => !w.confirmed).length, infos: data.infos.filter((i) => !i.confirmed).length });
const list = () => ({ warnings: data.warnings.slice().reverse(), infos: data.infos.slice().reverse() });
const flush = () => saver && saver.flush();

module.exports = { init, warn, info, confirm, confirmAll, alertDone, counts, list, flush, dropKind, FILE };
