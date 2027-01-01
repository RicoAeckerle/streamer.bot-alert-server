'use strict';
/*
 * Sicherungen vor Änderungen über die KI-Schnittstelle (MCP).
 * Vor jeder Änderung wird der bisherige Stand der betroffenen Dateien/Ordner kopiert
 * (config/backups/<id>/). "Wiederherstellen" setzt genau diesen Stand zurück – auch für
 * Dinge, die es vorher noch nicht gab (die werden dann wieder entfernt).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { HttpError, log, readJson, writeJsonAtomic } = require('./util');

const DIR = path.join(cfg.CONFIG_DIR, 'backups');
let afterRestore = () => {};

function init(onRestore) {
  afterRestore = onRestore || afterRestore;
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { log(`Sicherungsordner: ${e.message}`); }
}

/** Pfad relativ zu /data (nur innerhalb von DATA_DIR) */
function rel(abs) {
  const r = path.relative(cfg.DATA_DIR, abs);
  if (!r || r.startsWith('..') || path.isAbsolute(r)) throw new HttpError(500, `Sicherung: Pfad außerhalb von /data (${abs})`);
  return r.split(path.sep).join('/');
}
const abs = (r) => path.join(cfg.DATA_DIR, ...r.split('/'));

function dirSize(p) {
  let n = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const f = path.join(p, e.name);
    n += e.isDirectory() ? dirSize(f) : fs.statSync(f).size;
  }
  return n;
}

/**
 * Sicherung anlegen.
 * targets: [{ path: absoluter Pfad (Datei oder Ordner) }] oder [{ rename: { from, to } }]
 */
function create(tool, summary, targets) {
  const id = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '')}-${crypto.randomBytes(2).toString('hex')}`;
  const dir = path.join(DIR, id);
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  const items = [];
  const maxBytes = cfg.BACKUP_FILE_MAX_MB * 1024 * 1024;
  targets.forEach((t, i) => {
    if (t.rename) {
      items.push({ kind: 'rename', from: rel(t.rename.from), to: rel(t.rename.to) });
      return;
    }
    const r = rel(t.path);
    let st = null;
    try { st = fs.statSync(t.path); } catch { /* gab es noch nicht */ }
    if (!st) {
      items.push({ kind: t.dir ? 'dir' : 'file', path: r, existed: false });
      return;
    }
    const isDir = st.isDirectory();
    const size = isDir ? dirSize(t.path) : st.size;
    if (size > maxBytes) {
      items.push({ kind: isDir ? 'dir' : 'file', path: r, existed: true, skipped: true, size });
      return;
    }
    const copy = `files/${i}`;
    fs.cpSync(t.path, path.join(dir, copy), { recursive: isDir });
    items.push({ kind: isDir ? 'dir' : 'file', path: r, existed: true, copy, size });
  });
  const meta = { id, at: Date.now(), tool, summary, items };
  writeJsonAtomic(path.join(dir, 'meta.json'), meta);
  prune();
  return meta;
}

function prune() {
  const all = list();
  for (const b of all.slice(cfg.BACKUPS_MAX)) {
    try { fs.rmSync(path.join(DIR, b.id), { recursive: true, force: true }); } catch { /* egal */ }
  }
}

function list() {
  let ids = [];
  try { ids = fs.readdirSync(DIR).filter((n) => !n.startsWith('.')); } catch { return []; }
  return ids
    .map((id) => readJson(path.join(DIR, id, 'meta.json'), null))
    .filter((m) => m && m.id)
    .sort((a, b) => b.at - a.at);
}

/** Stand wiederherstellen – vorher wird der aktuelle Stand selbst gesichert */
function restore(id) {
  const meta = readJson(path.join(DIR, String(id).replace(/[^\w-]/g, ''), 'meta.json'), null);
  if (!meta) throw new HttpError(404, 'Sicherung nicht gefunden');
  // Sicherung des jetzigen Stands, damit sich auch das Wiederherstellen rückgängig machen lässt
  const now = meta.items.map((it) => (it.kind === 'rename'
    ? { rename: { from: abs(it.to), to: abs(it.from) } }
    : { path: abs(it.path), dir: it.kind === 'dir' }));
  create('wiederherstellen', `Stand vor dem Wiederherstellen von „${meta.summary}“`, now);

  const skipped = [];
  for (const it of [...meta.items].reverse()) {
    if (it.kind === 'rename') {
      const from = abs(it.to);
      const to = abs(it.from);
      if (fs.existsSync(from) && !fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); }
      continue;
    }
    const target = abs(it.path);
    if (!it.existed) {
      fs.rmSync(target, { recursive: true, force: true });
      continue;
    }
    if (it.skipped) {
      skipped.push(it.path);
      continue;
    }
    const src = path.join(DIR, meta.id, it.copy);
    fs.rmSync(target, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(src, target, { recursive: it.kind === 'dir' });
  }
  log(`Sicherung „${meta.summary}“ (${meta.id}) wiederhergestellt`);
  afterRestore(meta);
  return { id: meta.id, summary: meta.summary, skipped };
}

module.exports = { init, create, list, restore };
