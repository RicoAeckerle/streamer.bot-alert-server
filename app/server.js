'use strict';
/*
 * Alert-Server für Streamer.bot + OBS
 *
 * WICHTIG: Nur für das lokale Netz gedacht – niemals öffentlich erreichbar machen (siehe SECURITY.md).
 *
 * Öffentlich (ohne Passwort):  /overlay  /alert  /skip  /clear  (+ Medien/Assets für das Overlay)
 * Mit Passwort:                /admin    /api/*
 *
 * Keine npm-Abhängigkeiten – läuft direkt mit dem offiziellen node-Image.
 */
// Windows-Installation: endet der Starter (z.B. Aufgabe beendet), beendet sich auch der Server
if (process.env.ALERT_SERVER_PARENT_PID) {
  const ppid = parseInt(process.env.ALERT_SERVER_PARENT_PID, 10);
  if (ppid) setInterval(() => { try { process.kill(ppid, 0); } catch (_) { process.exit(0); } }, 5000).unref();
}
// Der Server läuft als Kindprozess eines kleinen Wächters, der ihn nach dem Zurückspielen einer Sicherung neu startet
if (!process.env.ALERT_SERVER_CHILD) {
  require('./lib/supervisor').run(__filename);
  return;
}
const runAs = require('./lib/privileges').dropPrivileges() || process.env.ALERT_SERVER_RUNAS || null; // muss zuerst passieren
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./lib/config');
const { HttpError, log, sendJson, readBody, readRaw, slugName, writeJsonAtomic } = require('./lib/util');
const media = require('./lib/media');
const alerts = require('./lib/alerts');
const queue = require('./lib/queue');
const auth = require('./lib/auth');
const netfilter = require('./lib/netfilter');
const widgets = require('./lib/widgets');
const session = require('./lib/session');
const backups = require('./lib/backups');
const mcp = require('./lib/mcp');
const chat = require('./lib/chat');
const overlays = require('./lib/overlays');
const views = require('./lib/views');
const viewtypes = require('./lib/viewtypes');
const feed = require('./lib/feed');
const senders = require('./lib/senders');
const notices = require('./lib/notices');
const sbevents = require('./lib/sbevents');
const unknown = require('./lib/unknown');
const verlauf = require('./lib/verlauf');
const update = require('./lib/update');
const examples = require('./lib/examples');
const news = require('./lib/news');
const canvas = require('./lib/canvas');
canvas.init();
const targets = require('./lib/targets');
targets.init(); // vor Alerts, Overlays und Webansichten (die Ziele werden beim Laden geprüft)
let lastAdminSeen = 0; // Verwaltung offen? (fragt alle 2 s /api/state ab)
const { zip } = require('./lib/zip');
const sicherung = require('./lib/sicherung');
const STARTED = Date.now();

// ------------------------------------------------------------ Start
for (const dir of [cfg.CONFIG_DIR, cfg.MEDIA_DIR]) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    log(`Ordner ${dir} konnte nicht angelegt werden: ${e.message}`);
  }
}
const CSS_FILE = path.join(cfg.CONFIG_DIR, 'custom.css');
// Adresse dieses Servers für Links (Streamer.bot, OBS …); bei der ersten Anmeldung aus dem Browser übernommen
const SERVER_FILE = path.join(cfg.CONFIG_DIR, 'server.json');
let serverSettings = { publicUrl: '' };
try { serverSettings = { ...serverSettings, ...JSON.parse(fs.readFileSync(SERVER_FILE, 'utf8')) }; } catch { /* noch nicht gesetzt */ }
function cleanBaseUrl(u) {
  const s = String(u || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  let url;
  try { url = new URL(s); } catch { throw new HttpError(400, 'Ungültige Adresse – Beispiel: http://192.168.178.10:8787'); }
  if (!/^https?:$/.test(url.protocol)) throw new HttpError(400, 'Adresse muss mit http:// oder https:// beginnen');
  return `${url.protocol}//${url.host}`;
}
// Unveränderte Standard-Vorlagen älterer Versionen durch die aktuelle ersetzen (eigene Anpassungen bleiben unberührt)
const OLD_CSS_DEFAULTS = new Set(['f918a3ac892a7aa6caaab01fdca05b9675a2d77a63c889e014590d516dfd81f0']);
try {
  if (fs.existsSync(CSS_FILE) && OLD_CSS_DEFAULTS.has(crypto.createHash('sha256').update(fs.readFileSync(CSS_FILE)).digest('hex'))) {
    fs.copyFileSync(path.join(cfg.DEFAULTS_DIR, 'custom.css'), CSS_FILE);
    log('custom.css: unveränderte Vorlage auf die neue Version aktualisiert');
  }
} catch (e) {
  log(`custom.css konnte nicht aktualisiert werden: ${e.message}`);
}
if (!fs.existsSync(CSS_FILE)) {
  try {
    fs.copyFileSync(path.join(cfg.DEFAULTS_DIR, 'custom.css'), CSS_FILE);
  } catch (e) {
    log(`custom.css konnte nicht angelegt werden: ${e.message}`);
  }
}

// Erster Start: Beispielvideo + Beispiel-Alert anlegen (nur einmal, danach nie wieder)
const INIT_MARK = path.join(cfg.CONFIG_DIR, '.initialized');
const freshInstall = !fs.existsSync(INIT_MARK) && !fs.existsSync(path.join(cfg.CONFIG_DIR, 'alerts.json'));
if (!fs.existsSync(INIT_MARK)) {
  try {
    const firstRun = !fs.existsSync(path.join(cfg.CONFIG_DIR, 'alerts.json'))
      && fs.readdirSync(cfg.MEDIA_DIR).filter((f) => !f.startsWith('.')).length === 0;
    if (firstRun) {
      fs.copyFileSync(path.join(cfg.DEFAULTS_DIR, 'beispiel.webm'), path.join(cfg.MEDIA_DIR, 'beispiel.webm'));
      fs.writeFileSync(path.join(cfg.CONFIG_DIR, 'alerts.json'), JSON.stringify({
        version: 2,
        alerts: [{
          name: 'beispiel', enabled: true, media: ['beispiel.webm'], text: 'Danke für den Follow, **{user|TestUser}**!',
          volume: 80, duration: cfg.DEFAULT_DURATION / 1000, style: '', testVars: { user: 'TestUser' },
          lastVars: null, lastVarsAt: null, lastTriggered: null, count: 0,
        }],
      }, null, 2));
      log('Erster Start: Beispiel-Alert „beispiel“ angelegt');
    }
    fs.writeFileSync(INIT_MARK, new Date().toISOString());
  } catch (e) {
    log(`Ersteinrichtung übersprungen: ${e.message}`);
  }
}

netfilter.init();
senders.init(freshInstall);
alerts.init();
queue.init();
queue.setRebuild((name, vars) => {
  const def = alerts.get(name);
  return def ? alerts.buildPlayable(def, vars) : null; // auch deaktiviert: ausdrücklich wiederholt
});
queue.setTargetCheck((overlayName, alertTargets) => targets.accepts(alertTargets, overlays.alertTargetsOf(overlayName)));
auth.init();
session.init();
// Mitgelieferte Widgets nachliefern bzw. aktualisieren, danach „Neu in dieser Version“ festhalten
news.init(freshInstall, examples.sync(freshInstall));
// Widgets: Änderungen sofort an alle Overlays, neue Overlays bekommen den aktuellen Stand
widgets.init((list) => { queue.broadcast('widgets', { list }); applyWidgetConsumers(); if (typeof scheduleRecheck === 'function') scheduleRecheck(); });
// Overlays = Zusammenstellungen von Widget-Instanzen (/overlay/<name>); beim Update von 0.3 entsteht "standard"
overlays.init(widgets, (all) => {
  queue.broadcast('overlays', { overlays: all });
  // Ereignis-Felder in Overlay-Instanzen: Abos und Weiterleitung an die Widgets anpassen
  if (typeof applyWidgetConsumers === 'function') { applyWidgetConsumers(); queue.broadcast('widgets', { list: widgets.runningList() }); }
  scheduleRecheck();
});
queue.onConnect((send) => {
  send('widgets', { list: widgets.runningList() });
  send('overlays', { overlays: overlays.publicList() });
  send('media-state', { running: mediaRunning });
  send('unknown', { count: unknown.openCount(), fresh: null });
});
// Medien im Overlay mit Start „per Link“: läuft/gestoppt je Name (/medium/<name>/start|stop|toggle)
const mediaRunning = {}; // name -> runId (läuft) – nur im Arbeitsspeicher
function mediaControl(name, action) {
  const n = slugName(name);
  if (!n || !overlays.mediaNames().has(n)) throw new HttpError(404, `Medium „${name}“ ist in keinem Overlay`);
  const on = action === 'toggle' ? !mediaRunning[n] : action === 'start';
  if (on) mediaRunning[n] = crypto.randomBytes(4).toString('hex'); // jeder Start beginnt von vorn
  else delete mediaRunning[n];
  queue.broadcast('media-state', { running: mediaRunning });
  log(`Medium „${n}“ ${on ? 'gestartet' : 'gestoppt'}`);
  return { name: n, running: on, runId: mediaRunning[n] || null };
}
// Sicherungen vor KI-Änderungen; nach dem Wiederherstellen alles neu einlesen
backups.init(() => {
  alerts.reload();
  overlays.reload();
  widgets.reload();
  views.reload();
  queue.reloadCss();
});
// Meldungen (Warnungen, Ereignis-Infos)
notices.init((ev, data) => queue.broadcast(ev, data));
notices.resolve((w) => w.key === 'tray'); // unten neu, falls die exe immer noch fehlt
if (cfg.MODE === 'windows' && process.env.ALERT_SERVER_TRAY === 'fehlt') {
  notices.warn('tray', 'Das Symbol neben der Uhr fehlt (AlertServerTray.exe)', { ursache: 'vermutlich vom Virenscanner entfernt', folge: 'Der Server startet nach der Anmeldung nicht mehr von selbst – bis dahin: Startmenü → Alert-Server → Starten',
    hilfe: 'Datei im Virenscanner freigeben und das Setup erneut ausführen – oder im Setup das Symbol abwählen' });
}
notices.dropKind('neu'); // „Neue Ereignisart“ deckt ab 0.6.4 die Liste „Neu von Streamer.bot“ ab
// Neue/unbekannte Ereignisse (Link/C# und WebSocket)
unknown.init((ev, data) => queue.broadcast(ev, data));
// Streamer.bot (WebSocket): zentrale Verbindung, Ereignisspeicher + Bibliothek, Chat, Alerts per WebSocket
sbevents.init({
  affectedAlerts: (type) => alerts.wsTriggers()[type] || [],
  usedVars: (type) => (alerts.wsTriggers(true)[type] || []).flatMap((n) => alerts.usedVars(alerts.get(n))),
  sourceEnabled: (src) => chat.sourceEnabled(src),
});
chat.init((ev, data) => queue.broadcast(ev, data), {
  record: (type, d) => sbevents.record(type, d),
  unused: (type, flat) => unknown.record('ws', type, alerts.cleanVars(flat)),
  seen: (type) => { noteRoute(type, 'ws'); verlauf.activity(); },
  available: (av) => { sbevents.syncAvailable(av); setTimeout(() => applyWidgetConsumers(), 0); },
});
// Alerts mit Quelle WebSocket: Ereignisse abonnieren und bei passendem Filter auslösen
const recentTrigger = new Map(); // Alert -> { link, ws } Zeitpunkt (doppelt verknüpft?)
function noteTrigger(name, via) {
  const now = Date.now();
  const r = recentTrigger.get(name) || {};
  r[via] = now;
  recentTrigger.set(name, r);
  const other = via === 'link' ? r.ws : r.link;
  if (other && now - other < 5000) {
    notices.warn(`doppelt|${name}`, `Alert „${name}“ wurde per Link und per WebSocket ausgelöst`, {
      alert: name, hinweis: 'Innerhalb von 5 Sekunden kam derselbe Alert über beide Wege – vermutlich ist er in Streamer.bot zusätzlich per Link/C# verknüpft. Quelle im Alert auf „WebSocket“ oder „Link“ stellen.',
    });
  }
}
function onWsEvent(type, d, flat) {
  const vars = alerts.cleanVars(flat);
  // gefilterte Alerts, deren Bedingungen passen – sonst die ohne Bedingungen („sonst“)
  const hits = alerts.pick(alerts.list().filter((a) => a.enabled && a.source !== 'link' && a.wsEvent === type), flat);
  for (const a of hits) {
    alerts.recordReceived(a, vars);
    const built = alerts.buildPlayable(a, vars);
    try {
      queue.enqueue({ play: built.play, name: a.name, source: 'websocket', media: built.media, vars });
      feed.onAlert(a.name, { ...feedOpts(a, built.play, vars), sbType: type, data: d });
      noteTrigger(a.name, 'ws');
    } catch (e) { log(`Alert ${a.name} (WebSocket): ${e.message}`); }
  }
  if (hits.length > 1) {
    const names = hits.map((a) => a.name);
    notices.warn(`mehrfach|${type}|${names.join(',')}`, `${hits.length} Alerts auf ein Ereignis (${type})`, {
      ereignis: type, alerts: names.map((n) => `${n}: ${alerts.filterText(alerts.get(n).filter)}`),
      hinweis: 'Alle passenden Alerts wurden abgespielt. Filter so einstellen, dass sie sich ausschließen.',
    });
  }
}
function applyAlertConsumers() {
  // auch deaktivierte Alerts zählen als Zuordnung (Ereignis gilt nicht als „neu“), gespielt werden nur aktive
  const t = alerts.wsTriggers(true);
  chat.setConsumer('alerts', Object.keys(t), onWsEvent, 'Alerts', Object.fromEntries(Object.entries(t).map(([k, names]) => [k, names.map((n) => {
    const a = alerts.get(n);
    return `Alert „${n}“${a && !a.enabled ? ' (deaktiviert)' : ''}`;
  })])));
}
alerts.onChange(() => { applyAlertConsumers(); scheduleRecheck(); });
/**
 * Warnungen neu prüfen: besteht die Ursache nicht mehr, verschwindet die Warnung (bei Änderungen und alle 5 Minuten)
 *   ueberschneidung|<Auslöser>|a,b   – a und b können sich nicht mehr überschneiden (Filter, sonst, deaktiviert …)
 *   mehrfach|<Ereignis|link:Name>|… – keine zwei der beteiligten Alerts können sich noch überschneiden
 *   doppelt|<Alert>                  – Alert hat nur noch eine Quelle (oder gibt es nicht mehr)
 *   zweiwege|<Ereignis>              – Ereignis ist in Streamer.bot nicht mehr abonniert
 */
/** Alerts, die eine der weggefallenen Variablen einer Ereignis-Info benutzen */
const infoAlerts = (i) => {
  const gone = ((i.details || {}).removed || []).map((v) => v.toLowerCase());
  return (alerts.wsTriggers(true)[i.type] || []).filter((n) => alerts.usedVars(alerts.get(n)).some((v) => gone.includes(v)));
};
const noticeList = () => { const l = notices.list(); return { ...l, infos: l.infos.map((i) => (i.kind === 'geaendert' ? { ...i, alerts: infoAlerts(i) } : i)) }; };
function recheckNotices() {
  // „Ereignis geändert“ nur, solange ein Alert eine weggefallene Variable benutzt
  notices.resolveInfos((i) => i.kind === 'geaendert' && !infoAlerts(i).length);
  const overlaps = (a, b) => {
    const A = alerts.get(a);
    return !!(A && alerts.get(b) && alerts.overlapsFor(A).some((o) => o.name === b));
  };
  notices.resolve((w) => {
    const [kind, , names = ''] = String(w.key || '').split('|');
    if (kind === 'ueberschneidung') { const [a, b] = names.split(','); return !overlaps(a, b); }
    if (kind === 'mehrfach') {
      const list = names.split(',').filter(Boolean);
      return !list.some((a, i) => list.slice(i + 1).some((b) => overlaps(a, b)));
    }
    if (kind === 'doppelt') { const a = alerts.get(String(w.key).split('|')[1]); return !a || a.source !== 'beide'; }
    if (kind === 'zweiwege') {
      const type = String(w.key).split('|')[1];
      return !(chat.getSelected().includes(type) || type in chat.requiredBy());
    }
    return false;
  });
  purgeUnknown();
}
var recheckTimer = null; // var: kann schon vor dieser Zeile gebraucht werden
function scheduleRecheck() {
  clearTimeout(recheckTimer);
  recheckTimer = setTimeout(recheckNotices, 300);
}
setInterval(recheckNotices, 5 * 60 * 1000).unref();
/** Erledigte Einträge aus „Neu …“ entfernen: Alert gibt es jetzt bzw. Ereignis wird jetzt verwendet */
function purgeUnknown() {
  unknown.purge((name) => alerts.hasLink(name), (type) => chat.activeUse(type));
}
setInterval(purgeUnknown, 30000).unref();
// Gleiches Ereignis über C#/Link UND WebSocket? -> Hinweis, einen Weg abzuschalten
const routeSeen = {}; // Ereignisart -> { link, ws } Zeitpunkt
function sourceToType(vars) {
  const v = vars || {};
  const known = knownSbSet();
  const src = String(v.__source || '').toLowerCase();
  if (src) for (const t of known) if (t.replace('.', '').toLowerCase() === src) return t;
  const trig = String(v.triggerName || '').replace(/\s+/g, '');
  const cat = String(v.triggerCategory || '').split('/')[0];
  if (trig && cat) for (const t of known) if (t.toLowerCase() === `${cat}.${trig}`.toLowerCase()) return t;
  return null;
}
function noteRoute(type, via) {
  if (!type) return;
  const now = Date.now();
  const r = routeSeen[type] = routeSeen[type] || {};
  r[via] = now;
  const other = via === 'link' ? r.ws : r.link;
  if (other && now - other < 5000) {
    notices.warn(`zweiwege|${type}`, `${type} kommt über das C#-Skript/den Link und über den WebSocket`, {
      ereignis: type,
      hinweis: 'Dasselbe Ereignis kommt doppelt an. Entweder in Streamer.bot den Trigger aus der Aktion „Alert senden“ entfernen, oder unter Verwaltung → Streamer.bot das Abo auf das Ereignis abwählen – Letzteres ist sinnvoll, wenn in Streamer.bot noch gefiltert wird (If/Else, eigene Alert-Namen).',
    });
  }
}
applyAlertConsumers();
// Widgets bekommen Streamer.bot-Ereignisse live (SDK: on('streamerbot')): aus widget.json "streamerbot": [...] und aus
// Feldern vom Typ "event" (Standard-Einstellungen und wirksame Werte aller Overlay-Instanzen, auch in Listen).
// Freie Eingaben werden nur abonniert, wenn die Art bekannt ist (Bibliothek, Doku, von Streamer.bot gemeldet).
/** Bekannte Streamer.bot-Ereignisarten: Bibliothek, Doku und was Streamer.bot meldet */
function knownSbSet() {
  const known = sbevents.knownTypes();
  const av = chat.adminState ? chat.adminState().available : null;
  for (const [src, list] of Object.entries(av || {})) for (const e of list || []) known.add(`${src}.${e}`);
  return known;
}
function widgetSbWants() {
  const byType = {};
  const byWidget = {};
  let known = null;
  const isKnown = (t) => (known = known || knownSbSet()).has(t);
  const add = (wid, t, who) => {
    if (!(byType[t] = byType[t] || []).includes(who)) byType[t].push(who);
    if (!(byWidget[wid] = byWidget[wid] || []).includes(t)) byWidget[wid].push(t);
  };
  const names = {};
  for (const w of widgets.list()) {
    names[w.id] = w.name;
    for (const t of w.streamerbot || []) add(w.id, t, `Widget „${w.name}“`);
    for (const r of widgets.refsOf(w.fields, w.settings, 'event', true)) {
      if (r.value.includes('.') && isKnown(r.value)) add(w.id, r.value, `Widget „${w.name}“ (${r.label})`);
    }
  }
  for (const o of overlays.list()) {
    for (const it of o.items) {
      if (!Object.keys(it.overrides || {}).length) continue; // erbt alles: schon beim Widget erfasst
      const w = widgets.describe(it.widget);
      // nur überschriebene Felder – geerbte Werte sind schon beim Widget erfasst
      for (const r of widgets.refsOf(w.fields, it.overrides, 'event', true)) {
        if (r.value.includes('.') && isKnown(r.value)) add(it.widget, r.value, `Overlay „${o.name}“ → Widget „${names[it.widget] || it.widget}“ (${r.label})`);
      }
    }
  }
  return { byType, byWidget };
}
const widgetSbTypes = () => widgetSbWants().byType;
widgets.setSbExtra(() => widgetSbWants().byWidget);
var lastWidgetSb = ''; // var: wird ggf. schon vor dieser Zeile gebraucht
function applyWidgetConsumers() {
  if (!chat || !chat.setConsumer) return;
  const t = widgetSbTypes();
  const sig = JSON.stringify(t);
  if (sig === lastWidgetSb) return;
  lastWidgetSb = sig;
  chat.setConsumer('widgets', Object.keys(t), (type, d, flat) => queue.broadcast('sbevent', { type, at: Date.now(), data: d, vars: flat }), 'Widgets', t);
}
applyWidgetConsumers();
// Webansichten (Monitoring): nur eingeschaltet laufen Ereignisliste, Zähler und Warteschlangen-Meldungen
feed.init((ev, data) => queue.broadcast(ev, data), () => views.isEnabled());
views.init(applyViews);
/** Streamer.bot-Ereignisse, die die Webansichten wirklich brauchen (Ereignisliste: gezeigte Arten, Twitch-Infos: Zähler) */
function viewSbNeeds() {
  const need = {}; // Ereignis -> [wer]
  const add = (list, who) => list.forEach((e) => { (need[`Twitch.${e}`] = need[`Twitch.${e}`] || new Set()).add(who); });
  const statKeys = { zuschauer: 'zuschauer', laufzeit: 'laufzeit', follower: 'follower', subs: 'subs', bits: 'bitsZaehler' };
  const soft = new Set(); // YouTube, Kick, Spendendienste: nur, wenn die Quelle erlaubt ist
  for (const v of views.list()) {
    for (const el of v.elements || []) {
      const s = el.settings || {};
      const who = `Webansicht „${v.name}“`;
      if (el.type === 'feed') {
        // „nur Geld“ / „ohne Geld“: Arten, die dieses Element nie zeigt, werden auch nicht gebraucht
        const shown = (k) => s[`zeige_${k}`] && !(s.geldFilter === 'ohne' && feed.MONEY_TYPES.includes(k)) && !(s.geldFilter === 'nur' && !feed.MONEY_TYPES.includes(k));
        for (const k of ['follow', 'bits', 'sub', 'gift', 'raid', 'first', 'hype']) if (shown(k)) add(feed.NEEDS[k], `${who} (Ereignisliste)`);
        for (const k of Object.keys(feed.OTHER_NEEDS)) {
          if (!shown(k)) continue;
          for (const t of feed.OTHER_NEEDS[k]) { soft.add(t); (need[t] = need[t] || new Set()).add(`${who} (Ereignisliste)`); }
        }
      } else if (el.type === 'stats') {
        for (const [k, nk] of Object.entries(statKeys)) if (s[k]) add(feed.NEEDS[nk], `${who} (Twitch-Infos)`);
      }
    }
  }
  return { need: Object.fromEntries(Object.entries(need).map(([k, w]) => [k, [...w]])), soft };
}
/** Text und Geld-Einstellung eines Alerts für die Ereignisliste */
const feedOpts = (a, play, vars) => ({ text: a.feedText ? alerts.renderTemplate(a.feedText, vars) : play.text, vars, money: a.money });
function applyViews() {
  const on = views.isEnabled();
  const { need, soft } = on ? viewSbNeeds() : { need: {}, soft: new Set() };
  chat.setConsumer('views', Object.keys(need), (type, d) => feed.onStreamerbot(type, d), 'Webansichten', need, soft);
  scheduleRecheck();
  queue.onState(on ? (st) => queue.broadcast('queue-state', st) : null);
  queue.broadcast('views', { t: Date.now(), enabled: on }); // offene Webansichten laden ihre Einstellungen neu
}
applyViews();
// Erlaubte Streamer.bot-Quellen festlegen (nach dem Update: was benutzt wird), danach Doku abgleichen
chat.initSources(freshInstall);
sbevents.syncDocs();
scheduleRecheck(); // offene Meldungen gleich nach dem Start prüfen
// Verlauf und Archiv: Obergrenzen, Archiv nach dem Stream (ZIP in /data/verlauf), Archiv laden
verlauf.init({
  sbevents, session, queue, feed, chat,
  onArchive: () => { queue.broadcast('session-reset', {}); queue.broadcast('feed-clear', {}); },
});
/** Stream online/offline der erlaubten Quellen abonnieren (für das Archiv nach dem Stream) */
let lastStreamTypes = '';
function applyStreamConsumer() {
  const types = [...knownSbSet()].filter((t) => { const [src, ev] = t.split('.'); return chat.sourceEnabled(src) && /^(StreamOnline|StreamOffline|BroadcastStarted|BroadcastEnded|StreamStarted|StreamEnded)$/.test(ev || ''); }).sort();
  const sig = types.join(',');
  if (sig === lastStreamTypes) return;
  lastStreamTypes = sig;
  chat.setConsumer('verlauf', types, (type) => verlauf.onStreamEvent(type), 'Verlauf (Archiv nach dem Stream)');
}
applyStreamConsumer();
setInterval(applyStreamConsumer, 60 * 1000).unref();
// Updates: Prüfung im Kanal; Windows: Abfrage bzw. automatisch, wenn kein Stream läuft; Docker: nur Hinweis
update.init({
  adminPresent: () => Date.now() - lastAdminSeen < 60 * 1000,
  idle: () => {
    const v = verlauf.state().status;
    const q = queue.snapshot();
    const last = queue.historyList(0, 1)[0];
    return !v.online && !q.current && !q.queue.length && (!last || Date.now() - last.at > 30 * 60 * 1000);
  },
  exit: (code) => {
    log('Beende für das Update …');
    try { queue.shutdown(); } catch (_) { /* egal */ }
    flushAll();
    server.close();
    setTimeout(() => process.exit(code), 300);
  },
});
// Sicherung: Herunterladen/Hochladen, automatische Sicherungen; nach dem Zurückspielen Neustart
sicherung.init({ flush: flushAll, restart: restartSoon, migrateAlerts: (d) => alerts.migrateData(d) });
// KI-Schnittstelle (MCP) – in der Verwaltung schaltbar
mcp.init({ alerts, media, widgets, overlays, views, viewtypes, sbevents, queue, session, backups, chat, cssFile: CSS_FILE, logEvent, version: cfg.VERSION, widgetMediaUsage, renameMediaEverywhere, unknown, verlauf });

/**
 * Erneut einspielen (Archiv): b = { kind: 'event', type, data } (Ereignisspeicher) oder
 * { kind: 'alert', name, source, vars } (Verlauf). Läuft wie neu empfangen durch die heutigen Alerts
 * (Link-Name bzw. Ereignis, Bedingungen, „sonst“, nur aktive) und spielt live – ohne Verlaufseintrag, nur Alerts.
 */
function reinject(b = {}) {
  let cands = [];
  let vars = {};
  let via = '';
  if (b.kind === 'event') {
    const type = String(b.type || '');
    if (!/^[A-Za-z0-9]+\.[A-Za-z0-9]+$/.test(type)) throw new HttpError(400, 'Ereignisart fehlt');
    const data = b.data && typeof b.data === 'object' ? b.data : {};
    vars = alerts.cleanVars(sbevents.flatten(data));
    cands = alerts.list().filter((a) => a.enabled && a.source !== 'link' && a.wsEvent === type);
    via = type;
  } else {
    vars = alerts.cleanVars(b.vars && typeof b.vars === 'object' ? b.vars : {});
    const def = b.name ? alerts.get(String(b.name)) : null;
    if (b.source === 'websocket' && def && def.wsEvent) {
      cands = alerts.list().filter((a) => a.enabled && a.source !== 'link' && a.wsEvent === def.wsEvent);
      via = def.wsEvent;
    } else {
      const link = def ? (def.linkName || def.name) : slugName(String(b.name || ''));
      if (!link) throw new HttpError(400, 'Kein Alert-Name im Eintrag');
      cands = alerts.linkCandidates(link);
      via = `Link „${link}“`;
    }
  }
  const checks = cands.map((a) => ({ name: a.name, filter: alerts.filterText(a.filter), ...(alerts.hasFilter(a) ? { match: alerts.evalFilter(a.filter, vars).match } : { sonst: true }) }));
  const hits = alerts.pick(cands, vars);
  if (!hits.length) {
    log(`Erneut einspielen (${via}): kein Alert passt`);
    return { played: [], via, checks, reason: cands.length ? 'kein Alert passt' : 'kein aktiver Alert für diesen Auslöser' };
  }
  for (const def of hits) {
    const built = alerts.buildPlayable(def, vars);
    queue.enqueue({ play: built.play, name: def.name, source: 'eingespielt', media: built.media, vars, noHistory: true });
  }
  log(`Erneut eingespielt (${via}): ${hits.map((a) => a.name).join(', ')}`);
  return { played: hits.map((a) => a.name), via, checks };
}

/** Ziele mit Verwendung (für die Verwaltung: Umbenennen/Löschen) */
function targetsWithUsage() {
  const uses = (sel, id) => sel === targets.ALLE || (Array.isArray(sel) && sel.includes(id));
  return targets.list().map((t) => ({
    ...t,
    alerts: alerts.list().filter((a) => Array.isArray(a.targets) && a.targets.includes(t.id)).map((a) => a.name),
    overlays: overlays.list().filter((o) => Array.isArray(o.alertTargets) && o.alertTargets.includes(t.id)).map((o) => o.name),
    views: views.list().filter((v) => v.alerts.mode === 'alle' && uses(v.alerts.targets, t.id) && v.alerts.targets !== targets.ALLE).map((v) => v.name),
  }));
}

/**
 * Zentrale Leinwand geändert: Positionen (x/y) und Größen mit umrechnen – Alerts, Einzelansichten der Widgets,
 * Overlays auf der zentralen Leinwand (Widgets: Zoom bzw. Größenfelder, Medien: Größe)
 */
function convertLayouts(fx, fy, individual = canvas.individual()) {
  const f = Math.min(fx, fy);
  const r1 = (v) => Math.round(v * 10) / 10;
  const pos = (l, zoom = true) => {
    if (!l) return;
    l.x = r1(l.x * fx);
    l.y = r1(l.y * fy);
    if (zoom && l.scale && !l.w) l.scale = r1(l.scale * f);
    if (l.w) l.w = r1(l.w * f);
    if (l.h) l.h = r1(l.h * f);
  };
  const sizeFields = (w, values) => {
    if (!w || !w.size || !values) return;
    for (const k of [w.size.w, w.size.h]) if (Number.isFinite(Number(values[k]))) values[k] = Math.round(Number(values[k]) * f);
  };
  for (const a of alerts.rawData().alerts) { if (a.layout) { pos(a.layout.media); pos(a.layout.text); } }
  alerts.saveRaw();
  const ws = Object.fromEntries(widgets.list().map((w) => [w.id, w]));
  for (const w of Object.values(ws)) {
    const s = widgets.st(w.id);
    if (s.canvas && individual) continue; // eigene Leinwand
    // ohne gespeicherte Position folgt die Standard-Position der Leinwand von selbst
    if (s.layout) {
      const l = { ...s.layout };
      pos(l, !w.size);
      s.layout = l;
    }
    if (w.size) { s.settings = { ...(s.settings || {}) }; sizeFields(w, s.settings); }
  }
  for (const o of Object.values(overlays.rawData().overlays)) {
    if (o.canvas && individual) continue;
    for (const it of o.items || []) {
      if (it.kind === 'media') { pos(it.layout); continue; }
      if (it.inheritLayout) continue;
      const w = ws[it.widget];
      pos(it.layout, !(w && w.size));
      if (w && w.size) sizeFields(w, it.overrides);
    }
  }
  log(`Leinwand geändert: Positionen und Größen umgerechnet (×${fx.toFixed(3)} / ×${fy.toFixed(3)})`);
}

/** Medien in Widget-Einstellungen (Standard + Overlay-Überschreibungen, auch in Listen): Name -> [Fundstellen] */
function widgetMediaUsage() {
  const map = {};
  const add = (n, label) => { if (!(map[n] = map[n] || []).includes(label)) map[n].push(label); };
  const names = {};
  for (const w of widgets.list()) {
    names[w.id] = w.name;
    for (const r of widgets.refsOf(w.fields, w.settings, 'media')) add(r.value, `${w.name} → ${r.label}`);
  }
  for (const o of overlays.list()) {
    for (const it of o.items) {
      if (!Object.keys(it.overrides || {}).length) continue;
      const w = widgets.describe(it.widget);
      for (const r of widgets.refsOf(w.fields, it.overrides, 'media')) add(r.value, `Overlay ${o.name} → ${names[it.widget] || it.widget} → ${r.label}`);
    }
  }
  return map;
}
/** Datei oder Ordner ("Raids/") umbenannt: Alerts, Widget-Einstellungen, Overlays und Webansichten anpassen */
function renameMediaEverywhere(from, to) {
  alerts.renameMediaRefs(from, to);
  widgets.renameMediaRefs(from, to);
  overlays.renameMediaRefs(from, to);
  views.renameMediaRefs(from, to);
}
/** Dateien, die außerhalb der Verwaltung verschoben wurden (Freigabe, Explorer): Verweise nachziehen, wenn der Name eindeutig ist */
function healMovedMedia() {
  const have = new Set(media.list().map((f) => f.name));
  if (!have.size) return 0;
  const used = new Set([alerts.mediaUsage(), widgetMediaUsage(), overlays.mediaItemUsage(), views.mediaUsage()].flatMap((m) => Object.keys(m)));
  let n = 0;
  for (const name of used) {
    if (have.has(name) || media.isFolder(name)) continue;
    const found = media.locate(name);
    if (!found || found === name || media.baseName(found) !== media.baseName(name)) continue;
    renameMediaEverywhere(name, found);
    log(`Datei wurde verschoben: ${name} -> ${found} (Verweise angepasst)`);
    n++;
  }
  return n;
}

/** Ereignisliste von Streamer.bot (live) oder aus der Doku */
function sbeventsSources() {
  const st = chat.adminState();
  if (st.available) return st.available;
  const out = {};
  for (const t of sbevents.allDocTypes()) { const [s, e] = t.split('.'); (out[s] = out[s] || []).push(e); }
  return out;
}

/** Alerts und Ereignisse ins Stream-Protokoll schreiben und an Widgets weiterreichen */
function logEvent(kind, type, vars) {
  verlauf.activity();
  const entry = session.add(kind, type, vars);
  queue.broadcast('event', entry);
  return entry;
}

const page = (name) => path.join(cfg.PUBLIC_DIR, name);
const redirect = (res, to, headers = {}) => {
  res.writeHead(303, { Location: to, ...headers });
  res.end();
};
const clientIp = (req) => netfilter.normalizeIp(req.socket.remoteAddress);

// ------------------------------------------------------------ /alert
const RESERVED = new Set(['alert', 'alertName', 'video', 'media', 'file', 'text', 'volume', 'duration', 'style', 'token', 'key', 'vars']);

/**
 * Freigaben: Aktionen nur von freigegebenen Absendern (IP oder Schlüssel). Angemeldete Verwaltung darf immer.
 * Schlüssel per ?key=…, im JSON-Body "key" oder Header X-Alert-Key.
 */
function guardSender(req, url, body, what) {
  if (auth.isAuthed(req)) return;
  const key = (body && typeof body === 'object' && !Array.isArray(body) && body.key) || url.searchParams.get('key') || req.headers['x-alert-key'] || '';
  const r = senders.check(clientIp(req), key, what);
  if (!r.ok) throw new HttpError(403, 'Absender nicht freigegeben – in der Verwaltung unter „Freigaben“ freigeben oder einen Schlüssel (key=…) verwenden');
}

async function handleAlert(req, res, url) {
  const body = await readBody(req);
  const p = { ...Object.fromEntries(url.searchParams), ...(body && typeof body === 'object' && !Array.isArray(body) ? body : {}) };
  guardSender(req, url, body, `/alert?alert=${p.alert || p.alertName || (p.video ? 'video' : p.text ? 'text' : '')}`);
  const rawVars = p.vars && typeof p.vars === 'object' ? { ...p.vars } : {};
  for (const [k, v] of Object.entries(p)) if (!RESERVED.has(k) && typeof v !== 'object') rawVars[k] = v;
  const vars = alerts.cleanVars(rawVars);
  if (Object.keys(rawVars).length) { try { noteRoute(sourceToType(rawVars), 'link'); } catch (_) { /* egal */ } }
  const name = slugName(p.alert || p.alertName || '');
  if (name || p.video || p.text || vars.alertVideo || vars.alertText) logEvent('alert', name || 'direkt', vars);

  // 1) Angelegte Alerts mit diesem Link-Namen (mehrere möglich: Bedingungen, ohne Bedingung = „sonst“)
  if (name && alerts.hasLink(name)) {
    const all = alerts.linkCandidates(name, true);
    if (!all.length) {
      log(`Alert-Link „${name}“ empfangen, die Alerts hören aber nur auf den WebSocket – ignoriert`);
      return sendJson(res, 200, { ok: true, played: false, reason: 'Dieser Alert wird nur über den Streamer.bot-WebSocket ausgelöst (Quelle im Alert ändern)' });
    }
    for (const a of all) alerts.recordReceived(a, vars);
    const active = all.filter((a) => a.enabled);
    if (!active.length) {
      log(`Alert-Link „${name}“ empfangen, die Alerts sind aber deaktiviert`);
      return sendJson(res, 200, { ok: true, played: false, reason: 'deaktiviert' });
    }
    const hits = alerts.pick(active, vars);
    if (!hits.length) {
      log(`Alert-Link „${name}“: keine Bedingung erfüllt (${active.map((a) => `${a.name}: ${alerts.filterText(a.filter)}`).join(' · ')})`);
      return sendJson(res, 200, { ok: true, played: false, reason: 'keine Bedingung erfüllt' });
    }
    const out = [];
    const warnings = [];
    for (const def of hits) {
      const built = alerts.buildPlayable(def, vars);
      built.warnings.forEach((w) => { log(`Warnung (${def.name}): ${w}`); warnings.push(`${def.name}: ${w}`); });
      out.push({ name: def.name, ...queue.enqueue({ play: built.play, name: def.name, source: 'streamerbot', media: built.media, vars }) });
      feed.onAlert(def.name, feedOpts(def, built.play, vars));
      noteTrigger(def.name, 'link');
    }
    if (hits.length > 1) {
      notices.warn(`mehrfach|link:${name}|${hits.map((a) => a.name).join(',')}`, `${hits.length} Alerts auf einen Link (${name})`, {
        link: name, alerts: hits.map((a) => `${a.name}: ${alerts.filterText(a.filter)}`),
        hinweis: 'Alle passenden Alerts wurden abgespielt. Filter so einstellen, dass sie sich ausschließen (ein Alert ohne Filter gilt als „sonst“).',
      });
    }
    return sendJson(res, 200, { ok: true, played: true, ...out[0], alerts: out.map((x) => x.name), warnings });
  }

  // 2) Direktmodus: Video und/oder Text werden direkt mitgeschickt
  const directFile = p.video || p.media || p.file || vars.alertVideo || '';
  const directText = p.text !== undefined ? p.text : vars.alertText || '';
  if (directFile || String(directText).trim()) {
    if (directFile && !media.playable(directFile)) throw new HttpError(404, `Mediendatei nicht gefunden: ${directFile}`);
    const built = alerts.buildPlayable({
      text: directText,
      media: directFile ? [directFile] : [],
      volume: p.volume !== undefined ? p.volume : vars.alertVolume,
      duration: p.duration !== undefined ? p.duration : vars.alertDuration, // Sekunden
      style: p.style !== undefined ? p.style : vars.alertStyle,
      // HTML-Datei im Direktmodus: alle Variablen als URL-Parameter
      htmlParams: Object.keys(vars).slice(0, 50).map((k) => `${k}={${k}}`).join('&'),
    }, vars, '__direkt');
    const r = queue.enqueue({ play: built.play, name: null, source: 'direkt', media: built.media, vars });
    feed.onAlert('direkt', { text: built.play.text, vars });
    return sendJson(res, 200, { ok: true, played: true, ...r });
  }

  // 3) Unbekannter Name -> in der Verwaltung zum Anlegen anbieten
  if (name) {
    unknown.record('link', name, vars);
    log(`Unbekannter Alert „${name}“ empfangen (${Object.keys(vars).length} Variablen)`);
    throw new HttpError(404, `Alert „${name}“ ist nicht angelegt – in der Verwaltung unter „Empfangen, aber nicht angelegt“ anlegen`);
  }
  throw new HttpError(400, 'Parameter "alert" (Alert-Name) fehlt');
}

// ------------------------------------------------------------ /event und Widget-Startdaten
const EVENT_RESERVED = new Set(['type', 'event', 'eventType', 'data', 'vars', 'token', 'key']);

/** Ereignis ohne Anzeige: landet im Stream-Protokoll und geht an alle Widgets (z.B. "first-words" für Chatter) */
async function handleEvent(req, res, url) {
  const body = await readBody(req);
  const p = { ...Object.fromEntries(url.searchParams), ...(body && typeof body === 'object' && !Array.isArray(body) ? body : {}) };
  guardSender(req, url, body, `/event?type=${p.type || p.event || p.eventType || ''}`);
  const raw = p.data && typeof p.data === 'object' ? { ...p.data } : p.vars && typeof p.vars === 'object' ? { ...p.vars } : {};
  for (const [k, v] of Object.entries(p)) if (!EVENT_RESERVED.has(k) && typeof v !== 'object') raw[k] = v;
  const type = slugName(p.type || p.event || p.eventType || '');
  if (!type) throw new HttpError(400, 'Parameter "type" (Ereignistyp) fehlt');
  const entry = logEvent('event', type, alerts.cleanVars(raw));
  return sendJson(res, 200, { ok: true, id: entry.id, type });
}

async function widgetStartData(req, url) {
  const body = await readBody(req);
  const data = body && typeof body === 'object' && !Array.isArray(body) ? { ...body } : {};
  for (const [k, v] of url.searchParams) if (!(k in data)) data[k] = v;
  delete data.key; // Freigabe-Schlüssel ist keine Startvariable
  return data;
}

// ------------------------------------------------------------ Webansichten (/ansicht/<name>)
const DEVICE_COOKIE = 'alert_device';
function viewCtx(req) {
  return { admin: auth.isAuthed(req), scopes: auth.viewScopes(req), deviceToken: auth.parseCookies(req)[DEVICE_COOKIE] || '' };
}
/** Kopfzeilen der Chat-Ereignisse aus den Einstellungen des Chat-Widgets */
function chatEventTexts() {
  const chatW = widgets.list().find((w) => w.id === 'chat');
  const out = {};
  if (chatW) for (const [k, val] of Object.entries(chatW.settings || {})) if (/^ev[A-Z]/.test(k)) out[k] = val;
  return out;
}
/** Alles, was die Seite einer Ansicht braucht (ohne Passwort-Hash) */
function viewConfig(v, how) {
  const evTexts = chatEventTexts();
  return {
    view: views.publicView(v),
    access: how,
    buttons: v.access === 'geschuetzt', // Knöpfe nur in geschützten Ansichten
    chatEventTexts: evTexts,
    broadcaster: chat.status.broadcaster ? chat.status.broadcaster.name : '',
    version: cfg.VERSION,
  };
}
async function runViewButton(el) {
  const s = el.settings;
  switch (s.aktion) {
    case 'sb':
      if (!s.sbAktion && !s.sbAktionName) throw new HttpError(400, 'Keine Streamer.bot-Aktion gewählt');
      await chat.doAction(s.sbAktion, s.sbAktionName);
      return `Streamer.bot: „${s.sbAktionName || s.sbAktion}“ ausgeführt`;
    case 'pause': queue.setPaused(true); return 'Alerts pausiert';
    case 'resume': queue.setPaused(false); return 'Alerts fortgesetzt';
    case 'pausetoggle': {
      const p = !queue.snapshot().paused;
      queue.setPaused(p);
      return p ? 'Alerts pausiert' : 'Alerts fortgesetzt';
    }
    case 'skip': return queue.skip() ? 'Alert übersprungen' : 'Kein Alert läuft';
    case 'replay': {
      const h = queue.snapshot().history.find((x) => x.source !== 'test' && x.source !== 'wiederholt');
      if (!h) throw new HttpError(404, 'Noch kein Alert im Verlauf');
      queue.replay(h.id);
      return `„${h.name || 'Alert'}“ wird wiederholt`;
    }
    case 'widgetStart':
    case 'widgetStop':
    case 'widgetToggle': {
      if (!s.widget) throw new HttpError(400, 'Kein Widget gewählt');
      const r = s.aktion === 'widgetStart' ? widgets.start(s.widget, {}) : s.aktion === 'widgetStop' ? widgets.stop(s.widget) : widgets.toggle(s.widget, {});
      return r && r.running === false ? 'Widget gestoppt' : 'Widget gestartet';
    }
    case 'chatClear': chat.clearHistory(); return 'Chat geleert';
    case 'viewsClear': {
      const what = { chat: s.leerenChat !== false, entries: s.leerenListe !== false, counters: s.leerenZaehler === true };
      if (!what.chat && !what.entries && !what.counters) throw new HttpError(400, 'Am Knopf ist nichts zum Leeren ausgewählt');
      feed.resetViews(what);
      return `Webansichten geleert (${[what.chat && 'Chat', what.entries && 'Ereignisliste', what.counters && 'Zähler'].filter(Boolean).join(', ')})`;
    }
    default: throw new HttpError(400, 'Unbekannte Aktion');
  }
}
async function handleView(req, res, url, name, sub) {
  const M = req.method;
  const v = views.get(name);
  const off = !views.isEnabled();
  if (!sub) {
    if (off || !v) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Webansicht</title>
        <body style="background:#0e0e10;color:#efeff1;font:18px system-ui;display:grid;place-items:center;height:100vh;margin:0">
        <p>${off ? 'Webansichten sind ausgeschaltet.' : 'Diese Webansicht gibt es nicht.'}</p>`);
    }
    return media.serveFile(req, res, page('view.html')); // Seite prüft den Zugriff selbst über /config
  }
  if (off || !v) throw new HttpError(404, off ? 'Webansichten sind ausgeschaltet' : 'Webansicht nicht gefunden');
  const ip = clientIp(req);
  // Anmelden mit Admin-Passwort oder dem Passwort der Ansicht
  if (sub === 'login' && M === 'POST') {
    if (req.headers['x-view'] !== '1') throw new HttpError(403, 'Fehlender Header');
    const b = await readBody(req, 8 * 1024);
    if (auth.blocked(ip)) throw new HttpError(429, 'Zu viele Fehlversuche – bitte eine Minute warten');
    const admin = auth.passwordMatches(b.password);
    const own = !admin && views.pwMatches(v.pwHash, b.password);
    auth.recordAttempt(ip, admin || own, `Anmeldung an Webansicht „${v.slug}“`);
    if (!admin && !own) throw new HttpError(401, 'Passwort falsch');
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.viewCookie(req, admin ? '*' : v.slug) });
  }
  // Gerät freigeben lassen
  if (sub === 'geraet' && M === 'POST') {
    if (req.headers['x-view'] !== '1') throw new HttpError(403, 'Fehlender Header');
    await readBody(req, 1024);
    return sendJson(res, 200, { ok: true, ...views.request(v.slug, req.headers['user-agent'], ip) });
  }
  let m;
  if ((m = /^geraet\/([a-f0-9]{32})$/.exec(sub)) && M === 'GET') {
    const r = views.poll(m[1]);
    if (r.status === 'freigegeben') {
      return sendJson(res, 200, { ok: true, status: r.status }, {
        'Set-Cookie': `${DEVICE_COOKIE}=${r.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${400 * 86400}`,
      });
    }
    return sendJson(res, 200, { ok: true, status: r.status });
  }
  const acc = views.access(v, viewCtx(req));
  if (sub === 'config' && M === 'GET') {
    if (!acc.ok) {
      return sendJson(res, 200, { ok: true, locked: true, name: v.name, hasPassword: !!v.pwHash, adminLogin: auth.enabled() }, { 'Cache-Control': 'no-store' });
    }
    return sendJson(res, 200, { ok: true, ...viewConfig(v, acc.how) }, { 'Cache-Control': 'no-store' });
  }
  if (!acc.ok) throw new HttpError(401, 'Nicht freigegeben');
  if (sub === 'daten' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...feed.snapshot(), queue: queue.publicState(), chat: chat.getHistory(150).filter((m) => (m.at || 0) > feed.chatSince()) }, { 'Cache-Control': 'no-store' });
  }
  if (sub === 'knopf' && M === 'POST') {
    if (req.headers['x-view'] !== '1') throw new HttpError(403, 'Fehlender Header');
    if (v.access !== 'geschuetzt') throw new HttpError(403, 'Knöpfe funktionieren nur in geschützten Webansichten');
    const b = await readBody(req, 4 * 1024);
    const el = v.elements.find((e) => e.id === String(b.id || '') && e.type === 'button');
    if (!el) throw new HttpError(404, 'Knopf nicht gefunden');
    const msg = await runViewButton(el);
    log(`Webansicht „${v.slug}“: Knopf „${el.settings.beschriftung}“ – ${msg}`);
    return sendJson(res, 200, { ok: true, message: msg });
  }
  throw new HttpError(404, 'Unbekannte Route');
}

// ------------------------------------------------------------ Verwaltungs-API
async function handleApi(req, res, url, p) {
  if (!auth.isAuthed(req)) throw new HttpError(401, 'Nicht angemeldet');
  // Schutz gegen fremde Seiten (CSRF): schreibende Aufrufe nur mit eigenem Header
  if (req.method !== 'GET' && req.headers['x-admin'] !== '1') throw new HttpError(403, 'Fehlender Header');
  const M = req.method;

  if (p === '/api/info' && M === 'GET') {
    return sendJson(res, 200, {
      ok: true, version: cfg.VERSION, maxUploadMb: cfg.MAX_UPLOAD_MB,
      defaultDuration: cfg.DEFAULT_DURATION / 1000, maxDuration: cfg.MAX_ALERT_MS / 1000, defaultLayout: alerts.DEFAULT_LAYOUT, endTolerance: alerts.END_TOLERANCE,
      publicUrl: serverSettings.publicUrl, canvas: canvas.state(), targets: targets.list(), moneyEvents: feed.MONEY_EVENTS,
    });
  }
  if (p === '/api/settings/public-url' && M === 'POST') {
    const b = await readBody(req);
    // auto = erste Anmeldung: nur setzen, wenn noch keine Adresse gespeichert ist
    if (!(b.auto && serverSettings.publicUrl)) {
      serverSettings.publicUrl = cleanBaseUrl(b.url);
      writeJsonAtomic(SERVER_FILE, serverSettings);
      log(`Server-Adresse für Links: ${serverSettings.publicUrl || '(aus dem Browser)'}`);
    }
    return sendJson(res, 200, { ok: true, publicUrl: serverSettings.publicUrl });
  }
  if (p === '/api/state' && M === 'GET') {
    lastAdminSeen = Date.now();
    const ss = senders.state();
    return sendJson(res, 200, {
      ok: true, version: cfg.VERSION, ...queue.snapshot(), unknown: unknown.state(),
      senders: { enforce: ss.enforce, unknown: ss.unknown.length },
      notices: notices.counts(),
      update: update.state(),
    });
  }

  // --- Alerts
  if (p === '/api/alerts' && M === 'GET') return sendJson(res, 200, { ok: true, alerts: alerts.list() });
  if (p === '/api/alerts/save' && M === 'POST') {
    const b = await readBody(req);
    const a = alerts.save(b.originalName || null, b.alert || {});
    log(`Alert „${a.name}“ gespeichert`);
    // Überschneidungen mit anderen Alerts auf dasselbe Ereignis
    const overlaps = alerts.overlapsFor(a);
    for (const o of overlaps) {
      const pair = [a.name, o.name].sort();
      notices.warn(`ueberschneidung|${o.via}|${pair.join(',')}`, `Alerts „${pair[0]}“ und „${pair[1]}“ können gleichzeitig auslösen (${o.via})`, {
        ausloeser: o.via, alerts: [`${a.name}: ${alerts.filterText(a.filter)}`, `${o.name}: ${o.filter}`],
        hinweis: 'Die Filter schließen sich nicht aus – es spielen beide. Ein Alert ohne Filter gilt als „sonst“ (nur wenn kein gefilterter passt).',
      });
    }
    if (b.infoId) {
      const i = notices.list().infos.find((x) => x.id === String(b.infoId));
      notices.alertDone(String(b.infoId), a.name, i && i.kind === 'geaendert' ? infoAlerts(i) : []);
    }
    return sendJson(res, 200, { ok: true, alert: a, overlaps });
  }
  if (p === '/api/alerts/delete' && M === 'POST') {
    const b = await readBody(req);
    alerts.remove(b.name);
    log(`Alert „${b.name}“ gelöscht`);
    return sendJson(res, 200, { ok: true });
  }
  if ((p === '/api/alerts/render' || p === '/api/alerts/live') && M === 'POST') {
    const b = await readBody(req);
    const def = alerts.normalize(b.alert || {}, null, { requireName: false });
    const vars = alerts.cleanVars(b.vars);
    const built = alerts.buildPlayable(def, vars, `test:${def.name}`);
    if (p === '/api/alerts/render') {
      return sendJson(res, 200, { ok: true, alert: { id: `vorschau-${Date.now()}`, ...built.play }, warnings: built.warnings });
    }
    const r = queue.enqueue({ play: built.play, name: def.name || null, source: 'test', media: built.media, vars });
    return sendJson(res, 200, { ok: true, ...r, warnings: built.warnings });
  }
  if (p === '/api/unknown' && M === 'GET') return sendJson(res, 200, { ok: true, ...unknown.state(), confirmed: unknown.confirmedList() });
  if (p === '/api/unknown' && M === 'POST') {
    // { act: confirm | unconfirm | drop, kind: link | ws, id }
    const b = await readBody(req);
    const kind = b.kind === 'ws' ? 'ws' : 'link';
    const id = String(b.id || '');
    if (b.act === 'confirm') unknown.confirm(kind, id);
    else if (b.act === 'unconfirm') unknown.unconfirm(kind, id);
    else if (b.act === 'drop') unknown.drop(kind, id);
    else throw new HttpError(400, 'Unbekannte Aktion');
    return sendJson(res, 200, { ok: true, ...unknown.state(), confirmed: unknown.confirmedList() });
  }
  if (p === '/api/streamerbot/select-typical' && M === 'POST') {
    // „Typische Alert-Ereignisse anhaken“ (erlaubte Quellen, ohne Commands/Chat)
    const TYPICAL = /^(Follow|Cheer|Sub|ReSub|GiftSub|GiftBomb|Raid|RewardRedemption|HypeTrainStart|HypeTrainLevelUp|HypeTrainEnd|ShoutoutReceived|ShoutoutCreated|NewSubscriber|SuperChat|SuperSticker|MembershipGift|NewSponsor|GiftSubscription|Subscription|Resubscription|Donation|Tip|KofiDonation)$/;
    const types = [...knownSbSet()].filter((t) => { const [src, ev] = t.split('.'); return chat.sourceEnabled(src) && TYPICAL.test(ev) && !unknown.isNoisy(t); });
    const sel = chat.selectTypes(types);
    scheduleRecheck();
    return sendJson(res, 200, { ok: true, added: types, selected: sel });
  }

  // --- Warteschlange & Verlauf
  if (p === '/api/queue/pause' && M === 'POST') {
    const b = await readBody(req);
    queue.setPaused(!!b.paused);
    return sendJson(res, 200, { ok: true, paused: !!b.paused });
  }
  if (p === '/api/queue/remove' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: queue.removeQueued(String(b.id || '')) });
  }
  if (p === '/api/queue/skip' && M === 'POST') return sendJson(res, 200, { ok: true, skipped: queue.skip() });
  if (p === '/api/queue/clear' && M === 'POST') return sendJson(res, 200, { ok: true, removed: queue.clear() });
  // Aus dem Archiv erneut einspielen: wie neu empfangen durch die heutigen Alerts, live, ohne Verlaufseintrag
  if (p === '/api/reinject' && M === 'POST') return sendJson(res, 200, { ok: true, ...reinject(await readBody(req)) });
  if (p === '/api/history/replay' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, ...queue.replay(String(b.id || '')) });
  }
  if (p === '/api/history/clear' && M === 'POST') {
    queue.clearHistory();
    return sendJson(res, 200, { ok: true });
  }

  // --- Sicherung (nur Verwaltung – nicht über MCP oder Webansichten)
  if (p === '/api/backup' && M === 'GET') return sendJson(res, 200, { ok: true, ...sicherung.state() });
  if (p === '/api/backup/download' && M === 'GET') {
    const parts = url.searchParams.get('parts') || '';
    return sicherung.download(res, { parts, credentials: url.searchParams.get('credentials') !== '0' });
  }
  if (p === '/api/backup/file' && M === 'GET') return sicherung.serveFile(res, url.searchParams.get('name'));
  if (p === '/api/backup/upload' && (M === 'PUT' || M === 'POST')) return sendJson(res, 200, { ok: true, ...(await sicherung.receiveUpload(req)) });
  if (p.startsWith('/api/backup/') && M === 'POST') {
    const action = p.slice('/api/backup/'.length);
    const b = await readBody(req);
    if (action === 'settings') return sendJson(res, 200, { ok: true, auto: sicherung.setAuto(b.auto || {}) });
    if (action === 'save') return sendJson(res, 200, { ok: true, ...(await sicherung.saveNow({ parts: b.parts, credentials: b.credentials !== false })) });
    if (action === 'inspect') return sendJson(res, 200, { ok: true, ...sicherung.inspect(b.file) });
    if (action === 'delete') { sicherung.remove(b.file); return sendJson(res, 200, { ok: true }); }
    if (action === 'restore' || action === 'undo') {
      const r = action === 'undo' ? await sicherung.undo() : await sicherung.restore({ upload: b.upload, file: b.file }, b.parts, b.mode);
      sendJson(res, 200, { ok: true, ...r });
      restartSoon();
      return;
    }
  }

  // --- Medien
  if (p === '/api/media' && M === 'GET') {
    const healed = healMovedMedia();
    const usage = alerts.mediaUsage();
    const wUsage = widgetMediaUsage();
    const oUsage = overlays.mediaItemUsage();
    const vUsage = views.mediaUsage();
    const dirRefs = Object.keys(usage).filter(media.isFolder); // Alerts, die einen ganzen Ordner nutzen
    const files = media.list().map((f) => ({
      ...f, usedBy: usage[f.name] || [], usedByWidgets: wUsage[f.name] || [], usedByOverlays: oUsage[f.name] || [], usedByViews: vUsage[f.name] || [],
      usedByFolder: [...new Set(dirRefs.filter((d) => f.name.startsWith(d)).flatMap((d) => usage[d]))],
    }));
    const folders = media.folders().map((name) => ({ name, usedBy: usage[`${name}/`] || [] }));
    return sendJson(res, 200, { ok: true, files, folders, healed, exts: media.EXTS, maxUploadMb: cfg.MAX_UPLOAD_MB });
  }
  if (p === '/api/media/folder' && M === 'POST') {
    // action: create { name } | rename { from, to } | delete { name } – Pfade ohne "/" am Ende
    const b = await readBody(req);
    if (b.action === 'create') {
      const r = media.createFolder(b.name);
      if (r.exists && b.strict) throw new HttpError(409, `Den Ordner „${r.name}“ gibt es schon`);
      log(`Medien-Ordner angelegt: ${r.name}`);
      return sendJson(res, 200, { ok: true, ...r });
    }
    if (b.action === 'rename') {
      const from = String(b.from || '').replace(/\/+$/, '');
      const to = media.renameFolder(from, b.to);
      if (to !== from) renameMediaEverywhere(`${from}/`, `${to}/`);
      log(`Medien-Ordner umbenannt: ${from} -> ${to}`);
      return sendJson(res, 200, { ok: true, name: to });
    }
    if (b.action === 'delete') {
      const name = media.removeFolder(b.name);
      alerts.removeMediaRefs(`${name}/`);
      log(`Medien-Ordner gelöscht: ${name}`);
      return sendJson(res, 200, { ok: true });
    }
    throw new HttpError(400, 'Unbekannte Aktion');
  }
  if (p === '/api/media/move' && M === 'POST') {
    // mehrere Dateien in einen Ordner ('' = Hauptordner); was dort schon gleich heißt, bleibt liegen
    const b = await readBody(req);
    const folder = String(b.folder || '').replace(/^\/+|\/+$/g, '');
    const moved = [];
    const failed = [];
    for (const from of (Array.isArray(b.names) ? b.names : []).map(String)) {
      try {
        const to = media.rename(from, [folder, media.baseName(from)].filter(Boolean).join('/'));
        if (to !== from) { renameMediaEverywhere(from, to); moved.push(to); }
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        failed.push({ name: from, error: e.message });
      }
    }
    if (moved.length) log(`${moved.length} Datei(en) nach „${folder || 'Hauptordner'}“ verschoben`);
    return sendJson(res, 200, { ok: true, moved, failed });
  }
  if (p === '/api/media/check' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...media.checkName(url.searchParams.get('name')) });
  }
  if (p === '/api/media/upload' && (M === 'PUT' || M === 'POST')) {
    const r = await media.saveUpload(req, url.searchParams.get('name'), url.searchParams.get('overwrite') === '1');
    log(`Upload: ${r.name} (${(r.size / 1048576).toFixed(1)} MB${r.replaced ? ', ersetzt' : ''})`);
    return sendJson(res, 200, { ok: true, ...r });
  }
  if (p === '/api/media/rename' && M === 'POST') {
    const b = await readBody(req);
    const to = media.rename(String(b.from || ''), String(b.to || ''));
    renameMediaEverywhere(String(b.from), to);
    log(`Datei umbenannt: ${b.from} -> ${to}`);
    return sendJson(res, 200, { ok: true, name: to });
  }
  if (p === '/api/media/delete' && M === 'POST') {
    const b = await readBody(req);
    media.remove(String(b.name || ''));
    alerts.removeMediaRefs(String(b.name));
    overlays.removeMediaFile(String(b.name));
    log(`Datei gelöscht: ${b.name}`);
    return sendJson(res, 200, { ok: true });
  }

  // --- Widgets
  if (p === '/api/widgets' && M === 'GET') return sendJson(res, 200, { ok: true, widgets: widgets.list().map((w) => ({ ...w, usedIn: overlays.usage(w.id) })) });
  if (p === '/api/widgets/upload' && (M === 'PUT' || M === 'POST')) {
    const buf = await readRaw(req, cfg.MAX_WIDGET_MB * 1048576 + 1048576);
    const w = widgets.installZip(buf, url.searchParams.get('id') || '', url.searchParams.get('overwrite') === '1');
    return sendJson(res, 200, { ok: true, widget: w });
  }
  if (p === '/api/overlay-media/control' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, ...mediaControl(String(b.name || ''), String(b.action || 'toggle')) });
  }
  if (p === '/api/overlay-media/state' && M === 'GET') return sendJson(res, 200, { ok: true, running: mediaRunning });
  if (p === '/api/widgets/event-options' && M === 'GET') {
    // Auswahl für Felder vom Typ "event": Streamer.bot-Arten (erlaubte Quellen), Stream-Protokoll-Typen, Alert-Namen
    const protocol = [...new Set(Object.keys(session.summary().types || {}).map((k) => k.split(':').slice(1).join(':')).filter(Boolean))].sort();
    return sendJson(res, 200, {
      ok: true, sb: sbevents.library().map((t) => t.type), known: [...knownSbSet()].sort(), protocol, alerts: alerts.list().map((a) => a.name).sort(),
    });
  }
  if (p.startsWith('/api/widgets/') && M === 'POST') {
    const action = p.slice('/api/widgets/'.length);
    const b = await readBody(req);
    if (action === 'start') return sendJson(res, 200, { ok: true, ...widgets.start(b.id, b.startData) });
    if (action === 'stop') return sendJson(res, 200, { ok: true, ...widgets.stop(b.id) });
    if (action === 'settings') return sendJson(res, 200, { ok: true, settings: widgets.saveSettings(b.id, b.settings) });
    if (action === 'options') return sendJson(res, 200, { ok: true, widget: widgets.setOptions(b.id, b.options) });
    if (action === 'delete') {
      widgets.remove(b.id);
      overlays.removeWidget(slugName(b.id));
      return sendJson(res, 200, { ok: true });
    }
  }

  // --- Overlays (Zusammenstellungen)
  if (p === '/api/overlays' && M === 'GET') {
    const ws = widgets.list().map((w) => ({ ...w, usedIn: overlays.usage(w.id) }));
    return sendJson(res, 200, { ok: true, overlays: overlays.list(), widgets: ws });
  }
  if (p === '/api/overlays/create' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, overlay: overlays.create(b.name, b.copyFrom) });
  }
  if (p === '/api/overlays/rename' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, overlay: overlays.rename(b.from, b.to) });
  }
  if (p === '/api/overlays/delete' && M === 'POST') {
    const b = await readBody(req);
    overlays.remove(b.name);
    return sendJson(res, 200, { ok: true });
  }
  if (p.startsWith('/api/overlays/') && M === 'PUT') {
    const name = decodeURIComponent(p.slice('/api/overlays/'.length));
    return sendJson(res, 200, { ok: true, overlay: overlays.put(name, await readBody(req, 2 * 1024 * 1024)) });
  }

  // --- Stream-Protokoll
  if (p === '/api/session' && M === 'GET') return sendJson(res, 200, { ok: true, ...session.summary({ offset: parseInt(url.searchParams.get('offset') || '0', 10), limit: parseInt(url.searchParams.get('limit') || '500', 10) }) });
  // --- Alert-Ziele
  if (p === '/api/targets' && M === 'GET') return sendJson(res, 200, { ok: true, targets: targetsWithUsage() });
  if (p === '/api/targets' && M === 'POST') {
    const b = await readBody(req);
    if (b.act === 'add') targets.add(b.name);
    else if (b.act === 'rename') targets.rename(String(b.id || ''), b.name);
    else if (b.act === 'delete') {
      const id = String(b.id || '');
      targets.remove(id);
      alerts.removeTarget(id);
      overlays.removeTarget(id);
      views.removeTarget(id);
    } else throw new HttpError(400, 'Unbekannte Aktion');
    return sendJson(res, 200, { ok: true, targets: targetsWithUsage() });
  }
  // --- Leinwand (Auflösung)
  if (p === '/api/canvas' && M === 'GET') return sendJson(res, 200, { ok: true, ...canvas.state() });
  if (p === '/api/canvas' && M === 'POST') {
    const b = await readBody(req);
    const wasIndividual = canvas.individual();
    const r = canvas.set({ w: b.w, h: b.h, individual: b.individual });
    if (r.changed && b.convert) convertLayouts(r.after.w / r.before.w, r.after.h / r.before.h, wasIndividual);
    // Overlays und Widgets neu an die Overlay-Seiten (Leinwand hat sich geändert)
    overlays.saveRaw();
    widgets.saveNow();
    return sendJson(res, 200, { ok: true, ...canvas.state(), converted: !!(r.changed && b.convert) });
  }
  // --- Updates
  if (p === '/api/update' && M === 'GET') return sendJson(res, 200, { ok: true, ...update.state(), result: update.lastResult() });
  if (p === '/api/update' && M === 'POST') {
    const b = await readBody(req);
    if (b.act === 'check') return sendJson(res, 200, { ok: true, ...(await update.check()) });
    if (b.act === 'later') return sendJson(res, 200, { ok: true, ...update.later() });
    if (b.act === 'settings') return sendJson(res, 200, { ok: true, ...(await update.setSettings(b)) });
    if (b.act === 'install') return sendJson(res, 200, { ok: true, request: update.install('von Hand in der Verwaltung') });
    throw new HttpError(400, 'Unbekannte Aktion');
  }
  // --- Neu in dieser Version, mitgelieferte Widgets
  if (p === '/api/news' && M === 'GET') return sendJson(res, 200, { ok: true, ...news.state(examples.offers()) });
  if (p === '/api/news' && M === 'POST') {
    const b = await readBody(req);
    if (b.act === 'seen') news.seen();
    else if (b.act === 'dismiss') examples.dismiss(slugName(b.id));
    else if (b.act === 'apply') {
      const id = slugName(b.id);
      const o = examples.needOffer(id);
      // alter Stand lässt sich unter „KI-Zugriff“ wiederherstellen
      const m = backups.create('beispiel-widget', `Widget „${o.name}“: mitgelieferte Fassung ${o.version} übernommen`, [{ path: examples.ownDir(id), dir: true }]);
      if (m.items.some((it) => it.skipped) && !b.force) throw new HttpError(409, 'Der Widget-Ordner ist zu groß für eine Sicherung', { tooBig: true });
      examples.apply(id);
      widgets.saveNow();
    } else throw new HttpError(400, 'Unbekannte Aktion');
    return sendJson(res, 200, { ok: true, ...news.state(examples.offers()) });
  }
  // --- Verlauf und Archiv
  if (p === '/api/verlauf' && M === 'GET') return sendJson(res, 200, { ok: true, ...verlauf.state() });
  if (p === '/api/verlauf/list' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...verlauf.read(url.searchParams.get('list'), url.searchParams.get('source') || 'aktuell', { offset: url.searchParams.get('offset'), limit: url.searchParams.get('limit'), type: url.searchParams.get('type') || '' }) });
  }
  if (p === '/api/verlauf/file' && M === 'GET') return verlauf.serveFile(res, url.searchParams.get('name'));
  if (p.startsWith('/api/verlauf/') && M === 'POST') {
    const action = p.slice('/api/verlauf/'.length);
    const b = await readBody(req);
    if (action === 'settings') return sendJson(res, 200, { ok: true, settings: verlauf.setSettings(b) });
    if (action === 'archive') return sendJson(res, 200, { ok: true, archive: await verlauf.archive('Jetzt archivieren (von Hand)') });
    if (action === 'load') return sendJson(res, 200, { ok: true, loaded: verlauf.load(String(b.file || ''), b.lists) });
    if (action === 'unload') { verlauf.unload(); return sendJson(res, 200, { ok: true }); }
    if (action === 'delete') { verlauf.remove(String(b.file || '')); return sendJson(res, 200, { ok: true }); }
  }
  if (p === '/api/session/reset' && M === 'POST') {
    const removed = session.reset();
    queue.broadcast('session-reset', { at: Date.now() });
    return sendJson(res, 200, { ok: true, removed });
  }

  // --- Aussehen
  if (p === '/api/css' && M === 'GET') {
    let css = '';
    try {
      css = fs.readFileSync(CSS_FILE, 'utf8');
    } catch { /* leer */ }
    return sendJson(res, 200, { ok: true, css });
  }
  if (p === '/api/css' && M === 'PUT') {
    const css = (await readRaw(req, 512 * 1024)).toString('utf8');
    try {
      fs.writeFileSync(CSS_FILE, css);
    } catch (e) {
      throw new HttpError(500, `custom.css konnte nicht gespeichert werden (${e.code}) – config-Ordner als Read/Write mounten`);
    }
    queue.reloadCss();
    log('custom.css gespeichert');
    return sendJson(res, 200, { ok: true });
  }

  // --- Chat (Streamer.bot)
  if (p === '/api/chat' && M === 'GET') return sendJson(res, 200, { ok: true, ...chat.adminState() });
  if (p === '/api/chat/settings' && M === 'POST') {
    const r = chat.saveSettings(await readBody(req));
    scheduleRecheck();
    return sendJson(res, 200, { ok: true, ...r });
  }
  if (p === '/api/chat/test' && M === 'POST') return sendJson(res, 200, { ok: true, message: chat.testMessage(await readBody(req)) });
  if (p === '/api/chat/clear' && M === 'POST') {
    chat.clearHistory();
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/chat/emotes/reload' && M === 'POST') {
    await chat.loadThirdPartyEmotes();
    return sendJson(res, 200, { ok: true, ...chat.adminState() });
  }

  // --- KI-Schnittstelle (MCP)
  if (p === '/api/mcp' && M === 'GET') return sendJson(res, 200, { ok: true, ...mcp.adminState() });
  if (p === '/api/mcp/settings' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, ...mcp.setOptions({ level: b.level, live: b.live }) });
  }
  if (p === '/api/mcp/token' && M === 'POST') return sendJson(res, 200, { ok: true, ...mcp.regenerateToken() });
  if (p === '/api/mcp/activity/clear' && M === 'POST') {
    mcp.clearActivity();
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/mcp/restore' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, ...backups.restore(String(b.id || '')) });
  }
  if ((p === '/api/mcp/extension.mcpb' || p === '/api/mcp/bridge.js') && M === 'GET') {
    const host = String(req.headers.host || `localhost:${cfg.PORT}`).replace(/[^A-Za-z0-9.:\-[\]]/g, '');
    const bridge = fs.readFileSync(path.join(cfg.DEFAULTS_DIR, 'mcp-bridge.js'), 'utf8');
    if (p.endsWith('bridge.js')) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Content-Disposition': 'attachment; filename="alert-server-mcp-bridge.js"' });
      return res.end(bridge);
    }
    return sendExtension(res, host, bridge);
  }

  // --- Streamer.bot (zentral)
  if (p === '/api/streamerbot' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...chat.adminState(), docs: sbevents.docsInfo(), docSources: sbeventsSources() });
  }
  if (p === '/api/streamerbot/events' && M === 'GET') {
    return sendJson(res, 200, { ok: true, total: sbevents.storeCount(), events: sbevents.events({ type: url.searchParams.get('type') || '', limit: parseInt(url.searchParams.get('limit') || '100', 10), offset: parseInt(url.searchParams.get('offset') || '0', 10) }) });
  }
  if (p === '/api/streamerbot/events/clear' && M === 'POST') { await readBody(req); sbevents.clear(); return sendJson(res, 200, { ok: true }); }
  if (p === '/api/streamerbot/library' && M === 'GET') {
    const t = url.searchParams.get('type');
    return sendJson(res, 200, t ? { ok: true, entry: sbevents.libraryEntry(t) } : { ok: true, library: sbevents.library() });
  }
  if (p === '/api/streamerbot/request' && M === 'POST') {
    const b = await readBody(req);
    if (b.op === 'status') {
      const [info, bc] = await Promise.all([chat.sbRequest('GetInfo').catch((e) => ({ fehler: e.message })), chat.sbRequest('GetBroadcaster').catch((e) => ({ fehler: e.message }))]);
      return sendJson(res, 200, { ok: true, result: { info, broadcaster: bc } });
    }
    if (b.op === 'actions') return sendJson(res, 200, { ok: true, result: { actions: await chat.getActions() } });
    if (b.op === 'doAction') {
      const v = String(b.action || '').trim();
      if (!v) throw new HttpError(400, 'Name oder ID der Aktion fehlt');
      const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) || b.byId === true;
      await chat.doAction(isId ? v : '', isId ? '' : v);
      log(`Streamer.bot-Aktion „${v}“ aus der Verwaltung ausgelöst`);
      return sendJson(res, 200, { ok: true, result: { ausgefuehrt: v } });
    }
    if (b.op === 'credits') return sendJson(res, 200, { ok: true, result: await chat.credits(['get', 'test', 'clear'].includes(b.mode) ? b.mode : 'get') });
    throw new HttpError(400, 'Unbekannte Anfrage');
  }
  if (p === '/api/notices' && M === 'GET') return sendJson(res, 200, { ok: true, ...noticeList() });
  if (p === '/api/notices' && M === 'POST') {
    const b = await readBody(req);
    if (b.act === 'confirm') notices.confirm(String(b.id || ''));
    else if (b.act === 'confirmAll') notices.confirmAll(b.kind === 'info' ? 'info' : 'warnung');
    else throw new HttpError(400, 'Unbekannte Aktion');
    return sendJson(res, 200, { ok: true, ...noticeList(), counts: notices.counts() });
  }
  if (p === '/api/alerts/ws-test' && M === 'POST') {
    const b = await readBody(req);
    const def = alerts.normalize(b.alert || {}, null, { requireName: false });
    if (!def.wsEvent) throw new HttpError(400, 'Kein Streamer.bot-Ereignis gewählt');
    const ev = sbevents.latest(def.wsEvent);
    const flat = ev ? sbevents.flatten(ev.data) : sbevents.example(def.wsEvent);
    const check = alerts.evalFilter(def.filter, flat);
    const built = alerts.buildPlayable(def, alerts.cleanVars(flat), '__wstest');
    return sendJson(res, 200, {
      ok: true, from: ev ? 'ereignis' : 'beispiel', at: ev ? ev.at : null, ...check,
      alert: { id: 'wstest-' + Date.now(), ...built.play }, warnings: built.warnings,
    });
  }

  // --- Freigaben
  if (p === '/api/senders' && M === 'GET') return sendJson(res, 200, { ok: true, ...senders.state(), yourIp: clientIp(req) });
  if (p === '/api/senders' && M === 'POST') {
    const b = await readBody(req);
    const r = {};
    switch (b.act) {
      case 'enforce': senders.setEnforce(!!b.on); break;
      case 'approve': senders.approveIp(String(b.id || ''), b.name); break;
      case 'addIp': senders.addIp(b.ip, b.name); break;
      case 'createKey': r.created = senders.createKey(b.name); break;
      case 'regenerate': r.created = senders.regenerate(String(b.id || '')); break;
      case 'rename': senders.rename(String(b.id || ''), b.name); break;
      case 'revoke': senders.revoke(String(b.id || '')); break;
      case 'ignore': senders.ignore(String(b.id || '')); break;
      case 'unignore': senders.unignore(String(b.ip || '')); break;
      default: throw new HttpError(400, 'Unbekannte Aktion');
    }
    return sendJson(res, 200, { ok: true, ...r, ...senders.state() });
  }

  // --- Webansichten
  if (p === '/api/views' && M === 'GET') {
    return sendJson(res, 200, {
      ok: true, enabled: views.isEnabled(), views: views.list().map(views.publicView), types: viewtypes.describe(),
      devices: views.devices(), requests: views.pending(), sbState: chat.status.state,
      overlays: overlays.list().map((o) => o.name), widgets: widgets.list().map((w) => ({ id: w.id, name: w.name })),
      alerts: alerts.list().map((a) => a.name), chatEventTexts: chatEventTexts(),
      broadcaster: chat.status.broadcaster ? chat.status.broadcaster.name : '',
    });
  }
  if (p === '/api/views/daten' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...feed.snapshot(), queue: queue.publicState(), chat: chat.getHistory(150).filter((m) => (m.at || 0) > feed.chatSince()) });
  }
  if (p === '/api/views/reset' && M === 'POST') {
    const b = await readBody(req);
    feed.resetViews({ chat: !!b.chat, entries: !!b.entries, counters: !!b.counters });
    log(`Webansichten geleert (Chat ${b.chat ? 'ja' : 'nein'}, Ereignisliste ${b.entries ? 'ja' : 'nein'}, Zähler ${b.counters ? 'ja' : 'nein'})`);
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/views/enabled' && M === 'POST') {
    const b = await readBody(req);
    views.setEnabled(!!b.enabled);
    return sendJson(res, 200, { ok: true, enabled: views.isEnabled() });
  }
  if (p === '/api/views/save' && M === 'POST') {
    const b = await readBody(req, 2 * 1024 * 1024);
    const v = views.saveView(b.originalSlug || null, b.view || {});
    log(`Webansicht „${v.name}“ gespeichert`);
    return sendJson(res, 200, { ok: true, view: views.publicView(v) });
  }
  if (p === '/api/views/delete' && M === 'POST') {
    const b = await readBody(req);
    views.removeView(String(b.slug || ''));
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/api/views/sb-actions' && M === 'GET') return sendJson(res, 200, { ok: true, actions: await chat.getActions() });
  if (p === '/api/views/devices' && M === 'POST') {
    const b = await readBody(req);
    if (b.act === 'approve') views.approve(String(b.pollId || ''), b.scope === 'alle' ? 'alle' : 'eine', b.name);
    else if (b.act === 'deny') views.deny(String(b.pollId || ''));
    else if (b.act === 'revoke') views.revoke(String(b.id || ''));
    else if (b.act === 'update') views.updateDevice(String(b.id || ''), { name: b.name, views: b.views });
    else throw new HttpError(400, 'Unbekannte Aktion');
    return sendJson(res, 200, { ok: true, devices: views.devices(), requests: views.pending() });
  }

  // --- Einrichtung
  if ((p === '/api/streamerbot.cs' || p === '/api/streamerbot-event.cs') && M === 'GET') {
    const host = String(req.headers.host || `localhost:${cfg.PORT}`).replace(/[^A-Za-z0-9.:\-[\]]/g, '');
    const base = serverSettings.publicUrl || `http://${host}`; // eingestellte Adresse (Einrichtung), sonst aus dem Browser
    const file = p === '/api/streamerbot.cs' ? 'SendAlert.cs' : 'SendEvent.cs';
    const code = fs.readFileSync(path.join(cfg.DEFAULTS_DIR, file), 'utf8')
      .replace(/http:\/\/192\.168\.178\.10:8787\//g, `${base}/`);
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${file}"`,
      'Cache-Control': 'no-store',
    });
    return res.end(code);
  }

  throw new HttpError(404, 'Unbekannte API-Route: ' + p);
}

// ------------------------------------------------------------ Router
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const M = req.method;

  // ---- öffentlich
  if (p === '/') return redirect(res, '/admin');
  if (p === '/health') return sendJson(res, 200, { ok: true, version: cfg.VERSION, started: STARTED, ...(cfg.MODE === 'windows' && update.state().show ? { update: update.state().latest } : {}) });
  // /overlay = Overlay "standard", /overlay/<name> = weitere Zusammenstellungen
  if (p === '/overlay' || /^\/overlay\/[^/]+\/?$/.test(p)) return media.serveFile(req, res, page('overlay.html'));
  if (p === '/widget-sdk.js') return media.serveFile(req, res, page('widget-sdk.js'));
  if (p.startsWith('/static/')) return media.serveFile(req, res, page(path.basename(p)));
  if (p === '/custom.css') {
    if (fs.existsSync(CSS_FILE)) return media.serveFile(req, res, CSS_FILE);
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    return res.end('');
  }
  if (p.startsWith('/config-assets/')) {
    const base = path.join(cfg.CONFIG_DIR, 'assets');
    const full = path.resolve(base, decodeURIComponent(p.slice('/config-assets/'.length)));
    if (!full.startsWith(base + path.sep)) throw new HttpError(400, 'Ungültiger Pfad');
    return media.serveFile(req, res, full);
  }
  if (p.startsWith('/media/')) {
    const name = decodeURIComponent(p.slice('/media/'.length));
    const { full } = media.resolveMedia(media.locate(name) || name); // verschobene Dateien über ihren Namen finden
    return media.serveFile(req, res, full);
  }
  if (p === '/events') {
    // Nur Overlays mit eingeschalteten Alerts melden "fertig" und zählen für die Warteschlange
    const ov = url.searchParams.get('overlay');
    const ack = url.searchParams.get('ack') !== '0' && (!ov || overlays.alertsEnabled(ov));
    return queue.addClient(req, res, ack, ov || 'standard');
  }
  if (p === '/done' && M === 'POST') {
    const b = await readBody(req);
    queue.finish(String(b.id || ''));
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/alert') return handleAlert(req, res, url);
  let vm;
  if ((vm = /^\/ansicht\/([^/]+)(?:\/(.+))?$/.exec(p))) return handleView(req, res, url, decodeURIComponent(vm[1]), vm[2] || '');
  if (p === '/ansicht-vorschau') {
    // Vorschau im Editor: zeigt den (ungespeicherten) Entwurf, den die Verwaltung per postMessage schickt
    if (!auth.isAuthed(req)) throw new HttpError(401, 'Nicht angemeldet');
    return media.serveFile(req, res, page('view.html'));
  }
  // KI-Schnittstelle: eigener Zugangsschlüssel, in der Verwaltung schaltbar
  if (p === '/mcp') return mcp.handle(req, res, clientIp(req), readRaw);
  if (p === '/event') return handleEvent(req, res, url);
  if (p === '/chat/history' && M === 'GET') {
    return sendJson(res, 200, { ok: true, messages: chat.getHistory(parseInt(url.searchParams.get('limit') || '50', 10)) });
  }
  if (p === '/session/events' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...session.query(Object.fromEntries(url.searchParams)) }, { 'Access-Control-Allow-Origin': '*' });
  }
  if (p === '/session/reset') {
    const b = await readBody(req);
    guardSender(req, url, b, '/session/reset');
    const removed = session.reset();
    queue.broadcast('session-reset', { at: Date.now() });
    return sendJson(res, 200, { ok: true, removed });
  }
  let m;
  if ((m = /^\/widget\/([^/]+)\/(start|stop|toggle|view)$/.exec(p))) {
    const id = decodeURIComponent(m[1]);
    if (m[2] === 'view') return redirect(res, `/overlay?widget=${encodeURIComponent(slugName(id))}`);
    guardSender(req, url, null, `/widget/${id}/${m[2]}`);
    const data = await widgetStartData(req, url);
    const r = m[2] === 'start' ? widgets.start(id, data) : m[2] === 'stop' ? widgets.stop(id) : widgets.toggle(id, data);
    return sendJson(res, 200, { ok: true, ...r });
  }
  if ((m = /^\/medium\/([^/]+)\/(start|stop|toggle)$/.exec(p))) {
    const name = decodeURIComponent(m[1]);
    guardSender(req, url, null, `/medium/${name}/${m[2]}`);
    return sendJson(res, 200, { ok: true, ...mediaControl(name, m[2]) });
  }
  if ((m = /^\/widgets\/([^/]+)(?:\/(.*))?$/.exec(url.pathname))) {
    return media.serveFile(req, res, widgets.filePath(decodeURIComponent(m[1]), decodeURIComponent(m[2] || '')));
  }
  if (p === '/widget-api/sbevents' && M === 'GET') {
    // Gespeicherte Streamer.bot-Ereignisse – nur Arten, die ein Widget angemeldet hat
    const allowed = Object.keys(widgetSbTypes());
    const evs = sbevents.events({ type: url.searchParams.get('type') || '', limit: parseInt(url.searchParams.get('limit') || '100', 10), types: allowed });
    return sendJson(res, 200, { ok: true, events: evs.map((e) => ({ ...e, vars: sbevents.flatten(e.data) })) });
  }
  if (p === '/widget-api/credits' && M === 'GET') {
    // Credits von Streamer.bot (z.B. für ein Abspann-Widget) – zum Anschauen, ohne Freigabe
    return sendJson(res, 200, { ok: true, ...(await chat.creditsForWidgets()) }, { 'Access-Control-Allow-Origin': '*' });
  }
  if ((m = /^\/widget-api\/([^/]+)\/(context|done|storage)$/.exec(p))) {
    const id = decodeURIComponent(m[1]);
    if (m[2] === 'context') return sendJson(res, 200, { ok: true, ...widgets.context(id) });
    if (m[2] === 'done' && M === 'POST') {
      const b = await readBody(req);
      return sendJson(res, 200, { ok: true, stopped: widgets.done(id, String(b.runId || '')) });
    }
    if (m[2] === 'storage') {
      if (M === 'GET') return sendJson(res, 200, { ok: true, data: widgets.storageGet(id) });
      if (M === 'PUT') {
        const b = await readBody(req, 1100 * 1024);
        return sendJson(res, 200, { ok: true, data: widgets.storageWrite(id, b && typeof b === 'object' ? b : {}) });
      }
      if (M === 'POST') {
        const b = await readBody(req, 1100 * 1024);
        if (!b.key) throw new HttpError(400, '"key" fehlt');
        widgets.storageSet(id, b.key, b.value);
        return sendJson(res, 200, { ok: true });
      }
      if (M === 'DELETE') return sendJson(res, 200, { ok: true, data: widgets.storageWrite(id, {}) });
    }
  }
  if (p === '/skip') {
    guardSender(req, url, await readBody(req), '/skip');
    return sendJson(res, 200, { ok: true, skipped: queue.skip() });
  }
  if (p === '/clear') {
    guardSender(req, url, await readBody(req), '/clear');
    return sendJson(res, 200, { ok: true, removed: queue.clear() });
  }

  // ---- Anmeldung
  if (p === '/login' && M === 'GET') {
    if (auth.isAuthed(req)) return redirect(res, '/admin');
    return media.serveFile(req, res, page('login.html'));
  }
  if (p === '/login/state' && M === 'GET') {
    // Windows ohne Passwort: Neuvergabe nur am PC selbst
    return sendJson(res, 200, { ok: true, enabled: auth.enabled(), setup: auth.setupPossible(), local: auth.isLoopback(req), mode: cfg.MODE || 'docker', port: cfg.PORT }, { 'Cache-Control': 'no-store' });
  }
  if (p === '/login/setup' && M === 'POST') {
    const b = await readBody(req);
    if (!auth.setupPossible()) return redirect(res, '/login');
    if (!auth.isLoopback(req)) return redirect(res, '/login?e=local');
    if (String(b.password || '') !== String(b.password2 || '')) return redirect(res, '/login?e=same');
    try { auth.setPassword(b.password); } catch (e) { return redirect(res, '/login?e=short'); }
    log('Neues Admin-Passwort am PC vergeben');
    auth.enabled();
    return redirect(res, '/admin', { 'Set-Cookie': auth.loginCookie() });
  }
  if (p === '/login' && M === 'POST') {
    const ip = clientIp(req);
    const b = await readBody(req, 8 * 1024);
    if (!auth.enabled()) return redirect(res, '/login?e=nopw');
    if (auth.blocked(ip)) return redirect(res, '/login?e=wait');
    if (!auth.checkPassword(ip, b.password)) return redirect(res, '/login?e=1');
    return redirect(res, '/admin', { 'Set-Cookie': auth.loginCookie() });
  }
  if (p === '/logout') return redirect(res, '/login', { 'Set-Cookie': auth.logoutCookie() });

  // ---- geschützt
  if (p === '/admin') {
    if (!auth.isAuthed(req)) return redirect(res, auth.enabled() || auth.setupPossible() ? '/login' : '/login?e=nopw');
    return media.serveFile(req, res, page('admin.html'));
  }
  if (p.startsWith('/api/')) return handleApi(req, res, url, p);

  throw new HttpError(404, 'Unbekannte Route: ' + p);
}

/** Claude-Desktop-Erweiterung (.mcpb): Brücke stdio <-> HTTP, Adresse dieses Servers vorbelegt */
function sendExtension(res, host, bridge) {
  const manifest = {
    manifest_version: '0.3',
    name: 'streamerbot-alert-server',
    display_name: 'Streamer.bot Alert-Server',
    version: cfg.VERSION,
    description: 'Alerts, Medien, Widgets und Aussehen deines Streamer.bot Alert-Servers im Heimnetz verwalten.',
    long_description: 'Verbindet Claude Desktop mit deinem selbst gehosteten Alert-Server (MCP über HTTP im lokalen Netz). '
      + 'Was die KI darf (Lesen, Anlegen, Bearbeiten, Löschen, Live-Aktionen), stellst du in der Verwaltung unter „KI-Zugriff“ ein.',
    author: { name: 'streamer.bot-alert-server', url: 'https://github.com/RicoAeckerle/streamer.bot-alert-server' },
    repository: { type: 'git', url: 'https://github.com/RicoAeckerle/streamer.bot-alert-server' },
    documentation: 'https://github.com/RicoAeckerle/streamer.bot-alert-server/blob/main/docs/mcp.md',
    license: 'MIT',
    server: {
      type: 'node',
      entry_point: 'server/index.js',
      mcp_config: {
        command: 'node',
        args: ['${__dirname}/server/index.js'],
        env: { ALERT_SERVER_URL: '${user_config.server_url}', ALERT_SERVER_TOKEN: '${user_config.token}' },
      },
    },
    tools_generated: true,
    prompts_generated: true,
    compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=16.0.0' } },
    user_config: {
      server_url: {
        type: 'string', title: 'Adresse des Alert-Servers', required: true, default: `http://${host}/mcp`,
        description: 'z.B. http://192.168.178.10:8787/mcp – nur im Heimnetz erreichbar',
      },
      token: {
        type: 'string', title: 'Zugangsschlüssel', required: true, sensitive: true,
        description: 'Aus der Verwaltung: KI-Zugriff → Zugangsschlüssel kopieren',
      },
    },
  };
  const buf = zip([
    { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
    { name: 'server/index.js', data: bridge },
  ]);
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="streamerbot-alert-server.mcpb"',
    'Content-Length': buf.length,
  });
  res.end(buf);
}

const deniedLogged = new Map();
const server = http.createServer((req, res) => {
  const ip = clientIp(req);
  if (!netfilter.allowed(ip)) {
    if ((deniedLogged.get(ip) || 0) < Date.now() - 60000) {
      deniedLogged.set(ip, Date.now());
      log(`Zugriff verweigert für ${ip} (nicht in ALLOWED_NETWORKS)`);
      if (deniedLogged.size > 1000) deniedLogged.clear();
    }
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Zugriff verweigert');
  }
  handle(req, res).catch((err) => {
    const status = err.status || 500;
    if (status >= 500 && !(err instanceof HttpError)) log('Fehler:', err);
    else if (status !== 401) log(`${status} ${req.method} ${req.url.split('?')[0]}: ${err.message}`);
    if (!res.headersSent) sendJson(res, status, { ok: false, error: err.message, ...(err.extra || {}) });
    else res.end();
  });
});

server.requestTimeout = 0; // große Uploads nicht abbrechen
server.keepAliveTimeout = 65000;
if (cfg.LOCAL_ONLY) {
  // zusätzlich ::1, sonst wartet „localhost“ unter Windows bei jeder neuen Verbindung rund 2 s auf die IPv6-Absage
  const v6 = http.createServer(server.listeners('request')[0]);
  v6.requestTimeout = 0;
  v6.keepAliveTimeout = 65000;
  v6.on('error', () => { /* kein IPv6 */ });
  v6.listen(cfg.PORT, '::1');
}
server.listen(cfg.PORT, cfg.LOCAL_ONLY ? '127.0.0.1' : undefined, () => {
  log(`Alert-Server v${cfg.VERSION} läuft auf Port ${cfg.PORT}${cfg.LOCAL_ONLY ? ' (nur von diesem PC aus erreichbar)' : ''}`);
  log(`Daten:   ${cfg.DATA_DIR}${runAs ? ` (läuft als ${runAs})` : ''}`);
  log(`Medien:  ${cfg.MEDIA_DIR}`);
  try { healMovedMedia(); } catch (e) { log(`Medien-Verweise nicht geprüft: ${e.message}`); }
  log(`Config:  ${cfg.CONFIG_DIR}`);
  log(`Verwaltung: ${auth.enabled() ? 'aktiv (Passwort gesetzt)' : cfg.MODE === 'windows' ? 'noch kein Passwort – am PC http://localhost:' + cfg.PORT + '/admin öffnen' : 'GESPERRT – ADMIN_PASSWORD setzen'}`);
});

/** alle verzögerten Speichervorgänge sofort ausführen */
function flushAll() {
  alerts.flush();
  widgets.flush();
  session.flush();
  mcp.flush();
  feed.flush();
  senders.flush();
  notices.flush();
  sbevents.flush();
}
const shutdown = () => {
  log('Beende…');
  queue.shutdown();
  flushAll();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
/** Neustart nach dem Zurückspielen: nichts mehr speichern (eingespielter Stand gilt), Prozess endet mit Code 75 */
function restartSoon() {
  setTimeout(() => {
    log('Neustart, damit der zurückgespielte Stand eingelesen wird …');
    try { queue.shutdown(); } catch { /* egal */ }
    require('./lib/util').freezeWrites();
    server.close();
    setTimeout(() => process.exit(require('./lib/supervisor').RESTART_CODE), 300);
  }, 800);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
