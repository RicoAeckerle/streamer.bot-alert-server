'use strict';
/*
 * Mitgelieferte Widgets (examples/widgets/) auf dem Stand des Servers halten.
 *   Beim Start: neue Beispiele kommen dazu (ohne Overlay), unveränderte werden aktualisiert, vom Nutzer geänderte
 *   bleiben (Angebot „Neue Fassung übernehmen“), gelöschte kommen nicht wieder. Einstellungen bleiben immer.
 * Unverändert = Prüfsumme aller Dateien steht in beispiel-fassungen.json (jede je ausgelieferte Fassung;
 *   ergänzt von tools/check-news.js) oder ist die zuletzt übernommene.        Datei: config/beispiele.json
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const media = require('./media');
const { cmpVersion } = require('./update');
const { HttpError, log, readJson, writeJsonAtomic, slugName } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'beispiele.json');
const KNOWN = readJson(path.join(__dirname, '..', 'beispiel-fassungen.json'), {});
/** Gab es schon vor 0.8.4: fehlen sie auf einem bestehenden Server, hat der Nutzer sie gelöscht */
const ORIGINAL = ['countdown', 'rahmen', 'ereignis-monitor'];
const JUNK = /^(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)$/i;
const TEXT = /\.(html?|css|js|mjs|json|txt|md|svg|xml|csv)$/i;
const SONG = /\.(mp3|ogg|wav|m4a)$/i;

let rec = { version: 1, widgets: {} }; // id -> { hash (zuletzt übernommene Fassung) | deleted, dismissed }

/** Prüfsumme eines Ordners: Namen und Inhalte aller Dateien, Zeilenenden egal */
function dirHash(dir) {
  const files = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (JUNK.test(e.name)) continue;
      if (e.isDirectory()) walk(path.join(d, e.name), `${rel}${e.name}/`);
      else if (e.isFile()) files.push(rel + e.name);
    }
  };
  walk(dir, '');
  const h = crypto.createHash('sha256');
  for (const f of files.sort()) {
    let data = fs.readFileSync(path.join(dir, f));
    if (TEXT.test(f)) data = Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    h.update(`${f}\0${data.length}\0`).update(data);
  }
  return h.digest('hex').slice(0, 32);
}

const srcDir = (id) => path.join(cfg.EXAMPLES_DIR, id);
const ownDir = (id) => path.join(cfg.WIDGETS_DIR, id);
const present = (id) => fs.existsSync(path.join(ownDir(id), 'index.html'));
function shipped() {
  try {
    return fs.readdirSync(cfg.EXAMPLES_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && slugName(d.name) === d.name && fs.existsSync(path.join(srcDir(d.name), 'index.html'))).map((d) => d.name).sort();
  } catch { return []; }
}
const info = (id, dir = srcDir(id)) => {
  const m = readJson(path.join(dir, 'widget.json'), {}) || {};
  return { id, name: String(m.name || id), version: String(m.version || '') };
};
const songs = (dir) => { try { return fs.readdirSync(path.join(dir, 'musik')).filter((f) => SONG.test(f)); } catch { return []; } };
const save = () => writeJsonAtomic(FILE, rec);

/** Ordner austauschen: erst vollständig kopieren, dann umbenennen – schlägt etwas fehl, bleibt die alte Fassung */
function copyIn(id) {
  const target = ownDir(id);
  const before = present(id) ? songs(target) : [];
  fs.mkdirSync(cfg.WIDGETS_DIR, { recursive: true });
  const tag = crypto.randomBytes(4).toString('hex');
  const tmp = path.join(cfg.WIDGETS_DIR, `.install-${tag}`);
  const old = path.join(cfg.WIDGETS_DIR, `.old-${tag}`);
  try {
    fs.cpSync(srcDir(id), tmp, { recursive: true });
    if (fs.existsSync(target)) fs.renameSync(target, old);
    try { fs.renameSync(tmp, target); } catch (e) {
      if (fs.existsSync(old)) fs.renameSync(old, target);
      throw e;
    }
  } finally {
    for (const d of [tmp, old]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* egal */ }
  }
  // Lieder auch in die Medien, damit sie in den Einstellungen auswählbar sind (vorhandene bleiben, gelöschte kommen nicht wieder)
  for (const f of songs(srcDir(id))) {
    if (before.includes(f) || media.locate(f)) continue;
    try { fs.copyFileSync(path.join(srcDir(id), 'musik', f), path.join(cfg.MEDIA_DIR, f), fs.constants.COPYFILE_EXCL); media.touched(); } catch (e) { log(`Lied ${f} nicht in die Medien kopiert: ${e.message}`); }
  }
}

/** Beim Start, vor widgets.init(). fresh = neuer Server; gibt { added, updated } zurück */
function sync(fresh) {
  const out = { added: [], updated: [] };
  const first = !fs.existsSync(FILE);
  rec = readJson(FILE, null) || { version: 1, widgets: {} };
  if (!rec.widgets || typeof rec.widgets !== 'object') rec.widgets = {};
  // nach einem Rückschritt auf eine ältere Serverversion nichts zurückdrehen
  if (rec.server && cmpVersion(cfg.VERSION, rec.server) < 0) return out;
  rec.server = cfg.VERSION;
  for (const id of shipped()) {
    try {
      const hash = dirHash(srcDir(id));
      const r = rec.widgets[id];
      if (!present(id)) {
        if (r || (first && !fresh && ORIGINAL.includes(id))) { rec.widgets[id] = { deleted: true }; continue; }
        copyIn(id);
        rec.widgets[id] = { hash };
        out.added.push(info(id));
        continue;
      }
      const cur = dirHash(ownDir(id));
      if (cur === hash) { rec.widgets[id] = { hash }; continue; }
      if ((KNOWN[id] || []).includes(cur) || (r && r.hash === cur)) {
        copyIn(id);
        rec.widgets[id] = { hash };
        out.updated.push(info(id));
        continue;
      }
      // geändert oder selbst hochgeladen: bleibt. Bei den alten Beispielen gilt die erste gesehene Fassung als Grundlage
      if (!r || r.deleted) rec.widgets[id] = { hash: first && ORIGINAL.includes(id) ? hash : null };
    } catch (e) {
      log(`Beispiel-Widget „${id}“ nicht aktualisiert: ${e.message}`);
    }
  }
  try { save(); } catch (e) { log(`Speichern von ${FILE} fehlgeschlagen: ${e.message}`); }
  const names = (l) => l.map((w) => w.name).join(', ');
  if (out.added.length) log(`Beispiel-Widgets hinzugefügt: ${names(out.added)}`);
  if (out.updated.length) log(`Beispiel-Widgets aktualisiert: ${names(out.updated)}`);
  return out;
}

/** Geänderte Widgets, für die es eine neuere mitgelieferte Fassung gibt: [{ id, name, version, own }] */
function offers() {
  const out = [];
  for (const id of shipped()) {
    const r = rec.widgets[id];
    if (!r || r.deleted || !present(id)) continue;
    try {
      const hash = shippedHash(id);
      if (r.hash === hash || r.dismissed === hash || dirHash(ownDir(id)) === hash) continue;
      out.push({ ...info(id), installed: info(id, ownDir(id)).version });
    } catch { /* nicht lesbar */ }
  }
  return out;
}
const hashCache = {}; // Fassung im Programm ändert sich zur Laufzeit nicht
const shippedHash = (id) => (hashCache[id] = hashCache[id] || dirHash(srcDir(id)));
function needOffer(id) {
  const o = offers().find((x) => x.id === id);
  if (!o) throw new HttpError(404, `Für „${id}“ gibt es keine neue mitgelieferte Fassung`);
  return o;
}
/** „Neue Fassung übernehmen“ (der Aufrufer sichert den alten Stand vorher) */
function apply(id) {
  const o = needOffer(id);
  copyIn(id);
  rec.widgets[id] = { hash: shippedHash(id) };
  save();
  log(`Beispiel-Widget „${o.name}“: mitgelieferte Fassung ${o.version} übernommen`);
  return o;
}
function dismiss(id) {
  needOffer(id);
  rec.widgets[id].dismissed = shippedHash(id);
  save();
}

module.exports = { sync, offers, needOffer, apply, dismiss, dirHash, shipped, ownDir, FILE };
