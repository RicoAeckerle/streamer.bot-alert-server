'use strict';
/*
 * Alert-Ziele: frei benannte Ziele, über die gesteuert wird, welche Overlays (und Webansichten) welche Alerts zeigen.
 *   Alert:   targets = 'alle' | [ids]   (neue Alerts: ['standard'])
 *   Overlay: alertTargets = 'alle' | [ids]  (leer = keine Alerts)
 * „Standard“ gibt es immer. Gespeichert werden IDs, deshalb ändert Umbenennen keine Verweise.
 * Datei: config/ziele.json
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'ziele.json');
const STANDARD = 'standard';
const ALLE = 'alle';
let data = { version: 1, list: [] };
let changeHook = () => {};

function init() {
  const d = readJson(FILE, null);
  if (d && Array.isArray(d.list)) {
    data = { version: 1, list: d.list.filter((t) => t && /^[a-z0-9]{4,16}$/.test(String(t.id)) && t.id !== STANDARD).map((t) => ({ id: String(t.id), name: cleanName(t.name) || String(t.id) })) };
  }
}
function save() {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, FILE);
  try { changeHook(); } catch (e) { log(`Ziele: ${e.message}`); }
}
const cleanName = (n) => String(n || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40);
const list = () => [{ id: STANDARD, name: 'Standard', fixed: true }, ...data.list];
const ids = () => new Set(list().map((t) => t.id));
const nameOf = (id) => (list().find((t) => t.id === id) || {}).name || id;

/** Auswahl bereinigen: 'alle' oder Liste bekannter IDs (unbekannte/gelöschte fallen weg); fehlt sie ganz -> def */
function norm(v, def = [STANDARD]) {
  if (v === ALLE) return ALLE;
  if (!Array.isArray(v)) return Array.isArray(def) ? [...def] : def;
  const known = ids();
  return [...new Set(v.map(String))].filter((x) => known.has(x));
}
/** Zeigt eine Anzeige (Overlay/Webansicht) mit den Zielen d einen Alert mit den Zielen a? */
function accepts(a, d) {
  const at = a === undefined ? [STANDARD] : a;
  if (!d || (Array.isArray(d) && !d.length) || (Array.isArray(at) && !at.length)) return false;
  if (at === ALLE || d === ALLE) return true;
  return at.some((x) => d.includes(x));
}
const label = (v) => (v === ALLE ? 'alle' : (Array.isArray(v) && v.length ? v.map(nameOf).join(', ') : '(keins)'));

function add(name) {
  const n = cleanName(name);
  if (!n) throw new HttpError(400, 'Bitte einen Namen für das Ziel eingeben');
  if (list().some((t) => t.name.toLowerCase() === n.toLowerCase())) throw new HttpError(409, `Ziel „${n}“ gibt es schon`);
  if (data.list.length >= 50) throw new HttpError(400, 'Höchstens 50 Ziele');
  const t = { id: crypto.randomBytes(4).toString('hex'), name: n };
  data.list.push(t);
  save();
  log(`Ziel „${n}“ angelegt`);
  return t;
}
function rename(id, name) {
  const t = data.list.find((x) => x.id === id);
  if (!t) throw new HttpError(id === STANDARD ? 400 : 404, id === STANDARD ? '„Standard“ lässt sich nicht umbenennen' : 'Ziel nicht gefunden');
  const n = cleanName(name);
  if (!n) throw new HttpError(400, 'Bitte einen Namen eingeben');
  if (list().some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) throw new HttpError(409, `Ziel „${n}“ gibt es schon`);
  log(`Ziel „${t.name}“ umbenannt in „${n}“`);
  t.name = n;
  save();
  return t;
}
function remove(id) {
  if (id === STANDARD) throw new HttpError(400, '„Standard“ lässt sich nicht löschen');
  const t = data.list.find((x) => x.id === id);
  if (!t) throw new HttpError(404, 'Ziel nicht gefunden');
  data.list = data.list.filter((x) => x.id !== id);
  save();
  log(`Ziel „${t.name}“ gelöscht`);
  return t;
}
/** Verweis auf ein gelöschtes Ziel aus einer Auswahl entfernen ('alle' bleibt) */
const without = (v, id) => (Array.isArray(v) ? v.filter((x) => x !== id) : v);
const onChange = (fn) => { changeHook = fn; };

module.exports = { init, list, norm, accepts, label, nameOf, add, rename, remove, without, onChange, STANDARD, ALLE, FILE };
