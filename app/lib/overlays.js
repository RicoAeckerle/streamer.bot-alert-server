'use strict';
/*
 * Overlays: Zusammenstellungen mehrerer Widgets für eine OBS-Browserquelle.
 *
 *   /overlay            -> Overlay "standard"
 *   /overlay/<name>     -> Overlay <name>, z.B. /overlay/gameplay
 *
 * Ein Overlay enthält Instanzen von Widgets, jede mit eigener Position (Mittelpunkt auf 1920x1080, Größe in %),
 * Ebene (background/persistent) und Reihenfolge. Dasselbe Widget darf mehrfach vorkommen.
 * Einstellungen ERBT eine Instanz vom Widget (auch spätere Änderungen); gespeichert werden nur einzelne
 * überschriebene Felder ("overrides"). Wirksam = Standard des Widgets + overrides.
 * Starten/Stoppen bleibt pro Widget: eine Instanz ist sichtbar, wenn ihr Widget läuft.
 * "alertTargets" = Ziele, deren Alerts dieses Overlay zeigt ('alle' oder Liste, leer = keine Alerts; früher "alerts": an/aus).
 *
 * Medien (kind: "media"): eine Datei aus den Medien (Bild, Video, Ton) direkt im Overlay, ohne Widget –
 * mit Position, Ebene, Reihenfolge, Start (immer / per Link /medium/<name>/start) und Abspiel-Modus.
 */
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, slugName, clampInt, readJson, writeJsonAtomic } = require('./util');
const media = require('./media');
const targets = require('./targets');
const canvasMod = require('./canvas');

const FILE = path.join(cfg.CONFIG_DIR, 'overlays.json');
const FORMAT = 1;
const STANDARD = 'standard';
const MAX_ITEMS = 40;
const MAX_OVERLAYS = 50;

let data = { version: FORMAT, overlays: {} };
let widgets = null;
let onChange = () => {};

const iid = () => crypto.randomBytes(4).toString('hex');
const nameOf = (n) => slugName(n || '').slice(0, 40);

function init(widgetsModule, changeHandler) {
  widgets = widgetsModule;
  onChange = changeHandler || onChange;
  const existing = readJson(FILE, null);
  if (existing && existing.overlays && typeof existing.overlays === 'object') {
    data = { version: FORMAT, overlays: existing.overlays };
  } else {
    // Erster Start bzw. Update von 0.3: bisheriges Haupt-Overlay wird zum Overlay "standard"
    const items = widgets.legacyMainItems().map((it) => toStored({ iid: iid(), ...it })).filter(Boolean);
    data = { version: FORMAT, overlays: { [STANDARD]: { alerts: true, items } } };
    save();
    widgets.clearLegacy();
    log(`Overlay „${STANDARD}“ angelegt${items.length ? ` mit ${items.length} Widget(s): ${items.map((i) => i.widget).join(', ')}` : ''}`);
  }
  if (!data.overlays[STANDARD]) data.overlays[STANDARD] = { alerts: true, items: [] };
  // Format bis 0.4.1: vollständige Einstellungen je Instanz -> nur noch Abweichungen vom Widget speichern
  let converted = 0;
  for (const o of Object.values(data.overlays)) {
    o.items = (o.items || []).map((it) => {
      if (it && it.settings && !it.overrides) converted++;
      return toStored(it) || it;
    });
  }
  if (converted) {
    save();
    log(`Overlays: ${converted} Widget-Instanz(en) übernommen – gleiche Werte wie das Widget werden jetzt geerbt`);
  }
  log(`${Object.keys(data.overlays).length} Overlay(s): ${Object.keys(data.overlays).join(', ')}`);
}

function save() {
  writeJsonAtomic(FILE, data);
}
function changed() {
  save();
  onChange(publicList());
}

// ------------------------------------------------------------ Lesen
/**
 * Überschriebene Felder einer Instanz (nur gültige Felder, Werte geprüft).
 * Älteres Format mit vollständigen "settings": Felder mit gleichem Wert wie das Widget werden geerbt.
 */
function overridesOf(widget, w, raw) {
  const std = w.settings;
  let ov = raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : null;
  if (!ov && raw.settings && typeof raw.settings === 'object') {
    const full = widgets.coerceSettings(widget, raw.settings);
    ov = {};
    for (const k of Object.keys(raw.settings)) if (k in full && JSON.stringify(full[k]) !== JSON.stringify(std[k])) ov[k] = full[k];
  }
  const out = {};
  if (ov) {
    const coerced = widgets.coerceSettings(widget, ov);
    for (const k of Object.keys(ov)) if (k in (w.fields || {})) out[k] = coerced[k];
  }
  return out;
}
// ------------------------------------------------------------ Medien im Overlay
const MEDIA_MODES = ['immer', 'endlos', 'endlos-pause', 'anzahl', 'anzahl-pause'];
const numIn = (v, min, max, def) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Math.round(Number(v) * 10) / 10)) : def);
/** Abspiel-Einstellungen eines Mediums (Standard je Art: Bild dauerhaft, Video/Ton endlos) */
function normalizeMediaOpts(o, kind) {
  o = o && typeof o === 'object' ? o : {};
  let mode = MEDIA_MODES.includes(o.mode) ? o.mode : (kind === 'image' ? 'immer' : 'endlos');
  if (mode === 'immer' && kind !== 'image') mode = 'endlos';
  return {
    start: o.start === 'link' ? 'link' : 'immer',
    mode,
    count: clampInt(o.count, 1, 1000, 3),
    pause: numIn(o.pause, 0, 86400, 10),
    fadeIn: numIn(o.fadeIn, 0, 60, 0.5),
    fadeOut: numIn(o.fadeOut, 0, 60, 0.5),
    duration: numIn(o.duration, 0.5, 86400, 10), // Anzeigedauer für Bilder in den Modi mit Wiederholung
    end: o.end === 'stehen' ? 'stehen' : 'ausblenden',
    sound: o.sound === true, // Video: Ton an (Standard stumm)
    volume: clampInt(o.volume, 0, 100, 100),
    opacity: clampInt(o.opacity, 0, 100, 100),
  };
}
function normalizeMediaItem(raw) {
  const file = String(raw.file || '').replace(/\\/g, '/').replace(/^\/+/, '').slice(0, 500);
  if (!file || file.split('/').some((seg) => seg === '..')) return null;
  const kind = media.kindOf(file);
  if (!kind || kind === 'css' || kind === 'html') return null;
  return {
    iid: /^[a-f0-9]{4,16}$/.test(String(raw.iid || '')) ? String(raw.iid) : iid(),
    kind: 'media',
    file,
    mkind: kind,
    name: slugName(raw.name || media.baseName(file).replace(/\.[^.]+$/, '')).slice(0, 40) || 'medium',
    layout: widgets.normalizeLayout(raw.layout, { x: 960, y: 540, scale: 100, lock: true }),
    layer: widgets.LAYERS.includes(raw.layer) ? raw.layer : 'persistent',
    order: clampInt(raw.order, -1000, 1000, 0),
    opts: normalizeMediaOpts(raw.opts, kind),
    sizeNote: ['ignoriert', 'bestaetigt'].includes(raw.sizeNote) ? raw.sizeNote : '',
  };
}

function normalizeItem(raw) {
  if (raw && raw.kind === 'media') return normalizeMediaItem(raw);
  const widget = slugName(raw && raw.widget);
  if (!widget || !widgets.exists(widget)) return null;
  const w = widgets.describe(widget);
  const overrides = overridesOf(widget, w, raw);
  const inherit = raw.inheritLayout === true; // „Position und Größe wie im Widget“
  return {
    iid: /^[a-f0-9]{4,16}$/.test(String(raw.iid || '')) ? String(raw.iid) : iid(),
    widget,
    overrides,
    settings: { ...w.settings, ...overrides }, // wirksam (nur zur Info, wird nicht gespeichert)
    inheritLayout: inherit,
    sizeNote: ['ignoriert', 'bestaetigt'].includes(raw.sizeNote) ? raw.sizeNote : '',
    layout: inherit ? w.layout : widgets.normalizeLayout(raw.layout, w.defaultLayout),
    layer: widgets.LAYERS.includes(raw.layer) ? raw.layer : w.layer,
    order: clampInt(raw.order, -1000, 1000, w.order),
  };
}
/** Gespeicherte Form: ohne die wirksamen Einstellungen */
function toStored(raw) {
  const it = normalizeItem(raw);
  if (!it) return null;
  const { settings, mkind, ...rest } = it;
  return rest;
}
/** Overlay mit vollständigen Einstellungen (Standardwerte ergänzt, nicht mehr vorhandene Widgets entfernt) */
function get(name) {
  const n = nameOf(name) || STANDARD;
  const o = data.overlays[n];
  if (!o) return null;
  const at = targetsOf(o);
  return {
    name: n,
    alertTargets: at,
    alerts: at === targets.ALLE || at.length > 0, // zeigt überhaupt Alerts (zählt für die Warteschlange)
    ownCanvas: o.canvas || null,
    canvas: canvasMod.effective(o.canvas), // wirksame Leinwand dieses Overlays
    alertCanvas: canvasMod.central(), // Alerts sind auf der zentralen Leinwand positioniert
    items: (o.items || []).map(normalizeItem).filter(Boolean),
  };
}
function need(name) {
  const o = get(name);
  if (!o) throw new HttpError(404, `Overlay „${name}“ nicht gefunden`);
  return o;
}
function list() {
  return Object.keys(data.overlays)
    .sort((a, b) => (a === STANDARD ? -1 : b === STANDARD ? 1 : a.localeCompare(b, 'de')))
    .map(get);
}
/** Für die Overlay-Seiten (SSE) */
const publicList = () => Object.fromEntries(list().map((o) => [o.name, o]));
/** Ziele eines gespeicherten Overlays (älteres Format: alerts an -> „Standard“) */
function targetsOf(o) {
  if (!o) return [targets.STANDARD];
  if (o.alertTargets !== undefined) return targets.norm(o.alertTargets, []);
  return o.alerts !== false ? [targets.STANDARD] : [];
}
const alertTargetsOf = (name) => targetsOf(data.overlays[nameOf(name) || STANDARD]);
const alertsEnabled = (name) => {
  const t = alertTargetsOf(name);
  return t === targets.ALLE || t.length > 0;
};
/** In welchen Overlays steckt ein Widget? */
function usage(widgetId) {
  return list().filter((o) => o.items.some((i) => i.widget === widgetId)).map((o) => ({ name: o.name, count: o.items.filter((i) => i.widget === widgetId).length }));
}

// ------------------------------------------------------------ Ändern
function create(name, copyFrom) {
  const n = nameOf(name);
  if (!n) throw new HttpError(400, 'Bitte einen Namen angeben (a–z, 0–9, -) – er wird Teil der Adresse /overlay/<name>');
  if (data.overlays[n]) throw new HttpError(409, `Overlay „${n}“ gibt es schon`);
  if (Object.keys(data.overlays).length >= MAX_OVERLAYS) throw new HttpError(400, `Höchstens ${MAX_OVERLAYS} Overlays`);
  const src = copyFrom ? need(copyFrom) : { alertTargets: [targets.STANDARD], items: [] };
  data.overlays[n] = { alertTargets: src.alertTargets, items: src.items.map((i) => ({ ...JSON.parse(JSON.stringify(i)), iid: iid() })) };
  log(`Overlay „${n}“ angelegt${copyFrom ? ` (Kopie von „${copyFrom}“)` : ''}`);
  changed();
  return get(n);
}
function rename(from, to) {
  const f = nameOf(from);
  const t = nameOf(to);
  if (!data.overlays[f]) throw new HttpError(404, `Overlay „${from}“ nicht gefunden`);
  if (f === STANDARD) throw new HttpError(400, 'Das Overlay „standard“ (Adresse /overlay) kann nicht umbenannt werden');
  if (!t) throw new HttpError(400, 'Ungültiger Name');
  if (data.overlays[t] && t !== f) throw new HttpError(409, `Overlay „${t}“ gibt es schon`);
  if (t !== f) {
    data.overlays[t] = data.overlays[f];
    delete data.overlays[f];
    log(`Overlay „${f}“ heißt jetzt „${t}“`);
    changed();
  }
  return get(t);
}
function remove(name) {
  const n = nameOf(name);
  if (n === STANDARD) throw new HttpError(400, 'Das Overlay „standard“ (Adresse /overlay) kann nicht gelöscht werden');
  if (!data.overlays[n]) throw new HttpError(404, `Overlay „${name}“ nicht gefunden`);
  delete data.overlays[n];
  log(`Overlay „${n}“ gelöscht`);
  changed();
}
/** Overlay komplett speichern (aus dem Editor): { alerts, items: [{ iid, widget, settings, layout, layer, order }] } */
function put(name, input = {}) {
  const n = nameOf(name);
  if (!data.overlays[n]) throw new HttpError(404, `Overlay „${name}“ nicht gefunden`);
  const items = Array.isArray(input.items) ? input.items : [];
  if (items.length > MAX_ITEMS) throw new HttpError(400, `Höchstens ${MAX_ITEMS} Widgets pro Overlay`);
  const seen = new Set();
  const clean = [];
  for (const raw of items) {
    const it = toStored(raw);
    if (!it) continue;
    if (seen.has(it.iid)) it.iid = iid();
    seen.add(it.iid);
    clean.push(it);
  }
  const keepCanvas = 'canvas' in input ? (input.canvas ? canvasMod.norm(input.canvas) : null) : (data.overlays[n].canvas || null);
  // Ziele: aus der Eingabe, sonst unverändert (interne Aufrufe übergeben nur „alerts“)
  const at = 'alertTargets' in input ? targets.norm(input.alertTargets, []) : targetsOf(data.overlays[n]);
  data.overlays[n] = { alertTargets: at, items: clean, ...(keepCanvas ? { canvas: keepCanvas } : {}) };
  changed();
  return get(n);
}
/** Einzelne Instanz hinzufügen (KI-Schnittstelle): erbt die Einstellungen des Widgets, "settings" überschreibt einzelne Felder */
function addItem(name, widgetId, opts = {}) {
  const o = need(name);
  const w = widgets.describe(slugName(widgetId));
  // ohne Angabe: wie im Widget; ist die Leinwand des Widgets größer als die des Overlays, mittig und verkleinert (nie vergrößert)
  const c = o.canvas;
  const wc = w.canvas || c;
  const fit = Math.min(1, c.w / wc.w, c.h / wc.h);
  const base = wc.w === c.w && wc.h === c.h ? w.layout : { x: c.w / 2, y: c.h / 2, scale: Math.round(fit * 1000) / 10 };
  const it = normalizeItem({
    widget: w.id, overrides: opts.settings || {}, layout: { ...base, ...(opts.layout || {}) }, inheritLayout: opts.inheritLayout === true,
    layer: opts.layer || w.layer, order: opts.order ?? w.order,
  });
  return { overlay: put(o.name, { alerts: o.alerts, items: [...o.items, it] }), iid: it.iid };
}
/** changes.settings überschreibt Felder, changes.inherit (Liste) setzt Felder zurück auf den Wert des Widgets */
function updateItem(name, itemId, changes = {}) {
  const o = need(name);
  const idx = o.items.findIndex((i) => i.iid === itemId);
  if (idx < 0) throw new HttpError(404, `Instanz „${itemId}“ nicht in Overlay „${o.name}“`);
  const cur = o.items[idx];
  const overrides = { ...cur.overrides, ...(changes.settings || {}) };
  for (const k of Array.isArray(changes.inherit) ? changes.inherit : []) delete overrides[k];
  o.items[idx] = {
    ...cur,
    overrides,
    layout: { ...cur.layout, ...(changes.layout || {}) },
    inheritLayout: typeof changes.inheritLayout === 'boolean' ? changes.inheritLayout : cur.inheritLayout,
    layer: changes.layer || cur.layer,
    order: changes.order ?? cur.order,
  };
  return put(o.name, o);
}
function removeItem(name, itemId) {
  const o = need(name);
  if (!o.items.some((i) => i.iid === itemId)) throw new HttpError(404, `Instanz „${itemId}“ nicht in Overlay „${o.name}“`);
  return put(o.name, { alerts: o.alerts, items: o.items.filter((i) => i.iid !== itemId) });
}
function setAlerts(name, on) {
  const o = need(name);
  const cur = o.alertTargets;
  return put(o.name, { alertTargets: on ? (cur === targets.ALLE || cur.length ? cur : [targets.STANDARD]) : [], items: o.items });
}
function setAlertTargets(name, at) {
  const o = need(name);
  return put(o.name, { alertTargets: at, items: o.items });
}
/** Widget gelöscht: aus allen Overlays entfernen */
function removeWidget(widgetId) {
  let n = 0;
  for (const o of Object.values(data.overlays)) {
    const before = (o.items || []).length;
    o.items = (o.items || []).filter((i) => i.kind === 'media' || i.widget !== widgetId);
    n += before - o.items.length;
  }
  if (n) changed();
}
/** Medien umbenannt: Verweise in überschriebenen Widget-Einstellungen und Medien im Overlay mitziehen */
function renameMediaRefs(from, to) {
  let n = 0;
  for (const o of Object.values(data.overlays)) {
    for (const it of o.items || []) {
      if (it && it.kind === 'media') { const to2 = media.movedName(it.file, from, to); if (to2 !== null) { it.file = to2; n++; } continue; }
      if (it && it.overrides && widgets.exists(it.widget) && widgets.renameMediaIn(it.widget, it.overrides, from, to)) n++;
    }
  }
  if (n) changed();
  return n;
}
/** Datei gelöscht: Medien-Elemente mit dieser Datei aus allen Overlays entfernen */
function removeMediaFile(file) {
  let n = 0;
  for (const o of Object.values(data.overlays)) {
    const before = (o.items || []).length;
    o.items = (o.items || []).filter((i) => !(i.kind === 'media' && i.file === file));
    n += before - o.items.length;
  }
  if (n) changed();
  return n;
}
/** Medien im Overlay: Datei -> [Fundstellen] */
function mediaItemUsage() {
  const map = {};
  for (const [name, o] of Object.entries(data.overlays)) {
    for (const it of o.items || []) {
      if (it && it.kind === 'media') (map[it.file] = map[it.file] || []).push(`Overlay ${name} → Medium „${it.name}“`);
    }
  }
  return map;
}
/** Alle Medien-Elemente mit diesem Namen (für /medium/<name>/start) */
function mediaNames() {
  const out = new Set();
  for (const o of Object.values(data.overlays)) for (const it of o.items || []) if (it && it.kind === 'media') out.add(it.name);
  return out;
}
/** Medium als neues Element einfügen (KI-Schnittstelle) */
function addMedia(name, file, opts = {}) {
  const o = need(name);
  const it = normalizeMediaItem({ kind: 'media', file, name: opts.name, layout: { x: o.canvas.w / 2, y: o.canvas.h / 2, scale: 100, lock: true, ...(opts.layout || {}) }, layer: opts.layer, order: opts.order, opts: opts.opts });
  if (!it) throw new HttpError(400, 'Ungültige Datei – erlaubt sind Bilder, Videos und Töne aus den Medien');
  return { overlay: put(o.name, { alerts: o.alerts, items: [...o.items, it] }), iid: it.iid };
}
/** Medium-Element ändern: file, name, layout, layer, order, opts (zusammengeführt) */
function updateMedia(name, itemId, ch = {}) {
  const o = need(name);
  const idx = o.items.findIndex((i) => i.iid === itemId && i.kind === 'media');
  if (idx < 0) throw new HttpError(404, `Medium „${itemId}“ nicht in Overlay „${o.name}“`);
  const cur = o.items[idx];
  o.items[idx] = {
    ...cur, file: ch.file || cur.file, name: ch.name || cur.name, layout: { ...cur.layout, ...(ch.layout || {}) },
    layer: ch.layer || cur.layer, order: ch.order ?? cur.order, opts: { ...cur.opts, ...(ch.opts || {}) },
  };
  return put(o.name, o);
}
/** Nach dem Wiederherstellen einer Sicherung */
function reload() {
  const existing = readJson(FILE, null);
  if (existing && existing.overlays) data = { version: FORMAT, overlays: existing.overlays };
  if (!data.overlays[STANDARD]) data.overlays[STANDARD] = { alerts: true, items: [] };
  onChange(publicList());
}

module.exports = {
  init, get, list, publicList, alertsEnabled, alertTargetsOf, setAlertTargets,
  removeTarget: (id) => { for (const o of Object.values(data.overlays)) { const t = targetsOf(o); o.alertTargets = targets.without(t, id); delete o.alerts; } changed(); }, usage, create, rename, remove, put, addItem, updateItem, removeItem,
  setAlerts, removeWidget, reload, renameMediaRefs, rawData: () => data, saveRaw: () => changed(), removeMediaFile, mediaItemUsage, mediaNames, addMedia, updateMedia, MEDIA_MODES, FILE, STANDARD,
};
