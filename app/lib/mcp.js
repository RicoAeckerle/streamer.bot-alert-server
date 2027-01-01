'use strict';
/*
 * KI-Schnittstelle (Model Context Protocol, MCP) – "Streamable HTTP" unter /mcp, ohne Abhängigkeiten.
 *
 * - In der Verwaltung ein- und ausschaltbar, mit Stufen: off < read < create < edit < full
 *   (full = inkl. Löschen). Live-Aktionen (an OBS senden, Widgets starten …) haben einen eigenen Schalter.
 * - Zugriff nur mit Zugangsschlüssel (Authorization: Bearer …) und nur aus ALLOWED_NETWORKS.
 * - Vor jeder Änderung wird automatisch eine Sicherung angelegt (backups.js), jede Aktion wird protokolliert.
 */
const canvasMod = require('./canvas');
const targetsMod = require('./targets');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson, writeJsonAtomic, debouncedSaver, slugName } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'mcp.json');
const LOG_FILE = path.join(cfg.CONFIG_DIR, 'mcp-log.json');
const LEVELS = ['off', 'read', 'create', 'edit', 'full'];
const LEVEL_LABEL = { off: 'Aus', read: 'Lesen', create: 'Anlegen', edit: 'Bearbeiten', full: 'Bearbeiten + Löschen' };
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const LOG_MAX = 200;

let settings = { version: 1, level: 'off', live: false, token: '', tokenCreatedAt: 0 };
let activity = [];
let logSaver = null;
let deps = null; // { alerts, media, widgets, queue, session, backups, cssFile, logEvent, version }
const fails = new Map(); // IP -> { n, until }

const newToken = () => `sbas_${crypto.randomBytes(24).toString('base64url')}`;

function init(d) {
  deps = d;
  settings = { ...settings, ...readJson(FILE, {}) };
  if (!LEVELS.includes(settings.level)) settings.level = 'off';
  if (!settings.token) {
    settings.token = newToken();
    settings.tokenCreatedAt = Date.now();
    save();
  }
  const l = readJson(LOG_FILE, { entries: [] });
  activity = Array.isArray(l.entries) ? l.entries.slice(-LOG_MAX) : [];
  logSaver = debouncedSaver(LOG_FILE, () => ({ version: 1, entries: activity }), 2000);
  log(`KI-Schnittstelle (MCP): ${LEVEL_LABEL[settings.level]}${settings.live ? ' + Live-Aktionen' : ''}`);
}

function save() {
  writeJsonAtomic(FILE, settings);
}

const rank = (lvl) => LEVELS.indexOf(lvl);
const allows = (lvl) => rank(settings.level) >= rank(lvl);

// ------------------------------------------------------------ Verwaltung
function adminState() {
  return {
    level: settings.level, live: !!settings.live, token: settings.token, tokenCreatedAt: settings.tokenCreatedAt,
    levels: LEVELS.map((v) => ({ value: v, label: LEVEL_LABEL[v] })),
    tools: TOOLS.map((t) => ({ name: t.name, level: t.level, live: !!t.live, title: t.title })),
    activity: activity.slice(-60).reverse(),
    backups: deps.backups.list().slice(0, cfg.BACKUPS_MAX),
  };
}
function setOptions({ level, live }) {
  if (level !== undefined) {
    if (!LEVELS.includes(level)) throw new HttpError(400, 'Unbekannte Stufe');
    settings.level = level;
  }
  if (live !== undefined) settings.live = !!live;
  save();
  log(`KI-Schnittstelle (MCP): ${LEVEL_LABEL[settings.level]}${settings.live ? ' + Live-Aktionen' : ''}`);
  return adminState();
}
function regenerateToken() {
  settings.token = newToken();
  settings.tokenCreatedAt = Date.now();
  save();
  log('KI-Schnittstelle: neuer Zugangsschlüssel erzeugt – alte Verbindungen funktionieren nicht mehr');
  return adminState();
}
function clearActivity() {
  activity = [];
  logSaver.now();
}
function record(entry) {
  activity.push({ at: Date.now(), ...entry });
  if (activity.length > LOG_MAX) activity.splice(0, activity.length - LOG_MAX);
  logSaver.later();
}
const flush = () => logSaver && logSaver.flush();

// ------------------------------------------------------------ Hilfen für die Werkzeuge
const str = (v, max = 5000) => (v === undefined || v === null ? '' : String(v).slice(0, max));
function needArg(args, key) {
  const v = args[key];
  if (v === undefined || v === null || v === '') throw new HttpError(400, `Parameter „${key}“ fehlt`);
  return v;
}
function fileList(files, what = 'files') {
  if (!Array.isArray(files) || !files.length) throw new HttpError(400, `„${what}“ muss eine Liste von { path, content } sein`);
  if (files.length > 200) throw new HttpError(400, 'Zu viele Dateien (max. 200)');
  let total = 0;
  return files.map((f) => {
    if (!f || typeof f.path !== 'string') throw new HttpError(400, 'Jede Datei braucht „path“');
    const data = f.encoding === 'base64' ? Buffer.from(str(f.content, 40e6), 'base64') : Buffer.from(str(f.content, 5e6), 'utf8');
    total += data.length;
    if (total > cfg.MCP_MAX_UPLOAD_MB * 1048576) throw new HttpError(413, `Zu groß (max. ${cfg.MCP_MAX_UPLOAD_MB} MB)`);
    return { name: f.path.replace(/\\/g, '/').replace(/^\/+/, ''), data };
  });
}
const alertPath = () => deps.alerts.FILE;
const widgetState = () => deps.widgets.STATE_FILE;
const overlayFile = () => deps.overlays.FILE;
const ITEM_FIELDS = {
  settings: S_OBJ('Felder, die für diese Instanz vom Widget abweichen sollen (Feldname -> Wert); alle anderen werden vom Widget geerbt. Eine Liste (Feldtyp "list") wird immer als Ganzes überschrieben.'),
  layout: null, layer: { type: 'string', description: '"background" oder "persistent"' },
  order: { type: 'number', description: 'Reihenfolge -1000…1000 (höher = weiter oben)' },
};
function S_OBJ(description) { return { type: 'object', description, properties: {} }; }
function backup(tool, summary, targets) {
  try {
    deps.alerts.flush();
    deps.widgets.flush();
    return deps.backups.create(tool, summary, targets).id;
  } catch (e) {
    throw new HttpError(500, `Sicherung vor der Änderung fehlgeschlagen – nichts geändert (${e.message})`);
  }
}
function alertBrief(a) {
  return {
    name: a.name, enabled: a.enabled, media: a.media, text: a.text, htmlParams: a.htmlParams || '', duration: a.duration,
    source: a.source || 'link', wsEvent: a.wsEvent || '', filter: a.filter || null,
    volume: a.volume, sounds: a.sounds || [], soundVolume: a.soundVolume ?? a.volume, mediaMuted: !!a.mediaMuted, endWith: a.endWith || '',
    style: a.style, layout: a.layout || null, count: a.count || 0, lastTriggered: a.lastTriggered || null,
    receivedVariables: a.lastVars ? Object.keys(a.lastVars) : [],
  };
}
function mergeAlert(existing, changes) {
  const merged = { ...existing, ...changes };
  if (changes.layout && typeof changes.layout === 'object') {
    const base = existing.layout || deps.alerts.DEFAULT_LAYOUT;
    merged.layout = {
      media: { ...base.media, ...(changes.layout.media || {}) },
      text: { ...base.text, ...(changes.layout.text || {}) },
    };
  }
  if (changes.testVars && typeof changes.testVars === 'object') merged.testVars = { ...(existing.testVars || {}), ...changes.testVars };
  return merged;
}

// ------------------------------------------------------------ Schemas
const S = {
  str: (description) => ({ type: 'string', description }),
  num: (description) => ({ type: 'number', description }),
  bool: (description) => ({ type: 'boolean', description }),
  obj: (description, properties = {}, extra = {}) => ({ type: 'object', description, properties, ...extra }),
};
const POS = S.obj('Mittelpunkt auf der Leinwand (Pixel, Standard 1920x1080 – siehe server_info.canvas bzw. get_overlay.canvas) und Größe in Prozent', {
  x: S.num('X des Mittelpunkts in Pixeln (bei 1920x1080: Mitte 960)'),
  y: S.num('Y des Mittelpunkts in Pixeln (bei 1920x1080: Mitte 540)'),
  scale: S.num('Zoom in Prozent (100 = Originalgröße; über 100 wird hochskaliert und ggf. unscharf)'),
});
const POS_MEDIA = S.obj('Mittelpunkt x/y auf der Leinwand des Overlays (Pixel) und Größe: w/h in Pixeln (feste Größe) oder scale in % der Originalgröße', {
  x: S.num('X des Mittelpunkts in Pixeln'), y: S.num('Y des Mittelpunkts in Pixeln'),
  w: S.num('Breite in Pixeln (zusammen mit h)'), h: S.num('Höhe in Pixeln (zusammen mit w)'),
  scale: S.num('Größe in % der Originalgröße, wenn w/h fehlen'), lock: S.bool('Seitenverhältnis beim Skalieren in der Verwaltung beibehalten (Standard true)'),
});
const TARGETS = { description: 'Alert-Ziele: "alle" (auch künftig angelegte) oder Liste von Ziel-IDs aus list_alert_targets, z.B. ["standard"]; leer = nirgends', oneOf: [{ type: 'string', enum: ['alle'] }, { type: 'array', items: { type: 'string' } }] };
const ALERT_FIELDS = {
  name: S.str('Name = alertName aus Streamer.bot (a–z, 0–9, - und _), z.B. "follow"'),
  targets: TARGETS,
  feedText: S.str('Text in der Ereignisliste der Webansichten statt des Alert-Texts (Variablen wie text; fehlt = Alert-Text)'),
  money: { type: 'string', enum: ['auto', 'ja', 'nein'], description: 'Geld-Ereignis (in der Ereignisliste hervorgehoben/filterbar): auto = nach Ereignisart (Sub, Gift, Bits, Spende); bei Link/C#-Alerts selbst setzen' },
  fontMax: S.num('Maximale Schriftgröße in px für ein Textfeld mit Höhe (layout.text.w/h): die Schrift wird kleiner, bis der Text passt; fehlt = wie Aussehen'),
  variables: S.obj('Variablen: manual = zusätzlich von Hand festgelegte Variablen (Text, HTML-Parameter und Bedingungen zählen automatisch), sb = eigene Streamer.bot-Werte für den Link, z.B. { "counter": "%counter2%" } (Standard %name%, bei user %userName%)', { manual: { type: 'array', items: { type: 'string' } }, sb: { type: 'object' } }),
  linkName: S.str('Link-Name: so ruft Streamer.bot den Alert auf (/alert?alert=<linkName>, Standard = name). Mehrere Alerts dürfen denselben Link-Namen haben – dann entscheiden die Filter; ein Alert ohne Filter gilt als „sonst“'),
  source: { type: 'string', enum: ['link', 'ws', 'beide'], description: 'Auslöser: "link" (/alert bzw. C#-Skript, Standard), "ws" (Streamer.bot-WebSocket-Ereignis), "beide"' },
  wsEvent: S.str('Bei ws/beide: Streamer.bot-Ereignis "Quelle.Ereignis", z.B. "Twitch.Cheer" (Variablen: list_sb_events)'),
  filter: S.obj('Bedingungen über die Variablen des Ereignisses (WebSocket) bzw. die mitgeschickten Parameter (Link). Passen bei mehreren Alerts desselben Ereignisses/Link-Namens die Bedingungen, spielen sie; Alerts ohne Bedingung nur, wenn keiner passt („sonst“)', {
    mode: { type: 'string', enum: ['und', 'oder'] },
    invert: S.bool('alles außer (Filter umkehren)'),
    conds: { type: 'array', items: S.obj('Bedingung', { var: S.str('Variable, z.B. "bits" oder "user.name"'), op: { type: 'string', enum: ['gleich', 'ungleich', 'enthaelt', 'beginnt', 'groesser', 'groessergleich', 'kleiner', 'kleinergleich', 'leer', 'nichtleer'] }, value: S.str('Vergleichswert') }) },
  }),
  enabled: S.bool('aktiv (Standard true)'),
  text: S.str('Text-Vorlage: {variable}, {variable|Ersatz}, **hervorheben**, \\n = neue Zeile'),
  media: { type: 'array', items: { type: 'string' }, description: 'Dateinamen aus den Medien mit Ordner (z.B. "Raids/raid.webm"); mehrere = Zufallsauswahl. Ordner mit "/" am Ende ("Raids/") = zufällige Datei daraus, inkl. Unterordner' },
  htmlParams: S.str('Nur für HTML-Medien: URL-Parameter mit Variablen, z.B. "name={user}&count={count}"'),
  duration: S.num('Dauer in Sekunden für Text, Bild und HTML ohne Video (Video/Sound laufen bis zum Ende)'),
  volume: S.num('Lautstärke des Mediums 0–100'),
  mediaMuted: S.bool('Originalton von Video/HTML stumm (z.B. wenn nur der zusätzliche Sound zu hören sein soll)'),
  sounds: { type: 'array', items: { type: 'string' }, description: 'Zusätzlicher Sound: Ton-Dateien aus den Medien, laufen gleichzeitig zum Medium (auch zu Bild/Text); mehrere = Zufallsauswahl' },
  soundVolume: S.num('Lautstärke des zusätzlichen Sounds 0–100'),
  endWith: { type: 'string', enum: ['', 'media', 'sound'], description: 'Ende bei zusätzlichem Sound, wenn Medium und Sound mehr als 2 s auseinanderliegen: "media" = mit dem Medium (Sound abgeschnitten), "sound" = mit dem Sound, "" = das Längere. Bei höchstens 2 s Unterschied zählt immer das Längere.' },
  style: S.str('optionale CSS-Klasse (style-<name>)'),
  layout: S.obj('Position und Größe', { media: POS, text: POS }),
  testVars: S.obj('Testwerte für die Variablen', {}, { additionalProperties: { type: 'string' } }),
};
const FILES = {
  type: 'array',
  description: 'Dateien: [{ path: "index.html", content: "<!doctype html>…", encoding: "utf8"|"base64" }]',
  items: S.obj('Datei', { path: S.str('Pfad im Widget, z.B. "index.html" oder "img/logo.png"'), content: S.str('Inhalt'), encoding: S.str('"utf8" (Standard) oder "base64"') }, { required: ['path', 'content'] }),
};
const RO = { readOnlyHint: true, openWorldHint: false };
const WR = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const DEL = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

// ------------------------------------------------------------ Werkzeuge
const TOOLS = [
  // ---------------- Lesen
  {
    name: 'server_info', level: 'read', title: 'Server-Infos', annotations: RO,
    description: 'Version, Leinwand, freigeschaltete Stufe, Anzahl Alerts/Medien/Widgets und Hinweise. Zuerst aufrufen.',
    inputSchema: S.obj('', {}),
    run: () => ({
      version: deps.version, canvas: { width: canvasMod.central().w, height: canvasMod.central().h, perOverlay: canvasMod.individual() },
      access: { level: settings.level, levelLabel: LEVEL_LABEL[settings.level], liveActions: !!settings.live },
      counts: { alerts: deps.alerts.list().length, media: deps.media.list().length, widgets: deps.widgets.list().length },
      docs: DOCS.map((d) => d.uri),
      hints: [
        'Alerts laufen in einer Warteschlange; Widgets (HTML/JS) laufen parallel in den Ebenen background/persistent darunter.',
        'HTML-Alerts: HTML-Datei in die Medien (create_media_text), im Alert anhaken und htmlParams setzen.',
        'Overlays (list_overlays): pro Szene eine Zusammenstellung aus Widget-Instanzen mit eigener Position und eigenen Einstellungen.',
        'Vor dem Bauen von Widgets/HTML-Alerts die Ressource alertserver://docs/widgets bzw. overlay-typen lesen.',
        'Jede Änderung legt eine Sicherung an, die der Nutzer in der Verwaltung wiederherstellen kann.',
      ],
    }),
  },
  {
    name: 'list_alerts', level: 'read', title: 'Alerts auflisten', annotations: RO,
    description: 'Alle angelegten Alerts mit Text-Vorlage, Medien, Dauer, Position und den Namen der zuletzt empfangenen Variablen.',
    inputSchema: S.obj('', {}),
    run: () => ({ alerts: deps.alerts.list().map(alertBrief) }),
  },
  {
    name: 'get_alert', level: 'read', title: 'Alert lesen', annotations: RO,
    description: 'Ein Alert vollständig, inkl. der zuletzt von Streamer.bot empfangenen Variablen (lastVars) und Testwerte.',
    inputSchema: S.obj('', { name: S.str('Alert-Name') }, { required: ['name'] }),
    run: (a) => {
      const al = deps.alerts.get(needArg(a, 'name'));
      if (!al) throw new HttpError(404, `Alert „${a.name}“ nicht gefunden`);
      return al;
    },
  },
  {
    name: 'render_alert', level: 'read', title: 'Alert-Text testen', annotations: RO,
    description: 'Setzt Variablen in einen Alert (oder einen Entwurf) ein und zeigt Text, Medium und HTML-Adresse – ohne etwas abzuspielen.',
    inputSchema: S.obj('', {
      name: S.str('Name eines angelegten Alerts (oder "alert" angeben)'),
      alert: S.obj('Entwurf mit Alert-Feldern', ALERT_FIELDS),
      vars: S.obj('Variablen, z.B. { "user": "Max" }', {}, { additionalProperties: { type: 'string' } }),
    }),
    run: (a) => {
      const base = a.name ? deps.alerts.get(a.name) : null;
      if (a.name && !base) throw new HttpError(404, `Alert „${a.name}“ nicht gefunden`);
      const def = deps.alerts.normalize(mergeAlert(base || {}, a.alert || {}), null, { requireName: false });
      const built = deps.alerts.buildPlayable(def, deps.alerts.cleanVars(a.vars || {}), `mcp:${def.name}`);
      return { text: built.play.text, kind: built.play.kind, src: built.play.src, media: built.media, sound: built.sound, warnings: built.warnings };
    },
  },
  {
    name: 'read_history', level: 'read', title: 'Verlauf lesen (aktuell oder geladenes Archiv)', annotations: RO,
    description: 'Verlaufslisten lesen, neueste zuerst: list = "sbevents" (Ereignisspeicher, Streamer.bot-Ereignisse), "session" (Stream-Protokoll) oder "history" (Alert-Verlauf); source = "aktuell" oder "geladen" (in der Verwaltung geladenes Archiv). Dazu: Archivliste (archives) und Obergrenzen.',
    inputSchema: S.obj('', {
      list: S.str('sbevents | session | history'), source: S.str('aktuell (Standard) | geladen'),
      offset: { type: 'number', description: 'so viele neueste überspringen' }, limit: { type: 'number', description: 'Anzahl (Standard 100, max. 5000)' }, type: S.str('nur diese Art/diesen Alert'),
    }, { required: ['list'] }),
    run: (a) => {
      const st = deps.verlauf.state();
      return { ...deps.verlauf.read(needArg(a, 'list'), a.source || 'aktuell', { offset: a.offset, limit: a.limit || 100, type: a.type || '' }), loaded: st.loaded, archives: st.archives, limits: st.settings.limits };
    },
  },
  {
    name: 'list_unknown_alerts', level: 'read', title: 'Empfangene, nicht angelegte Alerts', annotations: RO,
    description: 'Neue Ereignisse ohne Alert: link = Alert-Namen, die das C#-Skript/ein Link geschickt hat (mit Variablen); ws = Streamer.bot-Ereignisse über den WebSocket, die noch nichts verwendet (z.B. "Twitch.Follow", mit Variablen – passender Alert: source "ws", wsEvent = id). confirmed = vom Nutzer bestätigte (nicht mehr vorschlagen). Ideal, um passende Alerts anzulegen.',
    inputSchema: S.obj('', {}),
    run: () => (deps.unknown ? { ...deps.unknown.state(), confirmed: deps.unknown.confirmedList() } : { unknown: deps.alerts.listUnknown() }),
  },
  {
    name: 'list_media', level: 'read', title: 'Medien auflisten', annotations: RO,
    description: 'Dateien in den Medien (Video, Sound, Bild, HTML, CSS) und Ordner (folders). name = Pfad mit Ordner, z.B. "Raids/raid.webm". Mit Größe, Verwendung in Alerts (usedBy) und Widget-Einstellungen (usedByWidgets) und Warnungen (z.B. HEVC). CSS-Dateien sind nur für Widgets (Medien-Feld mit accept "css"), nicht für Alerts.',
    inputSchema: S.obj('', {}),
    run: () => {
      const usage = deps.alerts.mediaUsage();
      const wUsage = deps.widgetMediaUsage ? deps.widgetMediaUsage() : {};
      const dirs = Object.keys(usage).filter(deps.media.isFolder);
      return { folders: deps.media.folders(), files: deps.media.list().map((f) => ({ name: f.name, kind: f.kind, size: f.size, usedBy: usage[f.name] || [], usedByFolder: dirs.filter((d) => f.name.startsWith(d)).flatMap((d) => usage[d]), usedByWidgets: wUsage[f.name] || [], warning: f.warning || null, url: f.src })) };
    },
  },
  {
    name: 'read_media_text', level: 'read', title: 'HTML-/SVG-/CSS-Datei lesen', annotations: RO,
    description: 'Inhalt einer HTML-, SVG- oder CSS-Datei aus den Medien (max. 1 MB), z.B. um einen HTML-Alert oder ein Widget-Stylesheet zu ändern.',
    inputSchema: S.obj('', { name: S.str('Dateiname') }, { required: ['name'] }),
    run: (a) => ({ name: a.name, content: deps.media.readText(needArg(a, 'name')) }),
  },
  {
    name: 'list_widgets', level: 'read', title: 'Widgets auflisten', annotations: RO,
    description: 'Installierte Widgets mit Standard-Ebene, Status (läuft), Einstellungsfeldern und in welchen Overlays sie stecken.',
    inputSchema: S.obj('', {}),
    run: () => ({
      widgets: deps.widgets.list().map((w) => ({
        id: w.id, name: w.name, description: w.description, layer: w.layer, order: w.order, running: w.running, alwaysOn: w.alwaysOn,
        builtin: w.builtin, fields: Object.keys(w.fields || {}), usedIn: deps.overlays.usage(w.id),
      })),
    }),
  },
  {
    name: 'get_widget', level: 'read', title: 'Widget lesen', annotations: RO,
    description: 'Ein Widget vollständig: Manifest (widget.json), Einstellungsfelder (fields, inkl. list/itemTypes/items, showIf, accept), Standard-Einstellungen (settings) und -Position, Startdaten, Dateiliste, Verwendung in Overlays, help (Anleitung), minServer/needsUpdate.',
    inputSchema: S.obj('', { id: S.str('Widget-ID (Ordnername)') }, { required: ['id'] }),
    run: (a) => ({ ...deps.widgets.describe(slugName(needArg(a, 'id'))), files: deps.widgets.listFiles(a.id), usedIn: deps.overlays.usage(slugName(a.id)) }),
  },
  {
    name: 'read_widget_file', level: 'read', title: 'Widget-Datei lesen', annotations: RO,
    description: 'Inhalt einer Textdatei eines Widgets (html, css, js, json …, max. 1 MB).',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), path: S.str('Pfad, z.B. "index.html"') }, { required: ['id', 'path'] }),
    run: (a) => ({ id: a.id, path: a.path, content: deps.widgets.readFile(needArg(a, 'id'), needArg(a, 'path')) }),
  },
  {
    name: 'get_css', level: 'read', title: 'Aussehen (CSS) lesen', annotations: RO,
    description: 'Eigenes CSS des Overlays (config/custom.css). Klassen: .alert, .alert-media, .alert-text, .hl (hervorgehoben), .style-<name>; Variablen --alert-font, --alert-font-size, --alert-color, --alert-highlight, --alert-fade.',
    inputSchema: S.obj('', {}),
    run: () => {
      let css = '';
      try { css = fs.readFileSync(deps.cssFile, 'utf8'); } catch { /* leer */ }
      return { css };
    },
  },
  {
    name: 'get_session_events', level: 'read', title: 'Stream-Protokoll lesen', annotations: RO,
    description: 'Alerts und Ereignisse seit dem letzten Zurücksetzen (z.B. alle Chatter über type "first-words").',
    inputSchema: S.obj('', {
      kind: S.str('"alert" oder "event" (optional)'), type: S.str('Typen, kommagetrennt, z.B. "first-words,follow" (optional)'),
      since: S.num('nur neuer als dieser Zeitstempel (ms, optional)'), limit: S.num('max. Anzahl (Standard 100)'),
    }),
    run: (a) => deps.session.query({ kind: a.kind, type: a.type, since: a.since, limit: a.limit || 100 }),
  },
  {
    name: 'list_alert_targets', level: 'read', title: 'Alert-Ziele auflisten', annotations: RO,
    description: 'Alert-Ziele (frei benannt, „Standard“ gibt es immer): Ein Alert erscheint nur auf Overlays/Webansichten, die eines seiner Ziele zeigen ("alle" = jedes Ziel, auch künftige). Liefert id und name; Ziele anlegen/umbenennen/löschen: manage_alert_targets.',
    inputSchema: S.obj('', {}),
    run: () => ({ targets: targetsMod.list() }),
  },
  {
    name: 'manage_alert_targets', level: 'edit', title: 'Alert-Ziele verwalten', annotations: WR,
    description: 'Alert-Ziel anlegen (act "add", name), umbenennen (act "rename", id, name) oder löschen (act "delete", id – wird aus Alerts, Overlays und Webansichten entfernt). „Standard“ ist fest.',
    inputSchema: S.obj('', { act: { type: 'string', enum: ['add', 'rename', 'delete'] }, id: S.str('Ziel-ID (rename/delete)'), name: S.str('Name (add/rename)') }, { required: ['act'] }),
    run: (a) => {
      const backupId = backup('manage_alert_targets', `Alert-Ziele: ${a.act}`, [{ path: targetsMod.FILE }, { path: path.join(cfg.CONFIG_DIR, 'alerts.json') }, { path: overlayFile() }]);
      let t = null;
      if (a.act === 'add') t = targetsMod.add(a.name);
      else if (a.act === 'rename') t = targetsMod.rename(String(a.id || ''), a.name);
      else if (a.act === 'delete') {
        t = targetsMod.remove(String(a.id || ''));
        deps.alerts.removeTarget(t.id);
        deps.overlays.removeTarget(t.id);
        deps.views.removeTarget(t.id);
      } else throw new HttpError(400, 'act muss add, rename oder delete sein');
      return { target: t, targets: targetsMod.list(), backupId };
    },
  },
  {
    name: 'list_overlays', level: 'read', title: 'Overlays auflisten', annotations: RO,
    description: 'Overlays (Zusammenstellungen für je eine OBS-Browserquelle /overlay/<name>) mit Alerts an/aus und ihren Widget-Instanzen.',
    inputSchema: S.obj('', {}),
    run: () => ({
      overlays: deps.overlays.list().map((o) => ({
        name: o.name, url: o.name === 'standard' ? '/overlay' : `/overlay/${o.name}`, alerts: o.alerts, alertTargets: o.alertTargets,
        items: o.items.map((i) => ({ iid: i.iid, widget: i.widget, layer: i.layer, order: i.order, layout: i.layout })),
      })),
    }),
  },
  {
    name: 'get_overlay', level: 'read', title: 'Overlay lesen', annotations: RO,
    description: 'Ein Overlay vollständig: Alerts an/aus und alle Widget-Instanzen mit iid, Einstellungen, Position, Ebene, Reihenfolge.',
    inputSchema: S.obj('', { name: S.str('Overlay-Name, z.B. "standard" oder "gameplay"') }, { required: ['name'] }),
    run: (a) => {
      const o = deps.overlays.get(needArg(a, 'name'));
      if (!o) throw new HttpError(404, `Overlay „${a.name}“ nicht gefunden`);
      return o;
    },
  },
  {
    name: 'get_chat', level: 'read', title: 'Chat lesen', annotations: RO,
    description: 'Status der Streamer.bot-Verbindung und die letzten Chatnachrichten (aufbereitet: Abzeichen, Emotes, GIFs).',
    inputSchema: S.obj('', { limit: S.num('Anzahl Nachrichten (Standard 30)') }),
    run: (a) => ({ status: deps.chat.status, messages: deps.chat.getHistory(a.limit || 30) }),
  },
  {
    name: 'list_sb_events', level: 'read', title: 'Streamer.bot-Ereignisse und Variablen', annotations: RO,
    description: 'Ereignisbibliothek: ohne "type" alle bekannten Ereignisarten (empfangen/Doku, Anzahl, nutzende Alerts); mit "type" (z.B. "Twitch.Cheer") alle Variablen (Doku/gesehen, Beispielwert) für Text-Vorlagen {pfad} und Filter.',
    inputSchema: S.obj('', { type: S.str('Ereignisart (optional)') }),
    run: (a) => (a.type ? deps.sbevents.libraryEntry(String(a.type)) : { types: deps.sbevents.library().filter((l) => l.count || l.alerts.length) }),
  },
  {
    name: 'get_credits', level: 'read', title: 'Credits von Streamer.bot', annotations: RO,
    description: 'Aktuelle Credits aus Streamer.bot (Follows, Subs, Cheers, Raids, Chatter, Mods, VIPs, Top-Bits …).',
    inputSchema: S.obj('', {}),
    run: () => deps.chat.creditsForWidgets(),
  },
  {
    name: 'get_queue', level: 'read', title: 'Warteschlange und Verlauf', annotations: RO,
    description: 'Aktueller Alert, wartende Alerts, Pause-Status, verbundene Overlays und Verlauf.',
    inputSchema: S.obj('', {}),
    run: () => deps.queue.snapshot(),
  },

  // ---------------- Anlegen
  {
    name: 'create_alert', level: 'create', title: 'Alert anlegen', annotations: WR,
    description: 'Neuen Alert anlegen (schlägt fehl, wenn es den Namen schon gibt). Medien vorher mit list_media prüfen.',
    inputSchema: S.obj('', { alert: S.obj('Alert', ALERT_FIELDS, { required: ['name'] }) }, { required: ['alert'] }),
    run: (a) => {
      const input = needArg(a, 'alert');
      const name = slugName(input.name);
      if (deps.alerts.get(name)) throw new HttpError(409, `Alert „${name}“ gibt es schon – zum Ändern update_alert verwenden`);
      const backupId = backup('create_alert', `Alert „${name}“ angelegt`, [{ path: alertPath() }]);
      return { alert: deps.alerts.save(null, input), backupId };
    },
  },
  {
    name: 'create_media_text', level: 'create', title: 'HTML-/SVG-Datei anlegen', annotations: WR,
    description: 'Neue HTML- oder SVG-Datei in den Medien anlegen, z.B. einen HTML-Alert (transparenter Hintergrund, 1920x1080, startet selbst). Schlägt fehl, wenn die Datei existiert.',
    inputSchema: S.obj('', { name: S.str('Dateiname, z.B. "checkin.html" oder mit Ordner "Checkin/checkin.html" (fehlende Ordner werden angelegt)'), content: S.str('Dateiinhalt') }, { required: ['name', 'content'] }),
    run: (a) => {
      const { name, exists } = deps.media.checkName(needArg(a, 'name'));
      if (!deps.media.TEXT_EXT.has(path.extname(name).toLowerCase())) throw new HttpError(400, 'Nur .html, .htm, .svg oder .css');
      if (exists) throw new HttpError(409, `Datei „${name}“ existiert – zum Ändern write_media_text verwenden`);
      const backupId = backup('create_media_text', `Datei „${name}“ angelegt`, [{ path: path.join(cfg.MEDIA_DIR, name) }]);
      return { ...deps.media.writeBuffer(name, Buffer.from(str(needArg(a, 'content'), 5e6), 'utf8')), backupId };
    },
  },
  {
    name: 'upload_media', level: 'create', title: 'Datei hochladen', annotations: WR,
    description: `Video, Sound oder Bild als Base64 in die Medien laden (max. ${cfg.MCP_MAX_UPLOAD_MB} MB). Überschreiben nur mit overwrite=true und Stufe "Bearbeiten".`,
    inputSchema: S.obj('', { name: S.str('Dateiname mit Endung, auch mit Ordner ("Raids/raid.webm"); fehlende Ordner werden angelegt'), base64: S.str('Dateiinhalt als Base64'), overwrite: S.bool('vorhandene Datei ersetzen') }, { required: ['name', 'base64'] }),
    run: (a) => {
      if (a.overwrite && !allows('edit')) throw new HttpError(403, 'Überschreiben braucht die Stufe „Bearbeiten“');
      const buf = Buffer.from(str(needArg(a, 'base64'), 40e6), 'base64');
      if (buf.length > cfg.MCP_MAX_UPLOAD_MB * 1048576) throw new HttpError(413, `Zu groß (max. ${cfg.MCP_MAX_UPLOAD_MB} MB) – größere Dateien bitte in der Verwaltung hochladen`);
      const { name } = deps.media.checkName(needArg(a, 'name'));
      const backupId = backup('upload_media', `Datei „${name}“ hochgeladen`, [{ path: path.join(cfg.MEDIA_DIR, name) }]);
      return { ...deps.media.writeBuffer(name, buf, !!a.overwrite), backupId };
    },
  },
  {
    name: 'create_widget', level: 'create', title: 'Widget anlegen', annotations: WR,
    description: 'Neues Widget aus Dateien anlegen (index.html Pflicht, widget.json empfohlen). Vorher alertserver://docs/widgets lesen.',
    inputSchema: S.obj('', { id: S.str('Widget-ID (a–z, 0–9, -), wird der Ordnername'), files: FILES }, { required: ['id', 'files'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      if (!id) throw new HttpError(400, 'Ungültige Widget-ID');
      if (deps.widgets.exists(id)) throw new HttpError(409, `Widget „${id}“ gibt es schon – zum Ändern write_widget_files verwenden`);
      const files = fileList(a.files);
      const backupId = backup('create_widget', `Widget „${id}“ angelegt`, [{ path: deps.widgets.dirPath(id), dir: true }]);
      const w = deps.widgets.installFiles(files, id, false);
      return { widget: { id: w.id, name: w.name, layer: w.layer }, backupId };
    },
  },

  // ---------------- Bearbeiten
  {
    name: 'update_alert', level: 'edit', title: 'Alert ändern', annotations: WR,
    description: 'Felder eines Alerts ändern (nur die angegebenen; layout und testVars werden zusammengeführt). Mit changes.name umbenennen.',
    inputSchema: S.obj('', { name: S.str('bisheriger Alert-Name'), changes: S.obj('zu ändernde Felder', ALERT_FIELDS) }, { required: ['name', 'changes'] }),
    run: (a) => {
      const existing = deps.alerts.get(needArg(a, 'name'));
      if (!existing) throw new HttpError(404, `Alert „${a.name}“ nicht gefunden`);
      const backupId = backup('update_alert', `Alert „${existing.name}“ geändert`, [{ path: alertPath() }]);
      return { alert: deps.alerts.save(existing.name, mergeAlert(existing, needArg(a, 'changes'))), backupId };
    },
  },
  {
    name: 'write_media_text', level: 'edit', title: 'HTML-/SVG-/CSS-Datei schreiben', annotations: WR,
    description: 'HTML-, SVG- oder CSS-Datei in den Medien anlegen oder überschreiben (CSS z.B. für ein Widget-Feld vom Typ media mit accept "css").',
    inputSchema: S.obj('', { name: S.str('Dateiname'), content: S.str('neuer Inhalt') }, { required: ['name', 'content'] }),
    run: (a) => {
      const { name } = deps.media.checkName(needArg(a, 'name'));
      if (!deps.media.TEXT_EXT.has(path.extname(name).toLowerCase())) throw new HttpError(400, 'Nur .html, .htm oder .svg');
      const backupId = backup('write_media_text', `Datei „${name}“ geschrieben`, [{ path: path.join(cfg.MEDIA_DIR, name) }]);
      return { ...deps.media.writeBuffer(name, Buffer.from(str(needArg(a, 'content'), 5e6), 'utf8'), true), backupId };
    },
  },
  {
    name: 'rename_media', level: 'edit', title: 'Datei oder Ordner umbenennen/verschieben', annotations: WR,
    description: 'Datei oder Ordner (mit "/" am Ende) in den Medien umbenennen oder verschieben; Verweise in Alerts, Widget-Einstellungen, Overlays und Webansichten werden angepasst. Fehlende Ordner werden angelegt.',
    inputSchema: S.obj('', { from: S.str('bisheriger Pfad, z.B. "raid.webm" oder Ordner "Raids/"'), to: S.str('vollständiger neuer Pfad, z.B. "Raids/raid.webm" – ohne Ordner landet die Datei im Hauptordner') }, { required: ['from', 'to'] }),
    run: (a) => {
      const from = needArg(a, 'from');
      const ask = needArg(a, 'to');
      const dir = deps.media.isFolder(from);
      const old = from.replace(/\/+$/, '');
      const abs = deps.media.fullPath(old);
      const name = dir ? deps.media.renameFolder(old, ask) : deps.media.rename(from, ask);
      if (name === old) return { name: from };
      // Verweise stehen noch auf dem alten Stand – erst sichern, dann anpassen
      const backupId = backup('rename_media', `${dir ? 'Ordner' : 'Datei'} „${old}“ → „${name}“`, [
        { path: alertPath() }, { path: widgetState() }, { path: overlayFile() }, { path: path.join(cfg.CONFIG_DIR, 'views.json') },
        { rename: { from: abs, to: path.join(cfg.MEDIA_DIR, name) } },
      ]);
      deps.renameMediaEverywhere(dir ? `${old}/` : from, dir ? `${name}/` : name);
      return { name: dir ? `${name}/` : name, backupId };
    },
  },
  {
    name: 'write_widget_files', level: 'edit', title: 'Widget-Dateien schreiben', annotations: WR,
    description: 'Dateien eines bestehenden Widgets anlegen oder überschreiben (andere Dateien bleiben).',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), files: FILES }, { required: ['id', 'files'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      if (!deps.widgets.exists(id)) throw new HttpError(404, `Widget „${a.id}“ nicht gefunden`);
      const files = fileList(a.files);
      const backupId = backup('write_widget_files', `Widget „${id}“: ${files.length} Datei(en)`, [{ path: deps.widgets.dirPath(id), dir: true }]);
      const w = deps.widgets.writeFiles(id, files);
      return { widget: { id: w.id, name: w.name }, backupId };
    },
  },
  {
    name: 'update_widget_settings', level: 'edit', title: 'Widget-Einstellungen ändern', annotations: WR,
    description: 'Einstellungen eines Widgets setzen (nur die angegebenen Felder). Gelten für die Einzelansicht /widget/<id>/view und für alle Instanzen in Overlays, soweit dort nicht einzelne Felder überschrieben sind (update_overlay_widget). Feldtyp "list": der Wert ist immer die ganze Liste als Array in der gewünschten Reihenfolge – [{ "id", "type", "enabled", "values": { Feld: Wert } }]; feste Einträge (items der widget.json) werden ergänzt, wenn sie fehlen, hinzufügen nur Typen mit add: true (neue id: 1–40 Zeichen A-Z a-z 0-9 _ -). Feldtyp "event": String, mit Punkt ein Streamer.bot-Ereignis (z.B. "Twitch.Cheer"), sonst ein Typ aus dem Stream-Protokoll.',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), settings: S.obj('Feldname -> Wert') }, { required: ['id', 'settings'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      const backupId = backup('update_widget_settings', `Widget „${id}“: Standard-Einstellungen`, [{ path: widgetState() }]);
      return { settings: deps.widgets.saveSettings(id, needArg(a, 'settings')), backupId };
    },
  },
  {
    name: 'update_widget_display', level: 'edit', title: 'Widget-Position (Einzelansicht)', annotations: WR,
    description: 'Standard-Position eines Widgets für die Einzelansicht /widget/<id>/view. Für ein Widget in einem Overlay: update_overlay_widget.',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), layout: POS }, { required: ['id', 'layout'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      const backupId = backup('update_widget_display', `Widget „${id}“: Position (Einzelansicht)`, [{ path: widgetState() }]);
      const w = deps.widgets.setOptions(id, { layout: { ...deps.widgets.describe(id).layout, ...needArg(a, 'layout') } });
      return { widget: { id: w.id, layout: w.layout }, backupId };
    },
  },
  {
    name: 'create_overlay', level: 'create', title: 'Overlay anlegen', annotations: WR,
    description: 'Neues Overlay anlegen (leer oder als Kopie). Der Name wird Teil der Adresse: /overlay/<name>, z.B. "gameplay". Danach mit add_overlay_widget füllen.',
    inputSchema: S.obj('', { name: S.str('Name (a–z, 0–9, -)'), copyFrom: S.str('Vorlage (optional)') }, { required: ['name'] }),
    run: (a) => {
      const backupId = backup('create_overlay', `Overlay „${a.name}“ angelegt`, [{ path: overlayFile() }]);
      return { overlay: deps.overlays.create(needArg(a, 'name'), a.copyFrom), backupId };
    },
  },
  {
    name: 'add_overlay_widget', level: 'edit', title: 'Widget zu Overlay hinzufügen', annotations: WR,
    description: 'Widget als neue Instanz in ein Overlay einfügen. Die Instanz erbt die Einstellungen des Widgets (auch spätere Änderungen); settings überschreibt einzelne Felder. Dasselbe Widget darf mehrfach vorkommen.',
    inputSchema: S.obj('', { overlay: S.str('Overlay-Name'), widget: S.str('Widget-ID'), settings: ITEM_FIELDS.settings, layout: POS, layer: ITEM_FIELDS.layer, order: ITEM_FIELDS.order }, { required: ['overlay', 'widget'] }),
    run: (a) => {
      const backupId = backup('add_overlay_widget', `Overlay „${a.overlay}“: ${a.widget} hinzugefügt`, [{ path: overlayFile() }]);
      const r = deps.overlays.addItem(needArg(a, 'overlay'), needArg(a, 'widget'), { settings: a.settings, layout: a.layout, layer: a.layer, order: a.order });
      return { iid: r.iid, overlay: r.overlay.name, items: r.overlay.items.length, backupId };
    },
  },
  {
    name: 'add_overlay_media', level: 'edit', title: 'Medium zu Overlay hinzufügen', annotations: WR,
    description: 'Bild, Video oder Ton aus den Medien direkt in ein Overlay einfügen (ohne Widget), z.B. einen animierten Rahmen. layout = Mittelpunkt x/y auf der Leinwand des Overlays und Größe (w/h in Pixeln oder scale in % der Originalgröße; ohne Angabe: Originalgröße, mittig). opts: { start: "immer"|"link" (Start per Link: /medium/<name>/start|stop|toggle), mode: Bild "immer"|"endlos-pause"|"anzahl"|"anzahl-pause", Video/Ton "endlos"|"endlos-pause"|"anzahl"|"anzahl-pause", count (Anzahl), pause (s), duration (s, Anzeigedauer für Bilder), fadeIn (s), fadeOut (s), end: "ausblenden"|"stehen", sound (Video: Ton an, Standard false), volume 0–100, opacity 0–100 }',
    inputSchema: S.obj('', {
      overlay: S.str('Overlay-Name'), file: S.str('Dateiname aus den Medien'), name: S.str('Name für Links (a–z, 0–9, -), Standard: Dateiname'),
      layout: POS_MEDIA, layer: ITEM_FIELDS.layer, order: ITEM_FIELDS.order, opts: S_OBJ('Abspiel-Einstellungen, siehe Beschreibung'),
    }, { required: ['overlay', 'file'] }),
    run: (a) => {
      const backupId = backup('add_overlay_media', `Overlay „${a.overlay}“: Medium ${a.file} hinzugefügt`, [{ path: overlayFile() }]);
      const r = deps.overlays.addMedia(needArg(a, 'overlay'), needArg(a, 'file'), { name: a.name, layout: a.layout, layer: a.layer, order: a.order, opts: a.opts });
      return { iid: r.iid, overlay: r.overlay.name, backupId };
    },
  },
  {
    name: 'update_overlay_media', level: 'edit', title: 'Medium im Overlay ändern', annotations: WR,
    description: 'Ein Medium in einem Overlay ändern (iid aus get_overlay, dort kind: "media"): file, name, layout, layer, order, opts (werden zusammengeführt). Entfernen mit remove_overlay_widget. opts: { start: "immer"|"link" (Start per Link: /medium/<name>/start|stop|toggle), mode: Bild "immer"|"endlos-pause"|"anzahl"|"anzahl-pause", Video/Ton "endlos"|"endlos-pause"|"anzahl"|"anzahl-pause", count (Anzahl), pause (s), duration (s, Anzeigedauer für Bilder), fadeIn (s), fadeOut (s), end: "ausblenden"|"stehen", sound (Video: Ton an, Standard false), volume 0–100, opacity 0–100 }',
    inputSchema: S.obj('', {
      overlay: S.str('Overlay-Name'), iid: S.str('ID des Mediums im Overlay'), file: S.str('neue Datei'), name: S.str('neuer Name für Links'),
      layout: POS_MEDIA, layer: ITEM_FIELDS.layer, order: ITEM_FIELDS.order, opts: S_OBJ('Abspiel-Einstellungen (nur geänderte)'),
    }, { required: ['overlay', 'iid'] }),
    run: (a) => {
      const backupId = backup('update_overlay_media', `Overlay „${a.overlay}“: Medium ${a.iid} geändert`, [{ path: overlayFile() }]);
      const o = deps.overlays.updateMedia(needArg(a, 'overlay'), needArg(a, 'iid'), { file: a.file, name: a.name, layout: a.layout, layer: a.layer, order: a.order, opts: a.opts });
      return { overlay: o.name, items: o.items.length, backupId };
    },
  },
  {
    name: 'update_overlay_widget', level: 'edit', title: 'Widget im Overlay ändern', annotations: WR,
    description: 'Eine Widget-Instanz in einem Overlay ändern: settings überschreibt einzelne Felder, inherit setzt Felder zurück auf den Wert des Widgets, layout wird zusammengeführt, inheritLayout = Position und Größe wie im Widget (auch spätere Änderungen). Dynamische Widgets (widget.json "size", z.B. Chat) ändern ihre Größe über die Größenfelder in settings statt über scale. iid aus get_overlay (dort: overrides = überschriebene Felder).',
    inputSchema: S.obj('', {
      overlay: S.str('Overlay-Name'), iid: S.str('Instanz-ID'), settings: ITEM_FIELDS.settings,
      inherit: { type: 'array', items: { type: 'string' }, description: 'Feldnamen, die wieder vom Widget geerbt werden sollen' },
      layout: POS, layer: ITEM_FIELDS.layer, order: ITEM_FIELDS.order, inheritLayout: S.bool('Position und Größe wie im Widget'),
    }, { required: ['overlay', 'iid'] }),
    run: (a) => {
      const backupId = backup('update_overlay_widget', `Overlay „${a.overlay}“: Instanz ${a.iid} geändert`, [{ path: overlayFile() }]);
      const o = deps.overlays.updateItem(needArg(a, 'overlay'), needArg(a, 'iid'), { settings: a.settings, inherit: a.inherit, layout: a.layout, layer: a.layer, order: a.order, inheritLayout: a.inheritLayout });
      return { item: o.items.find((i) => i.iid === a.iid), backupId };
    },
  },
  {
    name: 'update_overlay', level: 'edit', title: 'Overlay ändern', annotations: WR,
    description: 'Festlegen, welche Alert-Ziele ein Overlay zeigt (alertTargets: "alle" oder Ziel-IDs, [] = keine Alerts), bzw. Alerts ein-/ausschalten (alerts) und/oder das Overlay umbenennen (nicht "standard"; die OBS-Adresse ändert sich dann).',
    inputSchema: S.obj('', { name: S.str('Overlay-Name'), alertTargets: TARGETS, alerts: S.bool('Alerts anzeigen (true = bisherige Ziele bzw. „Standard“)'), newName: S.str('neuer Name (optional)') }, { required: ['name'] }),
    run: (a) => {
      const backupId = backup('update_overlay', `Overlay „${a.name}“ geändert`, [{ path: overlayFile() }]);
      let o = deps.overlays.get(needArg(a, 'name'));
      if (!o) throw new HttpError(404, `Overlay „${a.name}“ nicht gefunden`);
      if (a.alertTargets !== undefined) o = deps.overlays.setAlertTargets(o.name, a.alertTargets);
      else if (a.alerts !== undefined) o = deps.overlays.setAlerts(o.name, a.alerts);
      if (a.newName) o = deps.overlays.rename(o.name, a.newName);
      return { overlay: { name: o.name, alerts: o.alerts, alertTargets: o.alertTargets }, backupId };
    },
  },
  {
    name: 'list_views', level: 'read', title: 'Webansichten auflisten', annotations: RO,
    description: 'Webansichten (Monitoring, z.B. fürs Tablet am Tisch: /ansicht/<link>) mit Größe, Zugriff und Anzahl der Elemente. enabled = Funktion eingeschaltet.',
    inputSchema: S.obj('', {}),
    run: () => ({
      enabled: deps.views.isEnabled(),
      views: deps.views.list().map((v) => ({ name: v.name, link: v.slug, url: `/ansicht/${v.slug}`, width: v.width, height: v.height, heightMode: v.heightMode, access: v.access, elements: v.elements.length })),
    }),
  },
  {
    name: 'get_view', level: 'read', title: 'Webansicht lesen', annotations: RO,
    description: 'Eine Webansicht vollständig (Elemente mit id, type, x, y, w, h, settings) plus die verfügbaren Elementtypen mit ihren Feldern (elementTypes).',
    inputSchema: S.obj('', { link: S.str('Link der Ansicht (z.B. "tisch-tablet")') }, { required: ['link'] }),
    run: (a) => {
      const v = deps.views.get(needArg(a, 'link'));
      if (!v) throw new HttpError(404, `Webansicht „${a.link}“ nicht gefunden`);
      return { view: deps.views.publicView(v), elementTypes: deps.viewtypes.describe() };
    },
  },
  {
    name: 'create_view', level: 'create', title: 'Webansicht anlegen', annotations: WR,
    description: 'Neue Webansicht anlegen. view = { name (Pflicht, ergibt den Link), width, height, heightMode "fest"|"dynamisch", background, access "frei"|"geschuetzt", alerts { mode "keine"|"auswahl" (Alert-Namen in list)|"alle" (nach Zielen: targets "alle" oder Ziel-IDs, list = ausgenommene Alerts), list, sound, targets }, elements [{ type, x, y, w, h, settings }] }. Typen und Felder: get_view → elementTypes (oder einfach Standardwerte nutzen). Knöpfe funktionieren nur bei access "geschuetzt".',
    inputSchema: S.obj('', { view: S_OBJ('Die Webansicht') }, { required: ['view'] }),
    run: (a) => {
      if (!a.view || typeof a.view !== 'object') throw new HttpError(400, '"view" fehlt');
      const backupId = backup('create_view', `Webansicht „${a.view.name}“ angelegt`, [{ path: deps.views.FILE }]);
      const v = deps.views.saveView(null, { ...a.view, password: undefined });
      return { view: deps.views.publicView(v), url: `/ansicht/${v.slug}`, enabled: deps.views.isEnabled(), backupId };
    },
  },
  {
    name: 'update_view', level: 'edit', title: 'Webansicht ändern', annotations: WR,
    description: 'Webansicht ändern: Felder in "changes" überschreiben die vorhandenen (elements ersetzt die komplette Liste – vorher get_view lesen und Elemente mit ihrer id übernehmen). Ein Namenswechsel ändert den Link.',
    inputSchema: S.obj('', { link: S.str('Link der Ansicht'), changes: S_OBJ('Zu ändernde Felder') }, { required: ['link', 'changes'] }),
    run: (a) => {
      const v = deps.views.get(needArg(a, 'link'));
      if (!v) throw new HttpError(404, `Webansicht „${a.link}“ nicht gefunden`);
      const backupId = backup('update_view', `Webansicht „${v.name}“ geändert`, [{ path: deps.views.FILE }]);
      const { pwHash, ...cur } = v;
      const nv = deps.views.saveView(v.slug, { ...cur, ...(a.changes || {}), password: undefined });
      return { view: deps.views.publicView(nv), backupId };
    },
  },
  {
    name: 'set_views_enabled', level: 'edit', title: 'Webansichten ein-/ausschalten', annotations: WR,
    description: 'Funktion Webansichten ein- oder ausschalten (aus = alle Links gesperrt, Ereignisliste und Zähler stoppen).',
    inputSchema: S.obj('', { enabled: S.bool('eingeschaltet') }, { required: ['enabled'] }),
    run: (a) => {
      const backupId = backup('set_views_enabled', `Webansichten ${a.enabled ? 'ein' : 'aus'}geschaltet`, [{ path: deps.views.FILE }]);
      deps.views.setEnabled(!!a.enabled);
      return { enabled: deps.views.isEnabled(), backupId };
    },
  },
  {
    name: 'delete_view', level: 'full', title: 'Webansicht löschen', annotations: DEL,
    description: 'Webansicht löschen. Ihr Link zeigt danach nichts mehr.',
    inputSchema: S.obj('', { link: S.str('Link der Ansicht') }, { required: ['link'] }),
    run: (a) => {
      const backupId = backup('delete_view', `Webansicht „${a.link}“ gelöscht`, [{ path: deps.views.FILE }]);
      deps.views.removeView(needArg(a, 'link'));
      return { deleted: a.link, backupId };
    },
  },
  {
    name: 'set_css', level: 'edit', title: 'Aussehen (CSS) schreiben', annotations: WR,
    description: 'Eigenes CSS des Overlays komplett ersetzen (vorher get_css lesen). OBS übernimmt es sofort.',
    inputSchema: S.obj('', { css: S.str('kompletter CSS-Inhalt') }, { required: ['css'] }),
    run: (a) => {
      const backupId = backup('set_css', 'Aussehen (CSS) geändert', [{ path: deps.cssFile }]);
      fs.writeFileSync(deps.cssFile, str(a.css, 512 * 1024));
      deps.queue.reloadCss();
      return { saved: true, backupId };
    },
  },

  // ---------------- Löschen
  {
    name: 'delete_alert', level: 'full', title: 'Alert löschen', annotations: DEL,
    description: 'Alert löschen.',
    inputSchema: S.obj('', { name: S.str('Alert-Name') }, { required: ['name'] }),
    run: (a) => {
      const backupId = backup('delete_alert', `Alert „${a.name}“ gelöscht`, [{ path: alertPath() }]);
      deps.alerts.remove(needArg(a, 'name'));
      return { deleted: a.name, backupId };
    },
  },
  {
    name: 'delete_media', level: 'full', title: 'Datei löschen', annotations: DEL,
    description: `Datei aus den Medien löschen (wird aus Alerts und Overlays entfernt). Dateien über ${cfg.BACKUP_FILE_MAX_MB} MB werden nicht mitgesichert.`,
    inputSchema: S.obj('', { name: S.str('Dateiname') }, { required: ['name'] }),
    run: (a) => {
      const name = needArg(a, 'name');
      const backupId = backup('delete_media', `Datei „${name}“ gelöscht`, [{ path: alertPath() }, { path: overlayFile() }, { path: deps.media.fullPath(name) }]);
      deps.media.remove(name);
      deps.alerts.removeMediaRefs(name);
      deps.overlays.removeMediaFile(name);
      return { deleted: name, backupId };
    },
  },
  {
    name: 'delete_widget', level: 'full', title: 'Widget löschen', annotations: DEL,
    description: 'Widget inkl. Dateien löschen.',
    inputSchema: S.obj('', { id: S.str('Widget-ID') }, { required: ['id'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      const backupId = backup('delete_widget', `Widget „${id}“ gelöscht`, [{ path: deps.widgets.dirPath(id), dir: true }, { path: widgetState() }, { path: overlayFile() }]);
      deps.widgets.remove(id);
      deps.overlays.removeWidget(id);
      return { deleted: id, backupId };
    },
  },
  {
    name: 'remove_overlay_widget', level: 'full', title: 'Widget aus Overlay entfernen', annotations: DEL,
    description: 'Eine Widget-Instanz aus einem Overlay entfernen (das Widget selbst bleibt installiert).',
    inputSchema: S.obj('', { overlay: S.str('Overlay-Name'), iid: S.str('Instanz-ID') }, { required: ['overlay', 'iid'] }),
    run: (a) => {
      const backupId = backup('remove_overlay_widget', `Overlay „${a.overlay}“: Instanz ${a.iid} entfernt`, [{ path: overlayFile() }]);
      const o = deps.overlays.removeItem(needArg(a, 'overlay'), needArg(a, 'iid'));
      return { overlay: o.name, items: o.items.length, backupId };
    },
  },
  {
    name: 'delete_overlay', level: 'full', title: 'Overlay löschen', annotations: DEL,
    description: 'Overlay löschen ("standard" geht nicht). Die OBS-Quelle /overlay/<name> zeigt danach nichts mehr.',
    inputSchema: S.obj('', { name: S.str('Overlay-Name') }, { required: ['name'] }),
    run: (a) => {
      const backupId = backup('delete_overlay', `Overlay „${a.name}“ gelöscht`, [{ path: overlayFile() }]);
      deps.overlays.remove(needArg(a, 'name'));
      return { deleted: a.name, backupId };
    },
  },
  {
    name: 'delete_widget_file', level: 'full', title: 'Widget-Datei löschen', annotations: DEL,
    description: 'Eine Datei aus einem Widget löschen (nicht index.html).',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), path: S.str('Dateipfad') }, { required: ['id', 'path'] }),
    run: (a) => {
      const id = slugName(needArg(a, 'id'));
      const backupId = backup('delete_widget_file', `Widget „${id}“: ${a.path} gelöscht`, [{ path: deps.widgets.dirPath(id), dir: true }]);
      deps.widgets.deleteFile(id, needArg(a, 'path'));
      return { deleted: a.path, backupId };
    },
  },

  // ---------------- Live (eigener Schalter)
  {
    name: 'send_test_alert', level: 'read', live: true, title: 'Alert live an OBS senden', annotations: { ...WR, openWorldHint: true },
    description: 'Alert mit Testwerten in die echte Warteschlange stellen – erscheint im Stream!',
    inputSchema: S.obj('', { name: S.str('Alert-Name'), vars: S.obj('Variablen', {}, { additionalProperties: { type: 'string' } }) }, { required: ['name'] }),
    run: (a) => {
      const def = deps.alerts.get(needArg(a, 'name'));
      if (!def) throw new HttpError(404, `Alert „${a.name}“ nicht gefunden`);
      const vars = deps.alerts.cleanVars({ ...(def.testVars || {}), ...(a.vars || {}) });
      const built = deps.alerts.buildPlayable(def, vars, `test:${def.name}`);
      return { ...deps.queue.enqueue({ play: built.play, name: def.name, source: 'test', media: built.media, vars }), warnings: built.warnings };
    },
  },
  {
    name: 'send_event', level: 'read', live: true, title: 'Ereignis senden', annotations: { ...WR, openWorldHint: true },
    description: 'Ereignis ohne Anzeige ins Stream-Protokoll und an alle Widgets senden (wie /event), z.B. type "first-words".',
    inputSchema: S.obj('', { type: S.str('Ereignistyp'), data: S.obj('Variablen', {}, { additionalProperties: { type: 'string' } }) }, { required: ['type'] }),
    run: (a) => {
      const type = slugName(needArg(a, 'type'));
      return { event: deps.logEvent('event', type, deps.alerts.cleanVars(a.data || {})) };
    },
  },
  {
    name: 'start_widget', level: 'read', live: true, title: 'Widget starten', annotations: { ...WR, openWorldHint: true },
    description: 'Widget im Stream starten (läuft es schon: Neustart mit neuen Startdaten).',
    inputSchema: S.obj('', { id: S.str('Widget-ID'), startData: S.obj('Startdaten (optional)') }, { required: ['id'] }),
    run: (a) => deps.widgets.start(needArg(a, 'id'), a.startData || {}),
  },
  {
    name: 'stop_widget', level: 'read', live: true, title: 'Widget stoppen', annotations: { ...WR, openWorldHint: true },
    description: 'Widget im Stream stoppen.',
    inputSchema: S.obj('', { id: S.str('Widget-ID') }, { required: ['id'] }),
    run: (a) => deps.widgets.stop(needArg(a, 'id')),
  },
  {
    name: 'set_paused', level: 'read', live: true, title: 'Alerts pausieren', annotations: { ...WR, openWorldHint: true },
    description: 'Alerts pausieren (sammeln) oder fortsetzen.',
    inputSchema: S.obj('', { paused: S.bool('true = pausieren, false = fortsetzen') }, { required: ['paused'] }),
    run: (a) => { deps.queue.setPaused(!!a.paused); return { paused: !!a.paused }; },
  },
  {
    name: 'skip_current_alert', level: 'read', live: true, title: 'Aktuellen Alert überspringen', annotations: { ...WR, openWorldHint: true },
    description: 'Den gerade laufenden Alert abbrechen.',
    inputSchema: S.obj('', {}),
    run: () => ({ skipped: deps.queue.skip() }),
  },
];

const permitted = (t) => allows(t.level) && (!t.live || settings.live);

// ------------------------------------------------------------ Ressourcen (Doku)
const DOCS = [
  { uri: 'alertserver://docs/mcp', file: 'mcp.md', name: 'mcp', title: 'KI-Schnittstelle: Stufen, Werkzeuge, Arbeitsweise' },
  { uri: 'alertserver://docs/overlay-typen', file: 'overlay-typen.md', name: 'overlay-typen', title: 'Overlay-Typen: Anforderungen an Video, Audio, Bild, Text, HTML-Alert, Widget' },
  { uri: 'alertserver://docs/widgets', file: 'widgets.md', name: 'widgets', title: 'Widgets bauen: widget.json, SDK, Ereignisse, Stream-Protokoll' },
  { uri: 'alertserver://docs/chat', file: 'chat.md', name: 'chat', title: 'Chat-Overlay aus Streamer.bot: Einrichtung, Einstellungen, GIFs, Overlays je Szene' },
  { uri: 'alertserver://docs/streamerbot', file: 'streamerbot.md', name: 'streamerbot', title: 'Streamer.bot zentral: Ereignisse, Bibliothek, Alerts per WebSocket mit Filtern, Warnungen, Konsole, Credits' },
  { uri: 'alertserver://docs/webansichten', file: 'webansichten.md', name: 'webansichten', title: 'Webansichten (Monitoring): Seiten fürs Tablet mit Chat, Ereignissen, Knöpfen; Zugriff und Gerätefreigabe' },
  { uri: 'alertserver://docs/ki-prompt-widget', file: 'ki-prompt-widget.md', name: 'ki-prompt-widget', title: 'Vorgaben für KI-generierte Widgets und HTML-Alerts' },
  { uri: 'alertserver://sdk/widget-sdk.js', file: null, name: 'widget-sdk', title: 'Quelltext des Widget-SDK (/widget-sdk.js)', mime: 'text/javascript' },
];
function readDoc(d) {
  try {
    if (!d.file) return fs.readFileSync(path.join(cfg.PUBLIC_DIR, 'widget-sdk.js'), 'utf8');
    return fs.readFileSync(path.join(cfg.DOCS_DIR, d.file), 'utf8');
  } catch {
    return `Nicht verfügbar. Online: https://github.com/RicoAeckerle/streamer.bot-alert-server/blob/main/docs/${d.file || ''}`;
  }
}

// ------------------------------------------------------------ Prompts
const PROMPTS = [
  {
    name: 'html_alert_bauen', title: 'HTML-Alert bauen',
    description: 'Einen HTML-Alert (einmal pro Ereignis, in der Warteschlange) bauen und einrichten.',
    arguments: [
      { name: 'beschreibung', description: 'Was soll der Alert zeigen und wie animiert sein?', required: true },
      { name: 'alert_name', description: 'Name des Alerts (alertName aus Streamer.bot), z.B. "checkin"', required: false },
    ],
    text: (a) => `Baue mir einen HTML-Alert für den Streamer.bot Alert-Server.

Beschreibung: ${a.beschreibung || '(bitte nachfragen)'}
Alert-Name: ${a.alert_name || '(vorschlagen)'}

Vorgehen:
1. Lies die Ressourcen alertserver://docs/overlay-typen (Abschnitt "HTML-Alert") und alertserver://docs/ki-prompt-widget (Variante HTML-Alert).
2. Prüfe mit list_unknown_alerts bzw. get_alert, welche Variablen Streamer.bot schickt (z.B. user, count).
3. Lege die HTML-Datei mit create_media_text an: transparenter Hintergrund, 1920x1080, startet sofort von selbst,
   Werte aus der Adresse (URLSearchParams) oder über das SDK (AlertServer.vars), am Ende AlertServer.done() oder ein <video>, das endet.
4. Lege den Alert mit create_alert an: media = [die HTML-Datei], htmlParams z.B. "name={user}&count={count}", testVars mit Beispielwerten.
5. Prüfe mit render_alert. Live testen nur, wenn ich es ausdrücklich möchte (send_test_alert).`,
  },
  {
    name: 'widget_bauen', title: 'Widget bauen',
    description: 'Ein Widget (läuft parallel im Hintergrund oder dauerhaft) bauen und installieren.',
    arguments: [{ name: 'beschreibung', description: 'Was soll das Widget tun und anzeigen?', required: true }],
    text: (a) => `Baue mir ein Widget für den Streamer.bot Alert-Server.

Beschreibung: ${a.beschreibung || '(bitte nachfragen)'}

Vorgehen:
1. Lies alertserver://docs/widgets und alertserver://docs/ki-prompt-widget (dort stehen SDK, widget.json und alle Regeln).
2. Erstelle index.html (transparenter Hintergrund, 1920x1080, <script src="/widget-sdk.js">) und widget.json mit sinnvollen Einstellungsfeldern.
3. Installiere es mit create_widget (bei Änderungen write_widget_files).
4. Erkläre mir kurz, wie ich es starte (/widget/<id>/start) und was einstellbar ist. Starten nur auf meinen Wunsch (start_widget).`,
  },
  {
    name: 'alert_einrichten', title: 'Alert einrichten',
    description: 'Für ein von Streamer.bot empfangenes Ereignis einen passenden Alert anlegen.',
    arguments: [{ name: 'ereignis', description: 'z.B. "follow", "raid" oder "alle neuen"', required: false }],
    text: (a) => `Richte Alerts für empfangene Streamer.bot-Ereignisse ein${a.ereignis ? ` (${a.ereignis})` : ''}.

1. Hole mit list_unknown_alerts die empfangenen, noch nicht angelegten Alert-Namen samt Variablen.
2. Schlage pro Alert eine Text-Vorlage vor ({user}, **hervorheben**) und passende Medien aus list_media.
3. Lege sie nach meiner Bestätigung mit create_alert an und zeige das Ergebnis mit render_alert.`,
  },
];

const INSTRUCTIONS = `Streamer.bot Alert-Server: selbst gehosteter Alert-Dienst für OBS (eine Browserquelle, Leinwand standardmäßig 1920x1080 – siehe server_info.canvas).
- Alerts: Medium (Video/Sound/Bild/HTML) + Text-Vorlage mit Variablen aus Streamer.bot ({user}, {user|Ersatz}, **hervorheben**). Laufen in einer Warteschlange.
- HTML-Alerts: HTML-Datei in den Medien, im Alert anhaken, Werte über htmlParams ("name={user}&count={count}") oder AlertServer.vars.
- Widgets: HTML/JS-Overlays in den Ebenen background (z.B. Intro, Abspann) und persistent (z.B. Rahmen), laufen parallel unter den Alerts.
- Overlays: Zusammenstellungen für je eine OBS-Browserquelle (/overlay = "standard", /overlay/<name>), z.B. eins pro Szene.
  Jede Widget-Instanz im Overlay hat eigene Einstellungen, Position, Ebene, Reihenfolge; Alerts pro Overlay an/aus.
  Einzelnes Widget mit Standard-Einstellungen: /widget/<id>/view. Eingebaut: "chat" und "chat-gifs" (Chat aus Streamer.bot).
- Alert-Ziele: Jeder Alert hat Ziele (targets, Standard ["standard"] oder "alle"); ein Overlay zeigt nur Alerts seiner Ziele (alertTargets). list_alert_targets / manage_alert_targets.
- Position/Größe: Mittelpunkt x/y in Pixeln auf der Leinwand und scale in Prozent (Medien im Overlay auch w/h in Pixeln). Nicht über 100 % der Originalgröße skalieren, wenn es nicht gewünscht ist.
- Zeitangaben in Sekunden.
Arbeitsweise: zuerst server_info aufrufen. Vor dem Bauen von Widgets/HTML-Alerts die Ressourcen alertserver://docs/widgets und alertserver://docs/overlay-typen lesen.
Was erlaubt ist, legt der Nutzer in der Verwaltung fest (Stufe ${'${level}'}); nicht erlaubte Werkzeuge erscheinen nicht. Jede Änderung legt eine Sicherung an.
Live-Aktionen (send_test_alert, start_widget …) wirken sofort im Stream – nur auf ausdrücklichen Wunsch des Nutzers verwenden.`;

// ------------------------------------------------------------ JSON-RPC
function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}
const textResult = (obj, isError = false) => ({
  content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

function shortArgs(args) {
  const out = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (k === 'content' || k === 'base64' || k === 'css') out[k] = `(${String(v || '').length} Zeichen)`;
    else if (k === 'files' && Array.isArray(v)) out[k] = v.map((f) => f && f.path).join(', ');
    else out[k] = typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v).slice(0, 200);
  }
  return out;
}

async function callTool(params, ctx) {
  const name = params && params.name;
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { error: [-32602, `Unbekanntes Werkzeug: ${name}`] };
  const args = (params && params.arguments) || {};
  if (!permitted(tool)) {
    const why = tool.live && !settings.live
      ? 'Live-Aktionen sind in der Verwaltung nicht freigeschaltet (KI-Zugriff → „Live-Aktionen erlauben“).'
      : `Die Stufe „${LEVEL_LABEL[settings.level]}“ erlaubt das nicht (nötig: „${LEVEL_LABEL[tool.level]}“). Freischalten in der Verwaltung unter „KI-Zugriff“.`;
    record({ tool: name, ok: false, error: why, args: shortArgs(args), client: ctx.client, ip: ctx.ip });
    return { result: textResult(why, true) };
  }
  try {
    const out = await tool.run(args);
    if (tool.level !== 'read' || tool.live) {
      record({ tool: name, ok: true, args: shortArgs(args), client: ctx.client, ip: ctx.ip, backupId: out && out.backupId });
      log(`KI (${ctx.client || ctx.ip}): ${name} ${JSON.stringify(shortArgs(args)).slice(0, 200)}`);
    }
    return { result: textResult(out) };
  } catch (e) {
    const msg = e instanceof HttpError ? e.message : `Fehler: ${e.message}`;
    if (!(e instanceof HttpError)) log(`KI-Werkzeug ${name}: ${e.stack || e.message}`);
    record({ tool: name, ok: false, error: msg, args: shortArgs(args), client: ctx.client, ip: ctx.ip });
    return { result: textResult(msg, true) };
  }
}

async function dispatch(msg, ctx) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return msg && msg.id !== undefined ? rpcError(msg.id, -32600, 'Ungültige Anfrage') : null;
  }
  const isRequest = msg.id !== undefined && msg.id !== null;
  const p = msg.params || {};
  let result;
  switch (msg.method) {
    case 'initialize': {
      const want = p.protocolVersion;
      result = {
        protocolVersion: PROTOCOLS.includes(want) ? want : '2025-06-18',
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: 'streamerbot-alert-server', title: 'Streamer.bot Alert-Server', version: deps.version },
        instructions: INSTRUCTIONS.replace('${level}', LEVEL_LABEL[settings.level] + (settings.live ? ' + Live-Aktionen' : '')),
      };
      const ci = p.clientInfo || {};
      if (ci.name) log(`KI-Client verbunden: ${ci.name} ${ci.version || ''} (${ctx.ip})`);
      break;
    }
    case 'ping':
      result = {};
      break;
    case 'tools/list':
      result = {
        tools: TOOLS.filter(permitted).map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, ...t.annotations } })),
      };
      break;
    case 'tools/call': {
      const r = await callTool(p, ctx);
      if (r.error) return isRequest ? rpcError(msg.id, r.error[0], r.error[1]) : null;
      result = r.result;
      break;
    }
    case 'resources/list':
      result = { resources: DOCS.map((d) => ({ uri: d.uri, name: d.name, title: d.title, mimeType: d.mime || 'text/markdown' })) };
      break;
    case 'resources/templates/list':
      result = { resourceTemplates: [] };
      break;
    case 'resources/read': {
      const d = DOCS.find((x) => x.uri === p.uri);
      if (!d) return isRequest ? rpcError(msg.id, -32002, `Ressource nicht gefunden: ${p.uri}`) : null;
      result = { contents: [{ uri: d.uri, mimeType: d.mime || 'text/markdown', text: readDoc(d) }] };
      break;
    }
    case 'prompts/list':
      result = { prompts: PROMPTS.map(({ name, title, description, arguments: a }) => ({ name, title, description, arguments: a })) };
      break;
    case 'prompts/get': {
      const pr = PROMPTS.find((x) => x.name === p.name);
      if (!pr) return isRequest ? rpcError(msg.id, -32602, `Unbekannter Prompt: ${p.name}`) : null;
      result = { description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: pr.text(p.arguments || {}) } }] };
      break;
    }
    case 'logging/setLevel':
      result = {};
      break;
    default:
      if (msg.method.startsWith('notifications/')) return null;
      return isRequest ? rpcError(msg.id, -32601, `Methode nicht unterstützt: ${msg.method}`) : null;
  }
  return isRequest ? { jsonrpc: '2.0', id: msg.id, result } : null;
}

// ------------------------------------------------------------ HTTP
function send(res, status, obj, headers = {}) {
  const body = obj === null ? '' : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}

function checkToken(req, ip) {
  const f = fails.get(ip);
  if (f && f.until > Date.now()) throw new HttpError(429, 'Zu viele falsche Zugangsschlüssel – bitte eine Minute warten');
  const m = /^Bearer\s+(.+)$/i.exec(String(req.headers.authorization || ''));
  const given = Buffer.from(m ? m[1].trim() : '');
  const want = Buffer.from(settings.token);
  const ok = given.length === want.length && crypto.timingSafeEqual(given, want);
  if (ok) {
    fails.delete(ip);
    return;
  }
  const n = (f && f.until <= Date.now() ? 0 : f ? f.n : 0) + 1;
  fails.set(ip, { n, until: n >= 10 ? Date.now() + 60000 : 0 });
  if (fails.size > 500) fails.delete(fails.keys().next().value);
  throw new HttpError(401, m ? 'Zugangsschlüssel falsch' : 'Zugangsschlüssel fehlt (Header "Authorization: Bearer …")');
}

async function handle(req, res, ip, readRaw) {
  if (settings.level === 'off') {
    return send(res, 403, { error: 'Die KI-Schnittstelle ist in der Verwaltung ausgeschaltet (KI-Zugriff).' });
  }
  // Schutz gegen DNS-Rebinding/fremde Webseiten: Browser schicken Origin mit – nur der eigene Host ist erlaubt
  const origin = req.headers.origin;
  if (origin) {
    let host = '';
    try { host = new URL(origin).host; } catch { /* ungültig */ }
    if (host !== req.headers.host) return send(res, 403, { error: 'Fremde Herkunft (Origin) nicht erlaubt' });
  }
  try {
    checkToken(req, ip);
  } catch (e) {
    return send(res, e.status || 401, { error: e.message });
  }
  if (req.method === 'GET') return send(res, 405, { error: 'Nur POST (kein Server-Stream)' }, { Allow: 'POST' });
  if (req.method === 'DELETE') return send(res, 200, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'Nur POST' }, { Allow: 'POST' });

  let body;
  try {
    const raw = await readRaw(req, (cfg.MCP_MAX_UPLOAD_MB * 1.4 + 2) * 1048576);
    body = JSON.parse(raw.toString('utf8'));
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, rpcError(null, -32600, e.message));
    return send(res, 400, rpcError(null, -32700, 'Ungültiges JSON'));
  }
  const ctx = { ip, client: String(req.headers['user-agent'] || '').slice(0, 60) };
  const msgs = Array.isArray(body) ? body : [body];
  const out = [];
  for (const m of msgs) {
    try {
      const r = await dispatch(m, ctx);
      if (r) out.push(r);
    } catch (e) {
      log(`KI-Schnittstelle: ${e.stack || e.message}`);
      if (m && m.id !== undefined) out.push(rpcError(m.id, -32603, 'Interner Fehler'));
    }
  }
  if (!out.length) {
    res.writeHead(202);
    return res.end();
  }
  return send(res, 200, Array.isArray(body) ? out : out[0]);
}

module.exports = {
  init, handle, flush, adminState, setOptions, regenerateToken, clearActivity, LEVELS, LEVEL_LABEL,
  get token() { return settings.token; },
};
