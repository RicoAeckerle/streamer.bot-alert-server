'use strict';
/*
 * Neue / unbekannte Ereignisse – zwei Wege:
 *   link: /alert mit einem Namen, für den es keinen Alert gibt (C#-Skript, Fetch URL)
 *   ws:   Streamer.bot-Ereignis über den WebSocket, das (noch) nichts verwendet (kein Alert, Widget oder Overlay)
 * Offene Einträge erscheinen in der Verwaltung (Alerts-Tab) und kurz auf den Webansichten.
 * "Bestätigen" merkt sie sich dauerhaft (kommen nicht wieder); deren Daten werden höchstens alle 24 h aktualisiert.
 * "Entfernen" aus den bestätigten -> beim nächsten Empfang wieder neu.   Datei: config/unknown.json
 */
const path = require('path');
const cfg = require('./config');
const { readJson, debouncedSaver, slugName } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'unknown.json');
const MAX_OPEN = 50;
const MAX_CONFIRMED = 500;
const DAY = 24 * 3600 * 1000;
// Häufige Ereignisse, die nie als neu gemeldet werden (Chat, Zuschauerzahlen, Stream-Updates, Commands …)
const NOISY = /(Chat|Message|Whisper|PresentViewer|ViewerCount|StreamUpdate|StreamOnline|StreamOffline|BroadcastStarted|BroadcastEnded|Command|Heartbeat|GlobalVariable|ActionCompleted|ActionStarted|SubAction|Poll(Progress|Updated)|PredictionProgress|HypeTrainUpdate|WebsocketClient|Timer)/i;

let data = { version: 1, open: { link: {}, ws: {} }, confirmed: {} };
let saver = null;
let broadcast = () => {};

function init(broadcastFn) {
  broadcast = broadcastFn || broadcast;
  const d = readJson(FILE, null);
  if (d && d.open) {
    data = { version: 1, open: { link: d.open.link || {}, ws: d.open.ws || {} }, confirmed: d.confirmed || {} };
  }
  saver = debouncedSaver(FILE, () => data, 3000);
}

const keyOf = (kind, id) => `${kind}:${id}`;
const isNoisy = (type) => NOISY.test(String(type).split('.').slice(1).join('.') || type);

/**
 * Empfang melden. kind 'link' (id = Alert-Name, vars = Variablen) oder 'ws' (id = "Twitch.Follow", vars = flache Variablen).
 * Gibt zurück, ob der Eintrag neu ist (dann einmal kurz auf den Webansichten zeigen).
 */
function record(kind, id, vars) {
  id = kind === 'link' ? slugName(id) : String(id);
  if (!id) return false;
  if (kind === 'ws' && isNoisy(id)) return false;
  const now = Date.now();
  const clean = vars && typeof vars === 'object' ? vars : {};
  const c = data.confirmed[keyOf(kind, id)];
  if (c) {
    c.count = (c.count || 0) + 1;
    c.lastAt = now;
    // bestätigt: Daten höchstens alle 24 Stunden auffrischen (wenig schreiben, aber nicht uralt)
    if (!c.updatedAt || now - c.updatedAt >= DAY) { c.vars = clean; c.updatedAt = now; saver.later(); }
    return false;
  }
  const list = data.open[kind];
  const prev = list[id];
  list[id] = { kind, id, vars: clean, at: now, first: prev ? prev.first : now, count: (prev ? prev.count : 0) + 1 };
  // älteste entfernen, wenn zu viele offen sind
  const ids = Object.keys(list);
  if (ids.length > MAX_OPEN) ids.sort((a, b) => list[a].at - list[b].at).slice(0, ids.length - MAX_OPEN).forEach((k) => delete list[k]);
  saver.later();
  broadcast('unknown', { count: openCount(), fresh: prev ? null : { kind, id } });
  return !prev;
}

const openCount = () => Object.keys(data.open.link).length + Object.keys(data.open.ws).length;
const sorted = (o) => Object.values(o).sort((a, b) => b.at - a.at);
function state() {
  return {
    link: sorted(data.open.link),
    ws: sorted(data.open.ws),
    count: openCount(),
  };
}
const confirmedList = () => Object.values(data.confirmed).sort((a, b) => (b.lastAt || b.confirmedAt) - (a.lastAt || a.confirmedAt));

/** Bestätigen: kommt nicht wieder (bis es aus den bestätigten entfernt wird) */
function confirm(kind, id) {
  const e = data.open[kind] && data.open[kind][id];
  const k = keyOf(kind, id);
  data.confirmed[k] = {
    kind, id, vars: e ? e.vars : {}, count: e ? e.count : 0, first: e ? e.first : Date.now(), lastAt: e ? e.at : null,
    confirmedAt: Date.now(), updatedAt: Date.now(),
  };
  if (data.open[kind]) delete data.open[kind][id];
  const keys = Object.keys(data.confirmed);
  if (keys.length > MAX_CONFIRMED) keys.sort((a, b) => data.confirmed[a].confirmedAt - data.confirmed[b].confirmedAt).slice(0, keys.length - MAX_CONFIRMED).forEach((x) => delete data.confirmed[x]);
  saver.now();
  broadcast('unknown', { count: openCount(), fresh: null });
}
/** Aus den bestätigten entfernen: beim nächsten Empfang wieder neu */
function unconfirm(kind, id) {
  delete data.confirmed[keyOf(kind, id)];
  saver.now();
}
/** Offenen Eintrag entfernen (z.B. Alert angelegt) */
function drop(kind, id) {
  if (data.open[kind] && data.open[kind][id]) {
    delete data.open[kind][id];
    saver.later();
    broadcast('unknown', { count: openCount(), fresh: null });
  }
}
/** Erledigtes aufräumen: Alert gibt es jetzt (link) bzw. Ereignis wird jetzt verwendet (ws) */
function purge(alertExists, wsUsed) {
  let n = 0;
  for (const id of Object.keys(data.open.link)) if (alertExists(id)) { delete data.open.link[id]; n++; }
  for (const id of Object.keys(data.open.ws)) if (wsUsed(id)) { delete data.open.ws[id]; n++; }
  if (n) { saver.later(); broadcast('unknown', { count: openCount(), fresh: null }); }
}
const get = (kind, id) => (data.open[kind] && data.open[kind][id]) || data.confirmed[keyOf(kind, id)] || null;
const flush = () => saver && saver.flush();

module.exports = { init, record, state, confirmedList, confirm, unconfirm, drop, purge, get, openCount, isNoisy, flush, FILE };
