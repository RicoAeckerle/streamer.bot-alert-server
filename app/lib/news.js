'use strict';
/*
 * „Neu in dieser Version“: nach einem Update einmalig in der Verwaltung, danach über die Versionsnummer abrufbar.
 * Kurztexte je Version: app/neuigkeiten.json (Details: CHANGELOG.md / GitHub).   Datei: config/neuigkeiten.json
 */
const path = require('path');
const cfg = require('./config');
const { cmpVersion } = require('./update');
const { log, readJson, writeJsonAtomic } = require('./util');

const FILE = path.join(cfg.CONFIG_DIR, 'neuigkeiten.json');
const TEXTS = readJson(path.join(__dirname, '..', 'neuigkeiten.json'), {});
const URL = 'https://github.com/RicoAeckerle/streamer.bot-alert-server';

let st = { version: cfg.VERSION, from: null, seen: true, added: [], updated: [] };
const save = () => { try { writeJsonAtomic(FILE, st); } catch (e) { log(`Speichern von ${FILE} fehlgeschlagen: ${e.message}`); } };
const merge = (a, b) => [...(a || []).filter((x) => !b.some((y) => y.id === x.id)), ...b];

/** changes = { added, updated } der Beispiel-Widgets aus examples.sync() */
function init(fresh, changes) {
  const old = readJson(FILE, null);
  const empty = { version: cfg.VERSION, from: null, seen: true, added: [], updated: [] };
  if (fresh) st = empty;
  else if (!old || !old.version) st = { ...empty, seen: false, ...changes }; // Update von einer Version vor 0.8.4
  else {
    const c = cmpVersion(cfg.VERSION, old.version);
    if (c > 0) {
      // noch nicht gelesene Neuigkeiten der Version davor mitnehmen
      const open = old.seen === false;
      st = { version: cfg.VERSION, from: open ? old.from : old.version, seen: false, added: open ? merge(old.added, changes.added) : changes.added, updated: open ? merge(old.updated, changes.updated) : changes.updated };
      if (open && !old.from) st.since = old.since || old.version;
    } else if (c < 0) st = empty; // zurück auf eine ältere Version
    else {
      st = { ...empty, ...old };
      if (changes.added.length || changes.updated.length) Object.assign(st, { seen: false, added: merge(st.added, changes.added), updated: merge(st.updated, changes.updated) });
    }
  }
  save();
}

/** Versionen, die angezeigt werden: nach "from" (bzw. ab "since") bis zur installierten, neueste zuerst */
function entries() {
  const from = (v) => (st.from ? cmpVersion(v, st.from) > 0 : cmpVersion(v, st.since || cfg.VERSION) >= 0);
  return Object.entries(TEXTS).filter(([v, l]) => Array.isArray(l) && from(v) && cmpVersion(v, cfg.VERSION) <= 0)
    .sort((a, b) => cmpVersion(b[0], a[0])).map(([version, points]) => ({ version, points }));
}
const state = (offers) => ({
  version: cfg.VERSION, from: st.from, unseen: !st.seen, entries: entries(), added: st.added, updated: st.updated, offers,
  releaseUrl: `${URL}/releases/tag/v${cfg.VERSION}`, changelogUrl: `${URL}/blob/main/CHANGELOG.md`,
});
function seen() {
  st.seen = true;
  save();
}

module.exports = { init, state, seen, FILE };
