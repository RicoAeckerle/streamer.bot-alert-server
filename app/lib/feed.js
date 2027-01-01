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
const { flatten } = require('./sbevents');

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
  if (d && Array.isArray(d.entries)) data = { entries: d.entries, stats: { ...data.stats, ...(d.stats || {}) }, chatSince: d.chatSince || 0 };
  // ältere Alert-Einträge (bis 0.7.7) hatten den Namen nur im Text
  for (const e of data.entries) {
    if (e.type === 'alert' && !e.alert) { const m = String(e.text || '').match(/Alert „(.+)“/); if (m) e.alert = m[1]; }
  }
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
  return String(first(d.user_name, d.displayName, d.userName, u.name, u.display_name, u.login, m.displayName, m.username, d.username,
    d.targetUser && d.targetUser.name, d.targetUser && d.targetUser.login, '') || ''); // Follow (Streamer.bot 1.x): targetUser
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
/** Eintrag geändert (Alert und Ereignis zusammengeführt): gleiche id, Webansichten ersetzen die Zeile */
function update(e) {
  saver.later();
  broadcast('feed', { ...e, update: true });
}
function stat(changes) {
  Object.assign(data.stats, changes);
  saver.later();
  broadcast('stats', data.stats);
}

const ICON = { follow: '💜', bits: '💎', sub: '⭐', gift: '🎁', dono: '💸', raid: '🚀', first: '👋', hype: '🚂', alert: '🔔' };
/** Ereignisarten, bei denen der Zuschauer Geld ausgegeben hat */
const MONEY_TYPES = ['sub', 'gift', 'bits', 'dono'];
/** Geld-Ereignis? mode = Einstellung im Alert: 'ja' | 'nein' | sonst automatisch nach Ereignisart */
const isMoney = (type, mode) => (mode === 'ja' ? true : mode === 'nein' ? false : MONEY_TYPES.includes(type));
const userKey = (v) => String(v || '').toLowerCase().replace(/^@/, '').trim();
/** Spenden-Ereignisse (Streamer.bot-Name -> Anzeige). Aufbau der Daten je Dienst verschieden -> allgemein auslesen */
const DONATIONS = {
  'Twitch.CharityDonation': 'spendet', 'YouTube.SuperChat': 'schickt einen Super Chat', 'YouTube.SuperSticker': 'schickt einen Super Sticker',
  'StreamElements.Tip': 'spendet', 'Streamlabs.Donation': 'spendet', 'Streamlabs.CharityDonation': 'spendet', 'TipeeeStream.Donation': 'spendet',
  'Kofi.Donation': 'spendet', 'Kofi.Subscription': 'unterstützt per Ko-fi-Abo', 'Kofi.Resubscription': 'verlängert das Ko-fi-Abo',
  'Fourthwall.Donation': 'spendet', 'DonorDrive.Donation': 'spendet', 'TreatStream.Treat': 'gibt etwas aus', 'Pallygg.CampaignTip': 'spendet',
};
/** Betrag, Name und Nachricht einer Spende – sucht in den flachen Daten nach den üblichen Feldnamen (Groß-/Kleinschreibung egal) */
function donationOf(d) {
  const flat = Object.entries(flatten(d)).filter(([, v]) => v !== '' && v !== null && v !== undefined);
  const last = (k) => k.split('.').pop().toLowerCase().replace(/_/g, '');
  const pick = (names, skip) => {
    for (const n of names) {
      const hit = flat.find(([k]) => last(k) === n && !(skip && skip.test(k)));
      if (hit) return hit[1];
    }
    return undefined;
  };
  const anon = flat.some(([k, v]) => /anonymous$/i.test(k) && String(v) === 'true');
  const name = anon ? 'Anonym' : String(pick(['tipusername', 'donationfrom', 'charitydonationfrom', 'donorname', 'from', 'fromname', 'username', 'displayname', 'name'],
    /broadcaster|recipient|charity_?name|campaign|profile|channel|team|event/i) || 'Jemand').slice(0, 80);
  const cur = String(pick(['tipcurrency', 'donationcurrency', 'charitydonationcurrency', 'currencycode', 'currency']) || '').toUpperCase();
  let raw = pick(['tipamount', 'donationamount', 'charitydonationamount', 'donoramount', 'amount']);
  let n = num(raw);
  if (d.amount && typeof d.amount === 'object' && num(d.amount.value) !== null) n = num(d.amount.value) / 10 ** (num(d.amount.decimal_places) || 0);
  if (n === null) { const micro = num(pick(['microamount', 'amountmicros'])); if (micro !== null && raw === undefined) n = micro / 1e6; }
  let amount = '';
  if (n !== null) {
    try { amount = n.toLocaleString('de-DE', /^[A-Z]{3}$/.test(cur) ? { style: 'currency', currency: cur } : { minimumFractionDigits: 2 }); } catch (_) { amount = `${n} ${cur}`.trim(); }
  } else {
    if (raw === undefined) raw = pick(['formattedamount', 'donationformattedamount', 'charitydonationformattedamount', 'displaystring']);
    amount = raw === undefined ? '' : String(raw).slice(0, 40);
  }
  // Ko-fi: nicht öffentliche Nachrichten nicht zeigen
  const hidden = flat.some(([k, v]) => last(k) === 'ispublic' && String(v) === 'false');
  const message = hidden ? '' : String(pick(['tipmessage', 'donationmessage', 'charitydonationmessage', 'donormessage', 'message', 'comment']) || '').slice(0, 300);
  return { name, amount, message };
}
/**
 * Ereignis beschreiben: { type, text (deutsch), sys (Twitch-Systemnachricht, sonst der deutsche Text), message, user,
 * sbType, stats (Zähler-Änderung) } – oder null, wenn die Ereignisliste es nicht zeigt
 */
function describe(sbType, d = {}) {
  const name = nameOf(d) || 'Jemand';
  const twitchSys = String(first(d.systemMessage, d.systemMsg, d.system_message, '') || '').slice(0, 300);
  const out = (type, text, extra = {}) => ({
    type, text, sys: twitchSys ? `${ICON[type]} ${twitchSys}` : text, user: userKey(name), sbType, money: isMoney(type), ...extra,
  });
  if (DONATIONS[sbType]) {
    const g = donationOf(d);
    return out('dono', `💸 ${g.name} ${DONATIONS[sbType]}${g.amount ? (DONATIONS[sbType] === 'spendet' ? ` ${g.amount}` : ` (${g.amount})`) : ''}`, { message: g.message, user: userKey(g.name) });
  }
  switch (sbType) {
    // YouTube und Kick: nur wenn die Quelle unter Streamer.bot erlaubt ist
    case 'YouTube.NewSponsor': return out('sub', `⭐ ${name} ist jetzt Kanalmitglied${d.levelName ? ` (${String(d.levelName).slice(0, 60)})` : ''}`);
    case 'YouTube.MemberMileStone': return out('sub', `⭐ ${name} ist seit ${fmt(num(d.months, d.memberMonth))} Monaten Kanalmitglied`, { message: msgText(d) });
    case 'YouTube.MembershipGift': {
      const n = num(d.count, d.giftCount, d.giftMembershipsCount, d.gifts);
      return out('gift', `🎁 ${name} verschenkt ${n === null ? '' : `${fmt(n)} `}Kanalmitgliedschaften`);
    }
    case 'Kick.Subscription': return out('sub', `⭐ ${name} hat abonniert (Kick)`);
    case 'Kick.Resubscription': return out('sub', `⭐ ${name} ist seit ${fmt(num(d.monthsSubscribed, d.months, d.duration))} Monaten dabei (Kick)`);
    case 'Kick.GiftSubscription': return out('gift', `🎁 ${name} verschenkt ein Abo (Kick)`);
    case 'Kick.MassGiftSubscription': return out('gift', `🎁 ${name} verschenkt ${fmt(num(d.count, d.gifts))} Abos (Kick)`);
    case 'Twitch.Follow': return out('follow', `💜 ${name} folgt jetzt`, { stats: { follows: 1 } });
    case 'Twitch.Cheer': {
      const bits = num(d.bits, d.message && d.message.bits) || 0;
      return out('bits', `💎 ${name} cheert ${fmt(bits)} Bits`, { message: msgText(d), stats: { bits } });
    }
    case 'Twitch.Sub': {
      const t = tierOf(d);
      return out('sub', `⭐ ${name} hat abonniert${t ? ` (${t})` : ''}`, { message: msgText(d), stats: { subs: 1 } });
    }
    case 'Twitch.ReSub': {
      const m = num(d.cumulativeMonths, d.cumulative, d.months);
      const t = tierOf(d);
      return out('sub', `⭐ ${name} ist seit ${fmt(m)} Monaten dabei${t ? ` (${t})` : ''}`, { message: msgText(d), stats: { subs: 1 } });
    }
    case 'Twitch.GiftSub': {
      const from = d.isAnonymous ? 'Anonym' : name;
      const to = String(first(d.recipientDisplayName, d.recipientUsername, d.recipient && d.recipient.name, '?') || '?');
      return out('gift', `🎁 ${from} verschenkt ein Abo an ${to}`, { stats: { subs: 1 } });
    }
    case 'Twitch.GiftBomb': {
      const n = num(d.gifts, d.count, d.total, d.subBombCount);
      // die einzelnen Abos kommen zusätzlich als GiftSub und werden dort gezählt
      return out('gift', `🎁 ${d.isAnonymous ? 'Anonym' : name} verschenkt ${fmt(n)} Abos`);
    }
    case 'Twitch.Raid': {
      const from = String(first(d.from_broadcaster_user_name, d.fromBroadcasterName, name) || name);
      return { ...out('raid', `🚀 Raid von ${from} mit ${fmt(num(d.viewers, d.viewerCount))} Zuschauern`), user: userKey(from) };
    }
    case 'Twitch.FirstWord': return out('first', `👋 ${name} schreibt zum ersten Mal`, { message: msgText(d) });
    case 'Twitch.HypeTrainStart': return out('hype', '🚂 Hype-Train gestartet!');
    case 'Twitch.HypeTrainLevelUp': return out('hype', `🚂 Hype-Train Level ${fmt(num(d.level, d.levelNumber))}`);
    case 'Twitch.HypeTrainEnd': return out('hype', `🚂 Hype-Train beendet (Level ${fmt(num(d.level, d.levelNumber))})`);
    default: return null;
  }
}

// ------------------------------------------------------------ Alert und Ereignis zusammenführen
const MERGE_MS = 5000; // Alert (C#/Link) und Twitch-Ereignis desselben Nutzers innerhalb von 5 Sekunden = ein Eintrag
const CATEGORY = [[/donat|tip$|superchat|supersticker|kofi|treat/i, 'dono'], [/gift|bomb/i, 'gift'], [/follow/i, 'follow'], [/cheer|bits/i, 'bits'], [/sub/i, 'sub'], [/raid/i, 'raid'], [/first/i, 'first'], [/hype/i, 'hype']];
/** Hinweis auf die Ereignisart aus den Variablen eines Alerts (C#-Skript schickt __source / triggerName mit) */
function hintOf(vars = {}) {
  const src = String(vars.__source || vars.triggerName || vars.triggerCategory || '');
  if (!src) return null;
  const m = src.match(/^Twitch([A-Za-z]+)$/);
  const cat = (CATEGORY.find(([re]) => re.test(src)) || [])[1] || null;
  return { sbType: m ? `Twitch.${m[1]}` : null, type: cat };
}
function recent(pred) {
  const now = Date.now();
  for (let i = data.entries.length - 1; i >= 0; i--) {
    const e = data.entries[i];
    if (now - e.at > MERGE_MS) break;
    if (pred(e)) return e;
  }
  return null;
}
const typeFits = (hint, ev) => !hint || (hint.sbType ? hint.sbType.toLowerCase() === String(ev.sbType || '').toLowerCase() : !hint.type || hint.type === ev.type);
const userFits = (a, b) => !a || !b || a === b;

/**
 * Einzelnes Abo aus einer Gift-Bomb? Die Bomb hat ihre eigene Zeile – das Abo zählt nur mit (Zähler).
 * Echte Daten: fromCommunitySubGift, Streamer.bot-Doku: fromSubBomb, Trigger-Variable: fromGiftBomb
 */
const isTrue = (v) => String(v).toLowerCase() === 'true';
const bombFlag = (d) => ['fromCommunitySubGift', 'fromSubBomb', 'fromGiftBomb'].some((k) => isTrue(d[k]));
const fromBomb = (type, d) => type === 'Twitch.GiftSub' && !!d && bombFlag(d);
let bombGifts = []; // gerade ausgelassene Abos: Link-/C#-Alerts dazu bekommen auch keine Zeile

/** Ereignis eintragen – gibt es einen passenden Alert ohne Ereignis, wird er ergänzt */
function addEvent(ev) {
  // Partner: Alert ohne Ereignis (C#/Link) oder WebSocket-Alert, dessen Ereignis hier noch nicht eingetragen war
  const partner = recent((e) => e.alert && (!e.sbType || e.pendingEvent) && userFits(e.alertUser || e.user, ev.user) && typeFits(e.hint || { sbType: e.sbType }, ev));
  const { stats, ...fields } = ev;
  if (partner) {
    Object.assign(partner, fields, { money: isMoney(ev.type, partner.moneyMode) });
    delete partner.hint;
    delete partner.pendingEvent;
    update(partner);
    return partner;
  }
  return add(ev.type, ev.text, { sys: ev.sys, message: ev.message, user: ev.user, sbType: ev.sbType, money: ev.money });
}

/** Streamer.bot-Ereignis verarbeiten (type = "Twitch.Follow" …); gibt true zurück, wenn es verwendet wurde */
function onStreamerbot(type, d = {}) {
  if (!active()) return false;
  switch (type) {
    case 'Twitch.ViewerCountUpdate':
      stat({ viewers: num(d.viewers, d.viewerCount, d.count) });
      return true;
    case 'Twitch.StreamOnline':
      stat({ live: true, onlineSince: Date.now(), follows: 0, subs: 0, bits: 0 });
      return true;
    case 'Twitch.StreamOffline':
      stat({ live: false, viewers: null });
      return true;
    default: break;
  }
  const ev = describe(type, d);
  if (!ev) return false;
  if (fromBomb(type, d)) bombGifts = [...bombGifts.filter((g) => Date.now() - g.at < MERGE_MS), { at: Date.now(), user: ev.user }].slice(-500);
  else addEvent(ev);
  if (ev.stats) stat(Object.fromEntries(Object.entries(ev.stats).map(([k, v]) => [k, (data.stats[k] || 0) + v])));
  return true;
}
/** Alert-Text für die Liste: Vorlage ausgewertet, ohne Formatierung */
const plainText = (t) => String(t || '').replace(/\\\*/g, '\u0001').replace(/\*\*/g, '').replace(/\u0001/g, '*').replace(/\\n|\n/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
/**
 * Ausgelöster Alert. opts = { text (ausgewertete Vorlage: „Text in der Ereignisliste“, sonst Alert-Text), vars,
 *   money ('ja' | 'nein' | fehlt = automatisch), sbType + data (WebSocket-Alert: auslösendes Ereignis) }
 * Gehört er zu einem gerade eingetragenen Ereignis, wird dieses ergänzt – sonst ein eigener Eintrag.
 */
function onAlert(name, opts = {}) {
  if (!active()) return;
  const alertText = plainText(opts.text);
  const vars = opts.vars || {};
  const mode = ['ja', 'nein'].includes(opts.money) ? { moneyMode: opts.money } : {};
  const alertUser = userKey(first(vars.user, vars.userName, vars.displayName, vars.user_name, vars.username, vars['user.name'], vars['targetUser.name'], vars.tipUsername, vars.donationFrom, vars.from, ''));
  // WebSocket-Alert: das auslösende Ereignis ist bekannt
  const ev = opts.sbType ? describe(opts.sbType, opts.data || {}) : null;
  const hint = ev ? { sbType: ev.sbType, type: ev.type } : hintOf(vars);
  const isGift = hint && hint.sbType === 'Twitch.GiftSub';
  if (fromBomb(opts.sbType, opts.data) || (isGift && bombFlag(vars))) return;
  const partner = recent((e) => e.sbType && !e.alert && userFits(ev ? ev.user : alertUser, e.user) && typeFits(hint, e));
  if (partner) {
    Object.assign(partner, { alert: name, alertText, ...mode, money: isMoney(partner.type, opts.money) });
    update(partner);
    return;
  }
  if (!ev && alertUser && (!hint || isGift)) {
    const i = bombGifts.findIndex((g) => g.user === alertUser && Date.now() - g.at < MERGE_MS);
    if (i >= 0) { bombGifts.splice(i, 1); return; }
  }
  if (ev) {
    const { stats, ...fields } = ev;
    add(ev.type, ev.text, { ...fields, alert: name, alertText, ...mode, money: isMoney(ev.type, opts.money), pendingEvent: true });
    return;
  }
  // ohne Ereignis: automatisch nur, wenn das C#-Skript die Art mitschickt
  add('alert', `🔔 Alert „${name}“`, { alert: name, alertText, alertUser, hint, ...mode, money: isMoney(hint && hint.type, opts.money) });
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
/**
 * „Webansichten leeren“: Chat (nur in den Webansichten – OBS bleibt), Ereignisliste und/oder Zähler.
 * Verlauf, Ereignisspeicher, Stream-Protokoll und Archiv bleiben unberührt.
 */
function resetViews({ chat = true, entries = true, counters = false } = {}) {
  if (entries) data.entries = [];
  if (counters) data.stats = { ...data.stats, follows: 0, subs: 0, bits: 0 };
  if (chat) data.chatSince = Date.now();
  saver.now();
  broadcast('views-reset', { chat, entries, counters });
  if (counters) broadcast('stats', data.stats);
}
/** Chatnachrichten vor diesem Zeitpunkt zeigen die Webansichten nicht mehr (nach „Webansichten leeren“) */
const chatSince = () => data.chatSince || 0;
const all = () => ({ entries: data.entries.slice(), stats: { ...data.stats } });
const count = () => data.entries.length;
/** Weitere Quellen (YouTube, Kick, Spendendienste) je Ereignisart – nur, wenn die Quelle unter Streamer.bot erlaubt ist */
const OTHER_NEEDS = {
  dono: Object.keys(DONATIONS), sub: ['YouTube.NewSponsor', 'YouTube.MemberMileStone', 'Kick.Subscription', 'Kick.Resubscription'],
  gift: ['YouTube.MembershipGift', 'Kick.GiftSubscription', 'Kick.MassGiftSubscription'],
};
/** Alle Ereignisse, die automatisch als Geld-Ereignis gelten (für die Verwaltung) */
const MONEY_EVENTS = [...new Set(['Twitch.Cheer', 'Twitch.Sub', 'Twitch.ReSub', 'Twitch.GiftSub', 'Twitch.GiftBomb', ...OTHER_NEEDS.dono, ...OTHER_NEEDS.sub, ...OTHER_NEEDS.gift])];
/** Benötigte Streamer.bot-Ereignisse je Ereignisart der Liste bzw. je Zähler der Twitch-Infos */
const NEEDS = {
  follow: ['Follow'], bits: ['Cheer'], sub: ['Sub', 'ReSub'], gift: ['GiftSub', 'GiftBomb'], raid: ['Raid'], first: ['FirstWord'],
  hype: ['HypeTrainStart', 'HypeTrainLevelUp', 'HypeTrainEnd'],
  zuschauer: ['ViewerCountUpdate', 'StreamOnline', 'StreamOffline'], laufzeit: ['StreamOnline', 'StreamOffline'],
  follower: ['Follow', 'StreamOnline'], subs: ['Sub', 'ReSub', 'GiftSub', 'StreamOnline'], bitsZaehler: ['Cheer', 'StreamOnline'],
};
module.exports = { resetViews, chatSince, setLimit, clearAll, all, count, init, onStreamerbot, onAlert, describe, snapshot, flush, SB_EVENTS, NEEDS, OTHER_NEEDS, MONEY_TYPES, MONEY_EVENTS, FILE };
