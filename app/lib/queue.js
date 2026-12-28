'use strict';
/* Warteschlange, Overlay-Verbindungen (Server-Sent Events), Pause und Verlauf */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'state.json');
const FORMAT = 1;
const clients = new Map(); // id -> { res, ack, overlay }
// Zeigt ein Overlay (Name) einen Alert mit diesen Zielen? (von server.js gesetzt)
let showsTarget = () => true;
const setTargetCheck = (fn) => { showsTarget = fn; };
let queue = [];
let current = null;
let currentTimer = null;
let seq = 0;
let state = { paused: false, history: [] };
let saver = null;
let connectHook = null;

function init() {
  state = readJson(FILE, { version: FORMAT, paused: false, history: [] });
  if (!Array.isArray(state.history)) state.history = [];
  if (!state.version || state.version < FORMAT) state.version = FORMAT;
  // Einträge, die beim letzten Beenden noch liefen/warteten, sind nun verfallen
  for (const h of state.history) if (h.status === 'wartet' || h.status === 'läuft') h.status = 'abgebrochen';
  saver = debouncedSaver(FILE, () => state, 1000);
  if (state.paused) log('Alerts sind PAUSIERT (in der Verwaltung fortsetzen)');
}

// ------------------------------------------------------------ Overlays
function sse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
function broadcast(event, data) {
  for (const c of clients.values()) sse(c.res, event, data);
}
function overlayCount() {
  let n = 0;
  for (const c of clients.values()) if (c.ack) n++;
  return n;
}

function addClient(req, res, ack, overlay = null) {
  const id = crypto.randomBytes(4).toString('hex');
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  clients.set(id, { res, ack, overlay });
  log(`Overlay verbunden (${id}${ack ? '' : ', nur Vorschau'}) – ${clients.size} aktiv`);
  sse(res, 'hello', { id, version: cfg.VERSION });
  if (connectHook) connectHook((ev, data) => sse(res, ev, data));
  const hb = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(hb);
    clients.delete(id);
    log(`Overlay getrennt (${id}) – ${clients.size} aktiv`);
  });
  setTimeout(pump, 300);
}

// ------------------------------------------------------------ Verlauf
// Zustand geändert (für Webansichten): gebündelt nach 50 ms melden
let stateHook = null;
let stateTimer = null;
function changed() {
  if (!stateHook || stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = null;
    try { stateHook(publicState()); } catch (_) { /* egal */ }
  }, 50);
}
const publicState = () => ({ paused: state.paused, current: summary(current), queue: queue.map(summary) });
const onState = (fn) => { stateHook = fn; };

function historyAdd(item) {
  changed();
  state.history.unshift({
    id: item.id,
    at: item.created,
    name: item.name || null,
    source: item.source,
    text: item.play.text,
    media: item.media || null,
    vars: item.vars || null,
    play: item.play,
    status: 'wartet',
  });
  const max = historyLimit();
  if (max > 0) state.history.length = Math.min(state.history.length, max);
  saver.later();
}
function historyStatus(id, status) {
  changed();
  // Wiederholung: Status beim ursprünglichen Eintrag vermerken (kein eigener Eintrag)
  const rep = [current, ...queue].find((x) => x && x.id === id && x.replayOf);
  const h = state.history.find((x) => x.id === (rep ? rep.replayOf : id));
  if (h) {
    if (rep) h.replayStatus = status;
    else h.status = status;
    saver.later();
  }
}

// ------------------------------------------------------------ Warteschlange
function summary(item) {
  if (!item) return null;
  return { id: item.id, name: item.name, source: item.source, kind: item.play.kind, text: item.play.text, media: item.media, created: item.created };
}

/**
 * item = { play: {kind, src, text, volume, duration, style}, name, source, media, vars }
 * source: 'streamerbot' | 'direkt' | 'test' | 'wiederholt'
 */
function enqueue(item) {
  if (queue.length >= cfg.QUEUE_MAX) throw new HttpError(429, 'Warteschlange voll');
  item.id = `${++seq}-${crypto.randomBytes(3).toString('hex')}`;
  item.created = Date.now();
  queue.push(item);
  if (item.noHistory) { /* erneut eingespielt (Archiv): kein Verlaufseintrag */ } else if (item.replayOf) {
    const h = state.history.find((x) => x.id === item.replayOf);
    if (h) { h.replays = (h.replays || 0) + 1; h.lastReplay = Date.now(); h.replayStatus = 'wartet'; saver.later(); changed(); }
  } else historyAdd(item);
  log(`Alert ${item.id} eingereiht [${item.source}${item.name ? ': ' + item.name : ''}] ${item.media || ''} "${item.play.text}"`);
  pump();
  return {
    id: item.id,
    position: current && current.id === item.id ? 0 : queue.indexOf(item) + 1,
    overlays: overlayCount(),
    paused: state.paused,
  };
}

function pump() {
  if (current || state.paused) return;
  const now = Date.now();
  queue = queue.filter((a) => {
    if (now - a.created <= cfg.QUEUE_MAX_AGE) return true;
    historyStatus(a.id, 'verfallen');
    log(`Alert ${a.id} verfallen (zu lange gewartet)`);
    return false;
  });
  if (!queue.length || overlayCount() === 0) return;
  // Ziele: zeigt keines der verbundenen Overlays die Ziele dieses Alerts, wird er übersprungen (blockiert nicht)
  while (queue.length) {
    const next = queue[0];
    let shown = false;
    for (const c of clients.values()) if (c.ack && showsTarget(c.overlay, next.play.targets)) { shown = true; break; }
    if (shown) break;
    historyStatus(next.id, 'kein Ziel verbunden');
    queue.shift();
    log(`Alert ${next.id} übersprungen – kein verbundenes Overlay zeigt seine Ziele`);
  }
  if (!queue.length) return;
  current = queue.shift();
  historyStatus(current.id, 'läuft');
  log(`Spiele ${current.id} (noch ${queue.length} wartend)`);
  broadcast('alert', { id: current.id, name: current.name || null, ...current.play });

  // Video/Ton/HTML und zusätzlicher Sound laufen bis zum Ende -> nur das Sicherheitsnetz
  const limit = ['video', 'audio', 'html'].includes(current.play.kind) || current.play.sound
    ? cfg.MAX_ALERT_MS
    : current.play.duration + 5000;
  const id = current.id;
  currentTimer = setTimeout(() => {
    log(`Alert ${id} hat sich nicht zurückgemeldet – Timeout`);
    finish(id, 'timeout');
  }, limit);
}

function finish(id, status = 'gespielt') {
  if (!current || (id && current.id !== id)) return false;
  clearTimeout(currentTimer);
  currentTimer = null;
  historyStatus(current.id, status);
  broadcast('end', { id: current.id });
  current = null;
  setTimeout(pump, cfg.GAP_MS);
  return true;
}

function skip() {
  if (!current) return null;
  const id = current.id;
  log(`Alert ${id} übersprungen`);
  finish(id, 'übersprungen');
  return id;
}

function clear() {
  const n = queue.length;
  for (const a of queue) historyStatus(a.id, 'entfernt');
  queue = [];
  skip();
  log(`Warteschlange geleert (${n} entfernt)`);
  return n;
}

function removeQueued(id) {
  const i = queue.findIndex((a) => a.id === id);
  if (i === -1) return false;
  historyStatus(id, 'entfernt');
  queue.splice(i, 1);
  return true;
}

function setPaused(p) {
  state.paused = !!p;
  saver.now();
  changed();
  log(state.paused ? 'Alerts pausiert' : 'Alerts fortgesetzt');
  if (!state.paused) {
    const now = Date.now();
    for (const a of queue) a.created = now; // während der Pause nicht verfallen lassen
    pump();
  }
}

/** Baut einen Alert aus seiner aktuellen Einstellung neu (von server.js gesetzt): (name, vars) -> { play, media } | null */
let rebuild = () => null;
const setRebuild = (fn) => { rebuild = fn; };
/**
 * Wiederholen: aktueller Stand des Alerts mit den Werten von damals (gelöscht/umbenannt: gespeicherte Fassung).
 * Kein neuer Verlaufseintrag – der ursprüngliche zeigt „wiederholt“.
 */
function replay(historyId) {
  const h = state.history.find((x) => x.id === historyId);
  if (!h || !h.play) throw new HttpError(404, 'Eintrag nicht im Verlauf');
  let built = null;
  try { built = h.name ? rebuild(h.name, h.vars || {}) : null; } catch (e) { log(`Wiederholen „${h.name}“: ${e.message} – gespeicherte Fassung`); }
  const r = enqueue({
    play: built ? built.play : { ...h.play }, name: h.name, source: 'wiederholt', media: built ? built.media : h.media,
    vars: h.vars, replayOf: h.id,
  });
  return { ...r, stored: !built };
}

function clearHistory() {
  state.history = state.history.filter((h) => h.status === 'wartet' || h.status === 'läuft');
  saver.now();
}

function snapshot() {
  return {
    overlays: overlayCount(),
    previews: clients.size - overlayCount(),
    paused: state.paused,
    current: summary(current),
    queue: queue.map(summary),
    history: state.history.slice(0, 500).map(({ play, ...h }) => h),
    historyTotal: state.history.length,
  };
}

function reloadCss() {
  broadcast('css', { t: Date.now() });
}

function shutdown() {
  saver.flush();
  for (const c of clients.values()) c.res.end();
}

/** Wird bei jeder neuen Overlay-Verbindung aufgerufen (z.B. um den Widget-Zustand zu senden) */
function onConnect(fn) {
  connectHook = fn;
}

let historyLimit = () => cfg.HISTORY_MAX; // aus „Verlauf und Archiv“ (0 = unbegrenzt)
function setHistoryLimit(fn) {
  historyLimit = fn;
  const max = historyLimit();
  if (max > 0 && state.history.length > max) { state.history.length = max; saver.later(); }
}
/** Verlauf ohne Abspiel-Daten, neueste zuerst (offset/limit für „mehr laden“) */
const historyList = (offset = 0, limit = 500) => state.history.slice(offset, offset + limit).map(({ play, ...h }) => h);
const historyCount = () => state.history.length;
module.exports = {
  setHistoryLimit, historyList, historyCount,
  init, addClient, onConnect, broadcast, enqueue, finish, skip, clear, removeQueued, setPaused, replay, clearHistory,
  snapshot, reloadCss, shutdown, overlayCount, onState, publicState, setTargetCheck, setRebuild,
};
