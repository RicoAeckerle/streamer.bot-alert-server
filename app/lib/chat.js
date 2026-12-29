'use strict';
/*
 * Chat über den WebSocket-Server von Streamer.bot (Gaming-PC) -> an alle Overlays/Widgets.
 *
 * Der Alert-Server verbindet sich EINMAL mit Streamer.bot, abonniert die Twitch-Chat-Ereignisse,
 * bereitet die Nachrichten auf (Abzeichen, Emotes inkl. 7TV/BTTV/FFZ, GIFs) und verteilt sie per SSE.
 * Neue Browserquellen bekommen den Verlauf (letzte Nachrichten) sofort mit.
 *
 * Streamer.bot: Servers/Clients → WebSocket Server → Address 0.0.0.0 (oder LAN-IP), Port 8080, Auto Start.
 */
const crypto = require('crypto');
const path = require('path');
const cfg = require('./config');
const { HttpError, log, readJson, writeJsonAtomic } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'chat.json');
const HISTORY_MAX = 150;
const RAW_MAX = 8;
const WANTED = {
  Twitch: ['ChatMessage', 'ChatMessageDeleted', 'UserBanned', 'UserTimedOut', 'ChatCleared',
    // Chat-Ereignisse: Twitch-Meldungen, zu denen der Zuschauer eine eigene Nachricht schreiben kann
    'WatchStreak', 'Sub', 'ReSub', 'Announcement', 'BitsBadgeTier', 'RewardRedemption'],
};
/** Streamer.bot-Ereignis -> Art des Chat-Ereignisses (Schlüssel für die Einstellungen im Chat-Widget) */
const EVENT_KIND = {
  'Twitch.WatchStreak': 'serie', 'Twitch.Sub': 'abo', 'Twitch.ReSub': 'resub', 'Twitch.Announcement': 'ankuendigung',
  'Twitch.BitsBadgeTier': 'bits', 'Twitch.RewardRedemption': 'belohnung',
};
const MERGE_MS = 2500; // Kanalpunkte mit Text: so lange auf die passende Chat-Nachricht bzw. Einlösung warten

let settings = {
  version: 1, enabled: false, host: '', port: 8080, endpoint: '/', password: '', twitchUserId: '',
  emotes7tv: true, emotesBttv: true, emotesFfz: true,
  chatEnabled: true, // Chat verwenden (abonniert die Chat-Ereignisse)
  selected: [], // von Hand ausgewählte Ereignisse ("Twitch.Follow" …) – werden gespeichert, sonst nichts
  sources: null, // erlaubte Quellen ("Twitch", "YouTube" …); alles andere wird vollständig ignoriert (null = noch nicht festgelegt)
};
/** Ereignisse, die der Chat braucht */
const CHAT_EVENTS = WANTED.Twitch.map((e) => `Twitch.${e}`);
// Verbraucher (Webansichten, Alerts per WebSocket …): name -> { events: [...], handler(type, data, flat) }
const consumers = new Map();
let hooks = { record: () => ({}), available: () => {}, unused: () => {}, seen: () => {} };
let broadcast = () => {};
let ws = null;
let reconnectTimer = null;
let backoff = 2000;
let reqSeq = 0;
const pending = new Map();
const status = { state: 'aus', error: '', since: Date.now(), sb: null, subscribed: [], lastMessageAt: null, messages: 0, broadcaster: null };
let history = [];
let raw = [];
let available = null; // Ereignisse, die Streamer.bot anbietet (GetEvents)
// Emotes von Drittanbietern: Name -> { url, urlStatic, animated, provider }
const thirdParty = { '7tv': new Map(), bttv: new Map(), ffz: new Map() };
const emoteInfo = { loadedAt: null, counts: {}, errors: {} };
let emoteTimer = null;

// ------------------------------------------------------------ Einstellungen
function init(broadcastFn, hookFns = {}) {
  broadcast = broadcastFn || broadcast;
  hooks = { ...hooks, ...hookFns };
  settings = { ...settings, ...readJson(FILE, {}) };
  if (settings.enabled && settings.host) connect();
  else setStatus('aus');
}
function publicSettings() {
  const { password, ...rest } = settings;
  return { ...rest, hasPassword: !!password };
}
/** Wer braucht welches Ereignis? { "Twitch.ChatMessage": ["Chat"], … } */
/** Wird diese Ereignisart von einem Alert, Widget oder Overlay verwendet? */
const activeUse = (type) => ['alerts', 'widgets'].some((n) => consumers.has(n) && consumers.get(n).events.includes(type));
/** Ereignisse zur Auswahl hinzufügen (z.B. „Typische Alert-Ereignisse anhaken“) */
function selectTypes(types) {
  const add = (Array.isArray(types) ? types : []).map(String).filter((t) => /^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(t));
  const before = settings.selected.length;
  settings.selected = [...new Set([...settings.selected, ...add])];
  if (settings.selected.length !== before) { writeJsonAtomic(FILE, settings); resubscribe(); }
  return settings.selected;
}
function requiredBy() {
  const out = {};
  const add = (t, who) => { (out[t] = out[t] || []).push(who); };
  if (settings.chatEnabled) CHAT_EVENTS.forEach((t) => add(t, 'Chat'));
  for (const [name, c] of consumers) c.events.forEach((t) => ((c.labels && c.labels[t]) || [c.label || name]).forEach((w) => add(t, w)));
  return out;
}
const srcOf = (t) => String(t).split('.')[0];
/**
 * „Weiche“ Ereignisse (z.B. Spendendienste, YouTube, Kick in der Ereignisliste): abonniert, wenn die Quelle erlaubt ist –
 * sie erzwingen die Quelle aber nicht. Hier: Ereignisse, die ausschließlich weich gebraucht werden
 */
function softOnly() {
  const soft = new Set();
  const hard = new Set(settings.chatEnabled ? CHAT_EVENTS : []);
  for (const c of consumers.values()) for (const t of c.events) (c.soft && c.soft.has(t) ? soft : hard).add(t);
  return new Set([...soft].filter((t) => !hard.has(t)));
}
/** Quellen, die gebraucht werden (nicht abwählbar): { Twitch: ["Chat", …] } */
function requiredSources() {
  const out = {};
  const soft = softOnly();
  for (const [t, who] of Object.entries(requiredBy())) {
    if (soft.has(t)) continue;
    const s = srcOf(t);
    out[s] = [...new Set([...(out[s] || []), ...who])];
  }
  return out;
}
/** Erlaubte Quellen = angehakt + benötigt */
function enabledSources() {
  return new Set([...(settings.sources || []), ...Object.keys(requiredSources())]);
}
const sourceEnabled = (src) => enabledSources().has(src);
/** Alle zu abonnierenden Ereignisse: ausgewählt (nur erlaubte Quellen) + benötigt */
const wantedSet = () => {
  const en = enabledSources();
  const soft = softOnly();
  return new Set([...settings.selected.filter((t) => en.has(srcOf(t))), ...Object.keys(requiredBy()).filter((t) => !soft.has(t) || en.has(srcOf(t)))]);
};
/** Beim ersten Start mit Quellen-Auswahl: nur, was benutzt wird (Neuinstallation: Twitch) */
function initSources(fresh) {
  if (Array.isArray(settings.sources)) return;
  const used = [...new Set([...settings.selected, ...Object.keys(requiredBy())].map(srcOf))];
  settings.sources = fresh || !used.length ? ['Twitch'] : used;
  writeJsonAtomic(FILE, settings);
  log(`Streamer.bot: erlaubte Quellen ${settings.sources.join(', ')}`);
}
function adminState() {
  return {
    settings: publicSettings(), status: { ...status }, raw: raw.slice().reverse(),
    available, requiredBy: requiredBy(), sources: settings.sources || [], requiredSources: requiredSources(),
    emotes: { ...emoteInfo, counts: Object.fromEntries(Object.entries(thirdParty).map(([k, m]) => [k, m.size])) },
    history: history.length,
  };
}
function saveSettings(input = {}) {
  const s = { ...settings };
  if ('enabled' in input) s.enabled = !!input.enabled;
  if ('host' in input) s.host = String(input.host || '').trim().replace(/^wss?:\/\//i, '').replace(/[/:].*$/, '').slice(0, 200);
  if ('port' in input) {
    const p = parseInt(input.port, 10);
    s.port = p > 0 && p < 65536 ? p : 8080;
  }
  if ('endpoint' in input) s.endpoint = `/${String(input.endpoint || '').trim().replace(/^\/+/, '')}`.slice(0, 100);
  if ('password' in input && input.password !== undefined && input.password !== null && input.password !== '__unverändert__') s.password = String(input.password).slice(0, 200);
  if ('twitchUserId' in input) s.twitchUserId = String(input.twitchUserId || '').replace(/\D/g, '').slice(0, 20);
  for (const k of ['emotes7tv', 'emotesBttv', 'emotesFfz', 'chatEnabled']) if (k in input) s[k] = !!input[k];
  if (Array.isArray(input.sources)) s.sources = [...new Set(input.sources.map(String).filter((x) => /^[A-Za-z0-9]+$/.test(x)))].slice(0, 100);
  if (Array.isArray(input.selected)) s.selected = [...new Set(input.selected.map(String).filter((t) => /^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(t)))].slice(0, 500);
  const reconnect = ['enabled', 'host', 'port', 'endpoint', 'password'].some((k) => s[k] !== settings[k]);
  settings = s;
  writeJsonAtomic(FILE, settings);
  if (reconnect) {
    disconnect();
    if (settings.enabled && settings.host) connect();
    else setStatus('aus');
  } else resubscribe();
  return adminState();
}

function setStatus(state, error = '') {
  if (status.state !== state || status.error !== error) {
    status.state = state;
    status.error = error;
    status.since = Date.now();
    broadcast('chat-status', { state, error });
  }
}

// ------------------------------------------------------------ WebSocket zu Streamer.bot
function url() {
  return `ws://${settings.host}:${settings.port}${settings.endpoint || '/'}`;
}

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function request(req, extra = {}, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const id = `as-${++reqSeq}`;
    const t = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Keine Antwort auf ${req}`));
    }, timeout);
    pending.set(id, (msg) => {
      clearTimeout(t);
      resolve(msg);
    });
    send({ request: req, id, ...extra });
  });
}

function connect() {
  clearTimeout(reconnectTimer);
  if (typeof WebSocket !== 'function') {
    setStatus('fehler', 'Diese Node-Version hat keinen WebSocket-Client (Node 22 nötig)');
    return;
  }
  setStatus('verbinde');
  let sock;
  try {
    sock = new WebSocket(url());
  } catch (e) {
    setStatus('fehler', `Ungültige Adresse: ${e.message}`);
    return;
  }
  ws = sock;
  // Neuer Versuch – genau einmal pro Socket (Node meldet bei "nicht erreichbar" oft nur "error", kein "close")
  const retry = (msg) => {
    if (sock.__retry) return;
    sock.__retry = true;
    if (helloTimer) clearTimeout(helloTimer);
    try { sock.close(); } catch { /* egal */ }
    if (ws !== sock) return; // inzwischen ersetzt (z.B. neue Einstellungen)
    ws = null;
    for (const cb of pending.values()) cb({ status: 'error', error: 'Verbindung getrennt' });
    pending.clear();
    if (!settings.enabled) return setStatus('aus');
    if (status.state !== 'fehler' || !msg) setStatus('getrennt', msg || `Verbindung zu ${settings.host}:${settings.port} getrennt – neuer Versuch …`);
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, backoff);
    backoff = Math.min(backoff * 2, 30000);
  };
  let helloTimer = setTimeout(() => {
    if (ws === sock && status.state === 'verbinde') {
      setStatus('fehler', 'Keine Begrüßung von Streamer.bot – ist das wirklich der Streamer.bot-WebSocket-Server?');
      retry();
    }
  }, 8000);
  sock.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
    if (msg.id && pending.has(msg.id)) {
      const cb = pending.get(msg.id);
      pending.delete(msg.id);
      cb(msg);
      return;
    }
    if (msg.request === 'Hello') {
      clearTimeout(helloTimer);
      helloTimer = null;
      onHello(msg).catch((e) => {
        setStatus('fehler', e.message);
        retry(e.message);
      });
      return;
    }
    if (msg.event && msg.data) onEvent(msg);
  });
  sock.addEventListener('close', () => retry(status.state === 'fehler' ? status.error : ''));
  sock.addEventListener('error', () => {
    retry(status.state === 'verbinde'
      ? `${settings.host}:${settings.port} nicht erreichbar – läuft der WebSocket-Server in Streamer.bot (Adresse 0.0.0.0, Port ${settings.port})? Neuer Versuch …`
      : '');
  });
}

function disconnect() {
  clearTimeout(reconnectTimer);
  clearInterval(emoteTimer);
  emoteTimer = null;
  const s = ws;
  ws = null;
  if (s) try { s.close(); } catch { /* egal */ }
}

async function onHello(hello) {
  status.sb = hello.info ? { name: hello.info.instanceName || '', version: hello.info.version || '', os: hello.info.os || '' } : null;
  if (hello.authentication && hello.authentication.challenge) {
    if (!settings.password) throw new Error('Streamer.bot verlangt ein Passwort (WebSocket-Server → Authentifizierung) – bitte in der Verwaltung eintragen');
    const { salt, challenge } = hello.authentication;
    const secret = crypto.createHash('sha256').update(settings.password + salt).digest('base64');
    const auth = crypto.createHash('sha256').update(secret + challenge).digest('base64');
    const r = await request('Authenticate', { authentication: auth });
    if (r.status !== 'ok') throw new Error('Passwort falsch – Streamer.bot hat die Anmeldung abgelehnt');
  }
  // Nur Ereignisse abonnieren, die diese Streamer.bot-Version kennt
  try {
    const avail = await request('GetEvents');
    if (avail && avail.events) {
      available = avail.events;
      try { hooks.available(available); } catch (e) { log(`Ereignisliste: ${e.message}`); }
    }
  } catch { /* ältere Version: einfach versuchen */ }
  const events = grouped(wantedSet());
  const sub = Object.keys(events).length ? await request('Subscribe', { events }) : { status: 'ok' };
  if (sub.status && sub.status !== 'ok') throw new Error(`Abonnieren fehlgeschlagen: ${sub.error || sub.status}`);
  status.subscribed = Object.entries(events).flatMap(([src, l]) => l.map((e) => `${src}.${e}`));
  try {
    const b = await request('GetBroadcaster');
    const tw = b && b.platforms && b.platforms.twitch;
    if (tw) status.broadcaster = { name: tw.broadcastUserName || tw.broadcastUser || '', id: String(tw.broadcastUserId || '') };
  } catch { /* optional */ }
  backoff = 2000;
  setStatus('verbunden');
  log(`Chat: verbunden mit Streamer.bot ${status.sb ? status.sb.version : ''} (${settings.host}:${settings.port})`);
  loadThirdPartyEmotes();
  clearInterval(emoteTimer);
  emoteTimer = setInterval(loadThirdPartyEmotes, 30 * 60 * 1000);
}

// ------------------------------------------------------------ Ereignisse
function remember(msg) {
  const copy = JSON.stringify(msg);
  raw.push({ at: Date.now(), type: `${msg.event.source}.${msg.event.type}`, json: copy.length > 20000 ? copy.slice(0, 20000) + '…' : copy });
  if (raw.length > RAW_MAX) raw.shift();
}

/** { Twitch: ["Follow", …], … } – nur, was Streamer.bot anbietet (falls bekannt) */
function grouped(set) {
  const out = {};
  for (const t of set) {
    const i = t.indexOf('.');
    const src = t.slice(0, i);
    const ev = t.slice(i + 1);
    if (available && !(available[src] || []).includes(ev)) continue;
    (out[src] = out[src] || []).push(ev);
  }
  return out;
}
/** Abos an die aktuelle Auswahl anpassen (ohne neu zu verbinden) */
let resubTimer = null;
function resubscribe() {
  clearTimeout(resubTimer);
  resubTimer = setTimeout(async () => {
    if (!ws || status.state !== 'verbunden') return; // beim nächsten Verbinden berücksichtigt
    const want = [...wantedSet()];
    const have = new Set(status.subscribed);
    const add = want.filter((t) => !have.has(t));
    const drop = [...have].filter((t) => !want.includes(t));
    try {
      if (add.length && Object.keys(grouped(add)).length) await request('Subscribe', { events: grouped(add) });
      if (drop.length) await request('UnSubscribe', { events: grouped(drop) });
      status.subscribed = Object.entries(grouped(want)).flatMap(([src, l]) => l.map((e) => `${src}.${e}`));
      if (add.length || drop.length) log(`Streamer.bot: Abos angepasst (+${add.length} / −${drop.length})`);
    } catch (e) {
      log(`Streamer.bot: Abos anpassen fehlgeschlagen (${e.message}) – verbinde neu`);
      disconnect();
      connect();
    }
  }, 200);
}
/** Verbraucher anmelden (events = ["Twitch.Follow", …]; leer = abmelden; soft = Set der Ereignisse, die ihre Quelle nicht erzwingen) */
function setConsumer(name, events, handler, label, labels, soft = null) {
  if (!events || !events.length) consumers.delete(name);
  else consumers.set(name, { events: [...new Set(events)], handler, label, labels, soft });
  resubscribe();
}

function onEvent(msg) {
  const type = `${msg.event.source}.${msg.event.type}`;
  remember(msg);
  const d = msg.data || {};
  if (!sourceEnabled(msg.event.source)) return; // Quelle nicht erlaubt: vollständig ignorieren
  // Zentral speichern (Ereignisspeicher + Bibliothek), dann an die Verbraucher
  let flat = {};
  if (wantedSet().has(type)) {
    try { flat = hooks.record(type, d) || {}; } catch (e) { log(`Ereignis ${type} speichern: ${e.message}`); }
  }
  for (const [name, c] of consumers) {
    if (!c.events.includes(type)) continue;
    try { c.handler(type, d, flat); } catch (e) { log(`Ereignis ${type} (${name}): ${e.message}`); }
  }
  try { hooks.seen(type); } catch (_) { /* egal */ }
  // Kein Alert, kein Widget und kein Overlay verwendet es -> „Neu von Streamer.bot“
  // (Chat und Ereignisliste der Webansichten zeigen es nur an – das zählt nicht als Zuordnung)
  if (!activeUse(type)) {
    try { hooks.unused(type, flat); } catch (e) { log(`Ereignis ${type} (neu): ${e.message}`); }
  }
  if (!settings.chatEnabled || !CHAT_EVENTS.includes(type)) return;
  if (type === 'Twitch.ChatMessage') {
    const m = normalize(d);
    if (m) onChatMessage(m, d);
  } else if (EVENT_KIND[type]) {
    const m = buildEvent(EVENT_KIND[type], d);
    if (!m) return;
    if (m.event.type === 'belohnung') onReward(m);
    else push(m);
  } else if (type === 'Twitch.ChatMessageDeleted') {
    const id = d.targetMessageId || d.messageId || d.msgId || (d.message && (d.message.msgId || d.message.id)) || d.id;
    if (id) remove({ ids: [String(id)] });
  } else if (type === 'Twitch.UserBanned' || type === 'Twitch.UserTimedOut') {
    const login = String(d.user_login || d.userLogin || d.userName || d.username || (d.user && (d.user.login || d.user.name)) || d.targetUser || '').toLowerCase();
    const uid = String(d.user_id || d.userId || (d.user && d.user.id) || '');
    if (login || uid) remove({ user: login, userId: uid });
  } else if (type === 'Twitch.ChatCleared') {
    remove({ all: true });
  }
}

// ------------------------------------------------------------ Kanalpunkte mit Text
// Twitch schickt die Einlösung und den Text zusätzlich als normale Chat-Nachricht – beide werden zu einer
// Nachricht mit Kopfzeile zusammengeführt (egal, was zuerst ankommt), damit nichts doppelt erscheint.
const pendingRewards = []; // { m, timer }
const pendingChats = []; // { m, timer }
const sameMsg = (a, b) => a.user.login === b.user.login && a.text.trim() === b.text.trim();
function onChatMessage(m, d) {
  if (m.flags.bits > 0) m.event = { type: 'cheer', vars: { name: m.user.name, bits: fmtNum(m.flags.bits) }, system: '', color: '' };
  const i = pendingRewards.findIndex((p) => sameMsg(p.m, m));
  if (i !== -1) {
    const [p] = pendingRewards.splice(i, 1);
    clearTimeout(p.timer);
    m.event = p.m.event;
    push(m);
    return;
  }
  const mm = d.message && typeof d.message === 'object' ? d.message : {};
  const isReward = !!first(d.isCustomReward, mm.isCustomReward, d.customRewardId, mm.customRewardId, d.rewardId, d.reward && typeof d.reward === 'object' ? true : undefined);
  if (isReward) {
    const item = { m, timer: null };
    item.timer = setTimeout(() => { pendingChats.splice(pendingChats.indexOf(item), 1); push(m); }, MERGE_MS);
    pendingChats.push(item);
    return;
  }
  push(m);
}
function onReward(m) {
  if (!m.text.trim()) return; // ohne Text erscheint bei Twitch nichts im Chat
  const i = pendingChats.findIndex((p) => sameMsg(p.m, m));
  if (i !== -1) {
    const [p] = pendingChats.splice(i, 1);
    clearTimeout(p.timer);
    p.m.event = m.event;
    push(p.m);
    return;
  }
  // Chat-Nachricht kam schon (ohne Kennzeichen) und steht im Verlauf -> nicht doppelt anzeigen
  if (history.some((x) => Date.now() - x.at < 15000 && sameMsg(x, m))) return;
  const item = { m, timer: null };
  item.timer = setTimeout(() => { pendingRewards.splice(pendingRewards.indexOf(item), 1); push(m); }, MERGE_MS);
  pendingRewards.push(item);
}

function push(m) {
  if (history.some((x) => x.id === m.id)) return; // doppelt zugestellt
  history.push(m);
  if (history.length > HISTORY_MAX) history.splice(0, history.length - HISTORY_MAX);
  status.lastMessageAt = Date.now();
  status.messages++;
  broadcast('chat', m);
}
function remove(what) {
  if (what.all) history = [];
  else history = history.filter((m) => !(
    (what.ids && what.ids.includes(m.id))
    || (what.user && m.user.login === what.user)
    || (what.userId && m.user.id === what.userId)));
  broadcast('chat-delete', what);
}

// ------------------------------------------------------------ Aufbereitung
const BADGE_GROUP = {
  broadcaster: 'broadcaster', moderator: 'mod', vip: 'vip', subscriber: 'sub', founder: 'sub',
};
const ROLE_NAME = { 4: 'broadcaster', 3: 'mod', 2: 'vip' };
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const GIF_HOST = /(^|\.)(giphy\.com|tenor\.com|klipy\.com|imgur\.com|7tv\.app|betterttv\.net|frankerfacez\.com)$/i;
const IMG_EXT = /\.(gif|webp|png|jpe?g|avif)(\?|#|$)/i;

const first = (...v) => v.find((x) => x !== undefined && x !== null && x !== '');
function twitchStatic(u) {
  return typeof u === 'string' ? u.replace('/default/', '/static/') : u;
}

/**
 * Sucht in beliebigen Daten nach Bild-/GIF-Adressen (für Twitch-GIFs, deren Format noch nicht feststeht):
 * Adressen unter Schlüsseln wie gif, image, media, sticker, attachment – in jeder Tiefe.
 */
const MEDIA_KEY = /gif|image|media|sticker|attachment/i;
const MEDIA_URL = /^(https?:\/\/|data:image\/)/i;
const MEDIA_SKIP = /^(emotes?|badges?|cheerEmotes|parts|profileImageUrl|user)$/i;
function findMedia(obj, out = [], depth = 0, hint = false) {
  if (!obj || depth > 6 || out.length > 5) return out;
  if (Array.isArray(obj)) {
    obj.forEach((x) => findMedia(x, out, depth + 1, hint));
    return out;
  }
  if (typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (MEDIA_SKIP.test(k)) continue;
    const h = hint || MEDIA_KEY.test(k);
    if (typeof v === 'string') {
      if (h && MEDIA_URL.test(v) && !/\.(mp3|ogg|wav)(\?|$)/i.test(v)) out.push(v);
    } else if (v && typeof v === 'object') findMedia(v, out, depth + 1, h);
  }
  return out;
}

function normalize(d) {
  const m = d.message && typeof d.message === 'object' ? d.message : {};
  const u = d.user && typeof d.user === 'object' ? d.user : {};
  const text = String(first(m.message, m.text, typeof d.message === 'string' ? d.message : undefined, d.text, '') || '');
  const login = String(first(m.username, u.login, u.name, d.userName, d.user_login, '') || '').toLowerCase();
  const name = String(first(m.displayName, u.display_name, u.displayName, u.name, d.displayName, login) || login);
  if (!text && !login) return null;
  const badgesRaw = first(m.badges, u.badges, d.badges, []) || [];
  const badges = (Array.isArray(badgesRaw) ? badgesRaw : []).map((b) => {
    const nameB = String(first(b.name, b.setId, b.set_id, b.id, '') || '').toLowerCase();
    return {
      name: nameB, version: String(first(b.version, b.info, '') || ''),
      url: first(b.imageUrl, b.image_url, b.url, b.image_url_2x, ''),
      group: BADGE_GROUP[nameB] || 'other',
    };
  }).filter((b) => b.url);
  const role = Number(first(m.role, u.role, d.role, 0)) || 0;
  const roles = {
    broadcaster: role === 4 || badges.some((b) => b.name === 'broadcaster'),
    mod: role === 3 || badges.some((b) => b.name === 'moderator'),
    vip: role === 2 || badges.some((b) => b.name === 'vip'),
    sub: !!first(m.subscriber, u.subscribed, u.subscriber, d.isSubscribed, false) || badges.some((b) => b.group === 'sub'),
  };
  // Kanal-ID für 7TV/BTTV/FFZ: neuere Streamer.bot-Versionen schicken "broadcaster" mit, sonst vom Broadcaster selbst
  if (!status.broadcaster) {
    const bc = d.broadcaster && typeof d.broadcaster === 'object' ? d.broadcaster : null;
    const bid = String((bc && bc.id) || (roles.broadcaster ? first(m.userId, u.id, d.userId, '') : '') || '');
    if (bid) {
      status.broadcaster = { name: (bc && (bc.name || bc.login)) || name, id: bid };
      loadThirdPartyEmotes();
    }
  }
  // Emotes: von Streamer.bot (Twitch, ggf. schon Drittanbieter) nach Namen
  const emoteMap = new Map();
  const emotesRaw = first(m.emotes, d.emotes, []) || [];
  // Cheermotes ("Cheer100") von Streamer.bot als Bild – wie bei Twitch
  const cheerRaw = first(m.cheerEmotes, d.cheerEmotes, []) || [];
  const cheers = (Array.isArray(cheerRaw) ? cheerRaw : []).map((e) => {
    const nm = first(e.name, e.text, e.code);
    const bits = Number(first(e.bits, 0)) || 0;
    return nm ? { ...e, name: bits && !new RegExp(`${bits}$`).test(nm) ? `${nm}${bits}` : nm } : null;
  }).filter(Boolean);
  for (const e of [...(Array.isArray(emotesRaw) ? emotesRaw : []), ...cheers]) {
    const nm = first(e.name, e.text, e.code);
    const url = first(e.imageUrl, e.image_url, e.url);
    if (!nm || !url) continue;
    const provider = String(first(e.type, e.provider, 'twitch')).toLowerCase().replace('seventv', '7tv');
    emoteMap.set(String(nm), {
      url, urlStatic: provider === 'twitch' ? twitchStatic(url) : url, provider: provider === 'twitch' ? 'twitch' : provider, animated: /animated/.test(url),
    });
  }
  // Teile von Streamer.bot (neuere Versionen): GIFs/Sticker (z.B. Twitch-GIFs von T2/T3-Subs) und Emotes
  const gifs = [];
  const sbParts = first(d.parts, m.parts, []) || [];
  for (const p of Array.isArray(sbParts) ? sbParts : []) {
    if (!p || typeof p !== 'object') continue;
    const type = String(p.type || '').toLowerCase();
    const url = first(p.url, p.imageUrl, p.image_url, p.src);
    if (['gif', 'image', 'sticker', 'media'].includes(type) && typeof url === 'string' && MEDIA_URL.test(url)) gifs.push(url);
    if (type === 'emote' && url && first(p.text, p.name)) {
      const provider = String(first(p.provider, p.source, 'twitch')).toLowerCase().replace('seventv', '7tv');
      emoteMap.set(String(first(p.text, p.name)), { url, urlStatic: provider === 'twitch' ? twitchStatic(url) : url, provider, animated: /animated/.test(url) });
    }
  }
  // Sonst irgendwo in den Daten (ältere/andere Formate)
  if (!gifs.length) gifs.push(...findMedia(d));
  // Text in Teile zerlegen: Wörter -> Emote (Streamer.bot, sonst Drittanbieter), Links -> GIF
  const parts = [];
  const pushText = (t) => {
    if (!t) return;
    const last = parts[parts.length - 1];
    if (last && last.t === 'text') last.v += t;
    else parts.push({ t: 'text', v: t });
  };
  for (const token of text.split(/(\s+)/)) {
    if (!token) continue;
    if (/^\s+$/.test(token)) { pushText(token); continue; }
    const e = emoteMap.get(token) || thirdParty['7tv'].get(token) || thirdParty.bttv.get(token) || thirdParty.ffz.get(token);
    if (e) { parts.push({ t: 'emote', name: token, url: e.url, urlStatic: e.urlStatic || e.url, provider: e.provider, animated: !!e.animated }); continue; }
    if (/^https?:\/\//i.test(token)) {
      let host = '';
      try { host = new URL(token).hostname; } catch { /* kein Link */ }
      if (IMG_EXT.test(token) || GIF_HOST.test(host)) {
        parts.push({ t: 'link', v: token, image: true });
        continue;
      }
      parts.push({ t: 'link', v: token });
      continue;
    }
    pushText(token);
  }
  return {
    id: String(first(m.msgId, m.id, d.messageId, d.msgId, d.id, crypto.randomBytes(6).toString('hex'))),
    at: Date.now(),
    user: {
      id: String(first(m.userId, u.id, d.userId, '') || ''), login, name,
      color: String(first(m.color, u.color, d.color, '') || ''),
      roles, badges,
    },
    text,
    parts,
    gifs: [...new Set(gifs)].slice(0, 3),
    flags: {
      first: !!first(m.firstMessage, d.meta && d.meta.firstMessage, d.isFirst, d.firstMessage, false),
      highlighted: !!first(m.isHighlighted, d.meta && d.meta.isHighlighted, d.isHighlighted, false),
      me: !!first(m.isMe, d.meta && d.meta.isMe, d.isMe, false),
      reply: !!first(m.isReply, d.isReply, false),
      bits: Number(first(m.bits, d.bits, 0)) || 0,
      tier: String(first(m.subscriptionTier, u.subscriptionTier, d.subscriptionTier, '') || ''),
    },
  };
}

// ------------------------------------------------------------ Chat-Ereignisse (Serie, Abo, Ankündigung …)
const num = (...v) => {
  for (const x of v) {
    const n = Number(x);
    if (x !== undefined && x !== null && x !== '' && Number.isFinite(n)) return n;
  }
  return null;
};
/** Abo-Stufe lesbar: "Prime", "Stufe 1" … */
function tierName(d) {
  const u = d.user && typeof d.user === 'object' ? d.user : {};
  const v = first(d.subTier, d.tier, d.sub_tier, d.subPlan, d.plan, d.subscriptionTier, u.subscriptionTier, '');
  const str = String(v).toLowerCase();
  if (d.isPrime === true || d.prime === true || /prime/.test(str) || str === '0') return 'Prime';
  const n = Number((str.match(/\d+/) || [])[0]);
  if (!n) return '';
  return `Stufe ${n >= 1000 ? Math.round(n / 1000) : n}`;
}
const fmtNum = (n) => (n === null ? '' : Number(n).toLocaleString('de-DE'));
/**
 * Baut aus einem Streamer.bot-Ereignis eine Chat-Nachricht mit event = { type, vars, system, color }.
 * Die Kopfzeile (deutscher Text) setzt das Chat-Widget aus seinen Einstellungen zusammen.
 */
function buildEvent(kind, d) {
  const src = { ...d };
  // Kanalpunkte: Felder der Einlösung auf das Nachrichtenformat abbilden
  if (kind === 'belohnung') {
    src.userName = first(d.user_login, d.userLogin, d.userName);
    src.displayName = first(d.user_name, d.displayName, d.userName);
    src.userId = first(d.user_id, d.userId);
    src.message = String(first(d.user_input, d.userInput, d.rawInput, typeof d.message === 'string' ? d.message : undefined, '') || '');
    src.id = first(d.id, d.redemptionId);
  }
  // Nachrichtentext steckt je nach Version in message, text, chatMessage, userMessage …
  if (kind !== 'belohnung' && typeof src.message !== 'object' && !src.text) {
    src.message = String(first(typeof d.message === 'string' ? d.message : undefined, d.chatMessage, d.userMessage, d.messageText, '') || '');
  }
  if (kind === 'ankuendigung') delete src.color; // Farbe der Ankündigung, nicht die des Namens
  const m = normalize(src);
  if (!m || !m.user.login) return null;
  const reward = d.reward && typeof d.reward === 'object' ? d.reward : {};
  const vars = { name: m.user.name };
  if (kind === 'serie') {
    vars.anzahl = fmtNum(num(d.watchStreak, d.streak, d.value, d.milestoneValue, d.count, d.consecutiveStreams));
    vars.punkte = fmtNum(num(d.channelPointsAwarded, d.copoReward, d.pointsAwarded, d.points));
  } else if (kind === 'abo' || kind === 'resub') {
    vars.stufe = tierName(d);
    vars.monate = fmtNum(num(d.cumulativeMonths, d.cumulative, d.totalMonths, d.months, kind === 'abo' ? d.multiMonthDuration : undefined));
    const shared = first(d.shareStreak, d.streakShared, true) !== false;
    vars.serie = shared ? fmtNum(num(d.streakMonths, d.monthStreak, d.streak)) : '';
  } else if (kind === 'bits') {
    const t = num(d.threshold, d.badgeTier, d.tier, d.bitsBadgeTier, d.bits);
    vars.stufe = t === null ? '' : t >= 1000 && t % 1000 === 0 ? `${t / 1000}K` : fmtNum(t);
  } else if (kind === 'belohnung') {
    vars.belohnung = String(first(reward.title, reward.name, d.rewardName, d.title, '') || '');
    vars.kosten = fmtNum(num(reward.cost, d.rewardCost, d.cost));
  }
  m.event = {
    type: kind,
    vars,
    system: String(first(d.systemMessage, d.systemMsg, d.system_message, '') || '').slice(0, 300),
    color: kind === 'ankuendigung' ? String(first(d.color, d.announceColor, d.announcementColor, '') || '').toUpperCase() : '',
  };
  if (!d.messageId && !d.msgId && !(d.message && d.message.msgId) && !src.id) m.id = `ev-${crypto.randomBytes(6).toString('hex')}`;
  return m;
}

// ------------------------------------------------------------ 7TV / BTTV / FFZ (vom Server geladen)
async function getJson(u) {
  const r = await fetch(u, { headers: { 'User-Agent': 'streamerbot-alert-server' }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
const https = (u) => (String(u).startsWith('//') ? `https:${u}` : u);

async function load7tv(id) {
  const map = new Map();
  const add = (list) => {
    for (const e of list || []) {
      const host = e.data && e.data.host;
      if (!host || !host.url) continue;
      const files = (host.files || []).map((f) => f.name);
      const pick = (want) => files.find((f) => f === want) || null;
      const anim = pick('2x.webp') || pick('2x.gif') || files[0];
      const stat = pick('2x_static.webp') || pick('2x.png') || anim;
      map.set(e.name, { url: `${https(host.url)}/${anim}`, urlStatic: `${https(host.url)}/${stat}`, provider: '7tv', animated: !!(e.data && e.data.animated) });
    }
  };
  const g = await getJson('https://7tv.io/v3/emote-sets/global');
  add(g && g.emotes);
  if (id) {
    const c = await getJson(`https://7tv.io/v3/users/twitch/${id}`);
    add(c && c.emote_set && c.emote_set.emotes);
  }
  return map;
}
async function loadBttv(id) {
  const map = new Map();
  const add = (list) => {
    for (const e of list || []) {
      map.set(e.code, {
        url: `https://cdn.betterttv.net/emote/${e.id}/2x.webp`,
        urlStatic: `https://cdn.betterttv.net/emote/${e.id}/static/2x.webp`,
        provider: 'bttv', animated: !!e.animated || e.imageType === 'gif',
      });
    }
  };
  add(await getJson('https://api.betterttv.net/3/cached/emotes/global'));
  if (id) {
    const c = await getJson(`https://api.betterttv.net/3/cached/users/twitch/${id}`);
    if (c) { add(c.channelEmotes); add(c.sharedEmotes); }
  }
  return map;
}
async function loadFfz(id) {
  const map = new Map();
  const addSets = (sets) => {
    for (const set of Object.values(sets || {})) {
      for (const e of set.emoticons || []) {
        const urls = e.animated || e.urls || {};
        const u = https(urls['2'] || urls['1'] || '');
        const s = https((e.urls || {})['2'] || (e.urls || {})['1'] || u);
        if (u) map.set(e.name, { url: u, urlStatic: s, provider: 'ffz', animated: !!e.animated });
      }
    }
  };
  const g = await getJson('https://api.frankerfacez.com/v1/set/global');
  if (g) addSets(Object.fromEntries((g.default_sets || []).map((n) => [n, g.sets[n]])));
  if (id) {
    const c = await getJson(`https://api.frankerfacez.com/v1/room/id/${id}`);
    if (c) addSets(c.sets);
  }
  return map;
}

let loadingEmotes = false;
async function loadThirdPartyEmotes() {
  if (loadingEmotes) return;
  loadingEmotes = true;
  const id = settings.twitchUserId || (status.broadcaster && status.broadcaster.id) || '';
  const jobs = [['7tv', settings.emotes7tv, load7tv], ['bttv', settings.emotesBttv, loadBttv], ['ffz', settings.emotesFfz, loadFfz]];
  for (const [key, on, fn] of jobs) {
    if (!on) {
      thirdParty[key] = new Map();
      delete emoteInfo.errors[key];
      continue;
    }
    try {
      thirdParty[key] = await fn(id);
      delete emoteInfo.errors[key];
    } catch (e) {
      emoteInfo.errors[key] = e.message;
    }
  }
  emoteInfo.loadedAt = Date.now();
  emoteInfo.channelId = id || null;
  loadingEmotes = false;
  log(`Chat-Emotes geladen: 7TV ${thirdParty['7tv'].size}, BTTV ${thirdParty.bttv.size}, FFZ ${thirdParty.ffz.size}${id ? '' : ' (nur globale – Kanal-ID noch unbekannt)'}`);
}

// ------------------------------------------------------------ Test & Verlauf
/** Testnachricht aus der Verwaltung (ohne Streamer.bot) */
/** Beispieldaten für Test-Ereignisse (Format wie von Streamer.bot) */
const TEST_EVENTS = {
  serie: { watchStreak: 5, channelPointsAwarded: 450, systemMessage: '{u} watched 5 consecutive streams this month and sparked a watch streak!' },
  abo: { subTier: 1000, systemMessage: '{u} subscribed at Tier 1.' },
  resub: { subTier: 1000, cumulativeMonths: 12, streakMonths: 5, shareStreak: true, systemMessage: "{u} subscribed at Tier 1. They've subscribed for 12 months, currently on a 5 month streak!" },
  ankuendigung: { color: 'PURPLE' },
  bits: { threshold: 1000, systemMessage: 'bits badge tier notification' },
  belohnung: { reward: { title: 'Lied wünschen', cost: 500 } },
};
function testMessage({ user = 'TestUser', text = 'Hallo Chat! Kappa PogChamp', role = '', gif = '', preview = false, event = '' } = {}) {
  if (TEST_EVENTS[event] || event === 'cheer') {
    const login = String(user).toLowerCase();
    let m;
    if (event === 'cheer') {
      m = testMessage({ user, text: `Cheer100 ${text}`.trim(), role, preview: true });
      m.flags.bits = 100;
      m.event = { type: 'cheer', vars: { name: m.user.name, bits: '100' }, system: '', color: '' };
    } else {
      const ex = TEST_EVENTS[event];
      const d = {
        ...ex, systemMessage: ex.systemMessage ? ex.systemMessage.replace('{u}', user) : undefined,
        userName: login, displayName: String(user), userId: '0', role: role === 'mod' ? 3 : role === 'vip' ? 2 : role === 'broadcaster' ? 4 : 1,
        message: String(text).slice(0, 500), color: event === 'ankuendigung' ? ex.color : '#9146FF',
      };
      if (event === 'belohnung') Object.assign(d, { user_login: login, user_name: String(user), user_input: d.message });
      m = buildEvent(event, d);
    }
    if (m && !preview) push(m);
    return m;
  }
  const d = {
    message: {
      msgId: `test-${crypto.randomBytes(4).toString('hex')}`, userId: '0', username: String(user).toLowerCase(), displayName: String(user),
      message: String(text).slice(0, 500), color: '#9146FF', role: role === 'mod' ? 3 : role === 'vip' ? 2 : role === 'broadcaster' ? 4 : 1,
      subscriber: role === 'sub',
      badges: [
        role === 'mod' && { name: 'moderator', version: '1', imageUrl: 'https://static-cdn.jtvnw.net/badges/v1/3267646d-33f0-4b17-b3df-f923a41db1d0/2' },
        role === 'vip' && { name: 'vip', version: '1', imageUrl: 'https://static-cdn.jtvnw.net/badges/v1/b817aba4-fad8-49e2-b88a-7cc744dfa6ec/2' },
        role === 'broadcaster' && { name: 'broadcaster', version: '1', imageUrl: 'https://static-cdn.jtvnw.net/badges/v1/5527c58c-fb7d-422d-b71b-f309dcb85cc1/2' },
      ].filter(Boolean),
      emotes: [
        { type: 'Twitch', name: 'Kappa', imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0' },
        { type: 'Twitch', name: 'PogChamp', imageUrl: 'https://static-cdn.jtvnw.net/emoticons/v2/305954156/default/dark/2.0' },
      ],
      firstMessage: false,
    },
    ...(gif ? { gif: { url: gif } } : {}),
  };
  const m = normalize(d);
  if (!preview) push(m); // preview: nur für die Vorschau in der Verwaltung, nicht an OBS
  return m;
}
/** Streamer.bot-Aktionen (für Knöpfe der Webansichten) */
async function getActions() {
  if (!ws || status.state !== 'verbunden') throw new HttpError(503, 'Keine Verbindung zu Streamer.bot (Verwaltung → Chat)');
  const r = await request('GetActions');
  return (r.actions || []).map((a) => ({ id: String(a.id || ''), name: String(a.name || ''), group: String(a.group || ''), enabled: a.enabled !== false }))
    .sort((a, b) => (a.group + a.name).localeCompare(b.group + b.name, 'de'));
}
/** Anfrage an Streamer.bot (Konsole): Status, Credits */
async function sbRequest(req, extraFields = {}) {
  if (!ws || status.state !== 'verbunden') throw new HttpError(503, 'Keine Verbindung zu Streamer.bot');
  const r = await request(req, extraFields, 10000);
  if (r.status && r.status !== 'ok') throw new HttpError(502, `Streamer.bot: ${r.error || r.status}`);
  const { id, status: st, ...rest } = r;
  return rest;
}
let lastCredits = null;
async function credits(op = 'get') {
  const req = op === 'test' ? 'TestCredits' : op === 'clear' ? 'ClearCredits' : 'GetCredits';
  const r = await sbRequest(req);
  if (op === 'clear') lastCredits = { at: Date.now(), credits: {} };
  else lastCredits = { at: Date.now(), credits: r.credits || r };
  return lastCredits;
}
/** Für Widgets: zuletzt geholte Credits (bei Verbindung frisch geholt) */
async function creditsForWidgets() {
  if (ws && status.state === 'verbunden') {
    try { return await credits('get'); } catch { /* fallback */ }
  }
  return lastCredits || { at: null, credits: {} };
}
async function doAction(id, name, args = {}) {
  if (!ws || status.state !== 'verbunden') throw new HttpError(503, 'Keine Verbindung zu Streamer.bot');
  const action = id ? { id } : { name };
  const r = await request('DoAction', { action, args });
  if (r.status && r.status !== 'ok') throw new HttpError(502, `Streamer.bot: ${r.error || r.status}`);
  return true;
}

const getHistory = (limit = 50) => history.slice(-Math.max(1, Math.min(HISTORY_MAX, limit)));
const clearHistory = () => remove({ all: true });

module.exports = {
  init, adminState, saveSettings, testMessage, getHistory, clearHistory, normalize, buildEvent, loadThirdPartyEmotes, TEST_EVENTS,
  setConsumer, getActions, doAction, getSelected: () => settings.selected, sourceEnabled, initSources, sbRequest, credits, creditsForWidgets, CHAT_EVENTS,
  requiredBy, selectTypes, activeUse,
  get status() { return { ...status }; },
};
