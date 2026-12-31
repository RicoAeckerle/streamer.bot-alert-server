'use strict';
/*
 * Updates: prüft regelmäßig, ob es im Kanal eine neuere Version gibt.
 *   Kanal latest / beta = gleichnamiger Branch auf GitHub (wird beim Freigeben gesetzt), dev = neuester Build (release).
 *   Standard ist latest; solange es noch keine latest-Freigabe gibt, wird beta verwendet (Hinweis in der Verwaltung).
 * Windows-Installation: Einstellung aus / anzeigen und fragen / automatisch, wenn kein Stream läuft.
 *   Das Update selbst macht der Starter (windows/starter.js): Der Server legt eine Anfrage ab und beendet sich mit
 *   Code 76; der Starter lädt die Version, entpackt sie neben die alte, startet sie und geht bei Fehlern zurück.
 * Docker/Unraid: nur ein (abschaltbarer) Hinweis – aktualisiert wird in Unraid.   Datei: config/update.json
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const cfg = require('./config');
const { HttpError, log, readJson } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'update.json');
const REPO = 'RicoAeckerle/streamer.bot-alert-server';
const BRANCH = { latest: 'latest', beta: 'beta', dev: 'release' };
const CHECK_EVERY = 6 * 3600 * 1000;
const UPDATE_CODE = 76;
const isWindows = () => cfg.MODE === 'windows' && !!cfg.HOME_DIR;

let settings = { version: 1, mode: 'fragen', hint: true, channel: '' };
let st = { latest: null, checkedAt: null, error: null };
/** Stand des Windows-Setups (package.json "windowsSetup"): höher als installiert = Node.js/Tray/Starter haben sich geändert */
const SETUP = parseInt(process.env.ALERT_SERVER_SETUP, 10) || 0;
let laterUntil = 0; // „Später“: 24 h bzw. bis zum nächsten Neustart (nur im Arbeitsspeicher)
let deps = null; // { idle: () => bool, adminPresent: () => bool, exit: (code) => void, notify: (state) => void }

function cmpVersion(a, b) {
  const pa = String(a || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
/** Kanal: unter Windows aus der Installation (alertserver.json), sonst Einstellung (Standard latest) */
function homeConfigFile() { return path.join(cfg.HOME_DIR, 'alertserver.json'); }
function channel() {
  if (isWindows()) {
    const c = readJson(homeConfigFile(), {}) || {};
    return BRANCH[c.channel] ? c.channel : (BRANCH[cfg.CHANNEL] ? cfg.CHANNEL : 'latest');
  }
  return BRANCH[settings.channel] ? settings.channel : (BRANCH[cfg.CHANNEL] ? cfg.CHANNEL : 'latest');
}
function save() {
  const tmp = `${FILE}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(settings, null, 2)); fs.renameSync(tmp, FILE); } catch (e) { log(`Speichern von ${FILE} fehlgeschlagen: ${e.message}`); }
}

function getText(url, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'alert-server-update-check' }, timeout }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(getText(res.headers.location, timeout)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(res.statusCode === 404 ? 'Im Kanal gibt es noch keine Version' : `HTTP ${res.statusCode}`)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(new Error('zu groß')); });
      res.on('end', () => resolve(body));
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
    req.on('error', reject);
  });
}

const channelVersion = async (ch) => {
  const pkg = JSON.parse(await getText(`https://raw.githubusercontent.com/${REPO}/${BRANCH[ch]}/package.json`));
  return { v: String(pkg.version || ''), setup: parseInt(pkg.windowsSetup, 10) || 0 };
};
async function check() {
  const ch = channel();
  try {
    let used = ch;
    let v;
    try {
      v = await channelVersion(ch);
    } catch (e) {
      // latest gibt es erst nach der ersten Freigabe – bis dahin beta
      if (ch !== 'latest' || !/noch keine Version/.test(e.message)) throw e;
      used = 'beta';
      v = await channelVersion('beta');
    }
    st = { latest: v.v, setup: v.setup, channel: used, checkedAt: Date.now(), error: null };
    if (available()) log(`Update verfügbar: ${st.latest} (Kanal ${used}${used !== ch ? ` statt ${ch}` : ''}, installiert ${cfg.VERSION})`);
  } catch (e) {
    st = { latest: null, channel: ch, checkedAt: Date.now(), error: e.message };
  }
  if (deps && deps.notify) deps.notify(state());
  return state();
}
const available = () => !!(st.latest && cmpVersion(st.latest, cfg.VERSION) > 0);

function state() {
  const win = isWindows();
  const avail = available();
  return {
    mode: win ? 'windows' : 'docker', current: cfg.VERSION, channel: channel(), latest: st.latest,
    usedChannel: st.channel || channel(), fallback: !!(st.channel && st.channel !== channel()), checkedAt: st.checkedAt, error: st.error,
    available: avail, setting: settings.mode, hint: settings.hint, laterUntil: laterUntil > Date.now() ? laterUntil : null,
    // Anzeigen? Windows: außer bei „aus“; Docker: Hinweis abschaltbar
    show: avail && (win ? settings.mode !== 'aus' : settings.hint),
    ask: avail && win && settings.mode !== 'aus' && !(laterUntil > Date.now()),
    canSelfUpdate: win,
    // Windows: neues Setup nötig bzw. empfohlen (normale Updates tauschen nur die Serverdateien)
    setupUrl: win && st.setup > SETUP ? `https://github.com/${REPO}/releases/tag/v${st.latest}` : null,
    trayMissing: win && process.env.ALERT_SERVER_TRAY === 'fehlt',
  };
}

function setSettings(input = {}) {
  if (['aus', 'fragen', 'auto'].includes(input.mode)) settings.mode = input.mode;
  if (typeof input.hint === 'boolean') settings.hint = input.hint;
  if (input.channel && BRANCH[input.channel]) {
    if (isWindows()) {
      const c = readJson(homeConfigFile(), {}) || {};
      c.channel = input.channel;
      fs.writeFileSync(homeConfigFile(), JSON.stringify(c, null, 2));
    } else settings.channel = input.channel;
  }
  save();
  log(`Updates: ${isWindows() ? `Modus ${settings.mode}` : `Hinweis ${settings.hint ? 'an' : 'aus'}`}, Kanal ${channel()}`);
  return check();
}
function later() {
  laterUntil = Date.now() + 24 * 3600 * 1000;
  log('Update auf später verschoben (24 Stunden)');
  return state();
}

/** Update anstoßen (nur Windows): Anfrage für den Starter ablegen, dann beenden (Code 76) */
function install(reason = 'von Hand') {
  if (!isWindows()) throw new HttpError(400, 'Selbst-Update gibt es nur bei der Windows-Installation – unter Docker/Unraid dort aktualisieren');
  if (!available()) throw new HttpError(400, 'Kein Update verfügbar');
  const req = { version: st.latest, channel: st.channel || channel(), from: cfg.VERSION, at: Date.now(), reason };
  fs.writeFileSync(path.join(cfg.HOME_DIR, 'update-request.json'), JSON.stringify(req, null, 2));
  log(`Update auf ${st.latest} angestoßen (${reason}) – Server beendet sich, der Starter installiert die neue Version`);
  setTimeout(() => deps.exit(UPDATE_CODE), 800);
  return req;
}

/** Automatik: nur Windows, Einstellung „auto“, kein Stream, niemand angemeldet (sonst wird gefragt) */
function tick() {
  if (!isWindows() || settings.mode !== 'auto' || !available() || laterUntil > Date.now()) return;
  if (deps.adminPresent()) return; // in der Verwaltung kommt die Abfrage
  if (!deps.idle()) return;
  try { install('automatisch, kein Stream'); } catch (e) { log(`Automatisches Update: ${e.message}`); }
}

/** Ergebnis des letzten Updates (vom Starter): z.B. zurückgesetzt, weil die neue Version nicht startete */
function lastResult() {
  if (!isWindows()) return null;
  return readJson(path.join(cfg.HOME_DIR, 'update-result.json'), null);
}

function init(d) {
  deps = d;
  const s = readJson(FILE, null);
  if (s && typeof s === 'object') settings = { ...settings, ...s };
  setTimeout(() => { check(); setInterval(check, CHECK_EVERY).unref(); }, 60 * 1000).unref();
  setInterval(tick, 5 * 60 * 1000).unref();
}

module.exports = { init, check, state, setSettings, later, install, lastResult, cmpVersion, UPDATE_CODE, FILE };
