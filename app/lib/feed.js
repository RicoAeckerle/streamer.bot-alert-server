'use strict';
/*
 * Ereignisliste und Twitch-Infos für die Webansichten (nur aktiv, wenn Webansichten eingeschaltet sind).
 * Quelle: Streamer.bot-Ereignisse (über die Chat-Verbindung) und ausgelöste Alerts.
 * Zähler (neue Follower/Subs/Bits) gelten für den laufenden Stream und starten bei „Stream online“ neu.
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { readJson, debouncedSaver } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'feed.json');
const MAX = 200;
let data = { entries: [], stats: { viewers: null, live: false, onlineSince: null, follows: 0, subs: 0, bits: 0 } };
let saver = null;
let broadcast = () => {};
let active = () => false;

function init(broadcastFn, isActive) {
  broadcast = broadcastFn || broadcast;
  active = isActive || active;
  const d = readJson(FILE, null);
  if (d && Array.isArray(d.entries)) data = { entries: d.entries, stats: { ...data.stats, ...(d.stats || {}) } };
  trim();
  saver = debouncedSaver(FILE, () => data, 3000);
}

const first = (...v) => v.find((x) => x !== undefined && x !== null && x !== '');
const num = (...v) => {
  for (const x of v) {
    const n = Number(x);
    if (x !== undefined && x !== null && x !== '' && Number.isFinite(n)) return n;
  }
  return null;
};
const fmt = (n) => (n === null || n === undefined ? '?' : Number(n).toLocaleString('de-DE'));
function nameOf(d) {
  const u = d.user && typeof d.user === 'object' ? d.user : {};
  const m = d.message && typeof d.message === 'object' ? d.message : {};
  return String(first(d.user_name, d.displayName, d.userName, u.name, u.display_name, u.login, m.displayName, m.username, d.username, '') || '');
}
function tierOf(d) {
  const v = String(first(d.subTier, d.tier, d.subPlan, d.plan, '') || '').toLowerCase();
  if (d.isPrime === true || /prime/.test(v) || v === '0') return 'Prime';
  const n = Number((v.match(/\d+/) || [])[0]);
  return n ? `Stufe ${n >= 1000 ? Math.round(n / 1000) : n}` : '';
}
const msgText = (d) => String(first(typeof d.message === 'string' ? d.message : undefined, d.message && d.message.message, d.text, '') || '').slice(0, 300);

function add(type, text, extra = {}) {
  const e = { id: crypto.randomBytes(5).toString('hex'), at: Date.now(), type, text, ...extra };
  data.entries.push(e);
  trim();
  saver.later();
  broadcast('feed', e);
  return e;
}
function stat(changes) {
  Object.assign(data.stats, changes);
  saver.later();
  broadcast('stats', data.stats);
}

/** Streamer.bot-Ereignis verarbeiten (type = "Twitch.Follow" …); gibt true zurück, wenn es verwendet wurde */
function onStreamerbot(type, d = {}) {
  if (!active()) return false;
  const name = nameOf(d) || 'Jemand';
  switch (type) {
    case 'Twitch.Follow':
      add('follow', `💜 ${name} folgt jetzt`);
      stat({ follows: data.stats.follows + 1 });
      return true;
    case 'Twitch.Cheer': {
      const bits = num(d.bits, d.message && d.message.bits) || 0;
      add('bits', `💎 ${name} cheert ${fmt(bits)} Bits`, { message: msgText(d) });
      stat({ bits: data.stats.bits + bits });
      return true;
    }
    case 'Twitch.Sub': {
      const t = tierOf(d);
      add('sub', `⭐ ${name} hat abonniert${t ? ` (${t})` : ''}`, { message: msgText(d) });
      stat({ subs: data.stats.subs + 1 });
      return true;
    }
    case 'Twitch.ReSub': {
      const m = num(d.cumulativeMonths, d.cumulative, d.months);
      const t = tierOf(d);
      add('sub', `⭐ ${name} ist seit ${fmt(m)} Monaten dabei${t ? ` (${t})` : ''}`, { message: msgText(d) });
      stat({ subs: data.stats.subs + 1 });
      return true;
    }
    case 'Twitch.GiftSub': {
      const from = d.isAnonymous ? 'Anonym' : name;
      const to = String(first(d.recipientDisplayName, d.recipientUsername, d.recipient && d.recipient.name, '?') || '?');
      add('gift', `🎁 ${from} verschenkt ein Abo an ${to}`);
      stat({ subs: data.stats.subs + 1 });
      return true;
    }
    case 'Twitch.GiftBomb': {
      const n = num(d.gifts, d.count, d.total, d.subBombCount);
      add('gift', `🎁 ${d.isAnonymous ? 'Anonym' : name} verschenkt ${fmt(n)} Abos`);
      return true; // die einzelnen Abos kommen zusätzlich als GiftSub und werden dort gezählt
    }
    case 'Twitch.Raid': {
      const from = String(first(d.from_broadcaster_user_name, d.fromBroadcasterName, name) || name);
      add('raid', `🚀 Raid von ${from} mit ${fmt(num(d.viewers, d.viewerCount))} Zuschauern`);
      return true;
    }
    case 'Twitch.FirstWord':
      add('first', `👋 ${name} schreibt zum ersten Mal`, { message: msgText(d) });
      return true;
    case 'Twitch.HypeTrainStart':
      add('hype', '🚂 Hype-Train gestartet!');
      return true;
    case 'Twitch.HypeTrainLevelUp':
      add('hype', `🚂 Hype-Train Level ${fmt(num(d.level, d.levelNumber))}`);
      return true;
    case 'Twitch.HypeTrainEnd':
      add('hype', `🚂 Hype-Train beendet (Level ${fmt(num(d.level, d.levelNumber))})`);
      return true;
    case 'Twitch.ViewerCountUpdate':
      stat({ viewers: num(d.viewers, d.viewerCount, d.count) });
      return true;
    case 'Twitch.StreamOnline':
      stat({ live: true, onlineSince: Date.now(), follows: 0, subs: 0, bits: 0 });
      return true;
    case 'Twitch.StreamOffline':
      stat({ live: false, viewers: null });
      return true;
    default:
      return false;
  }
}
/** Ausgelöster Alert */
function onAlert(name) {
  if (!active()) return;
  add('alert', `🔔 Alert „${name}“`);
}

const snapshot = (limit = 100) => ({ entries: data.entries.slice(-limit), stats: data.stats });
const flush = () => saver && saver.flush();

/** Streamer.bot-Ereignisse, die für Ereignisliste und Zähler abonniert werden */
const SB_EVENTS = ['Follow', 'Cheer', 'Sub', 'ReSub', 'GiftSub', 'GiftBomb', 'Raid', 'FirstWord',
  'HypeTrainStart', 'HypeTrainLevelUp', 'HypeTrainEnd', 'ViewerCountUpdate', 'StreamOnline', 'StreamOffline'];

let limit = () => MAX; // aus „Verlauf und Archiv“ (0 = unbegrenzt)
function trim() {
  const max = limit();
  if (max > 0 && data.entries.length > max) data.entries.splice(0, data.entries.length - max);
}
function setLimit(fn) { limit = fn; trim(); }
/** Nach dem Archivieren: Ereignisliste und Zähler leeren (Live-Status und Zuschauerzahl bleiben) */
function clearAll() {
  data.entries = [];
  data.stats = { ...data.stats, follows: 0, subs: 0, bits: 0 };
  saver.now();
  broadcast('stats', data.stats);
}
const all = () => ({ entries: data.entries.slice(), stats: { ...data.stats } });
const count = () => data.entries.length;
module.exports = { setLimit, clearAll, all, count, init, onStreamerbot, onAlert, snapshot, flush, SB_EVENTS, FILE };
