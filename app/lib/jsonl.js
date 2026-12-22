'use strict';
/*
 * Liste als JSON-Zeilen-Datei (eine Zeile pro Eintrag): neue Einträge werden nur angehängt statt die ganze
 * Datei neu zu schreiben – so bleiben auch sehr lange („unbegrenzte“) Listen schnell.
 * Gelegentlich wird die Datei verdichtet (nach Kürzen auf die Obergrenze bzw. nach dem Leeren).
 */
const fs = require('fs');
const { log, isFrozen } = require('./util');

class JsonlStore {
  constructor(file) {
    this.file = file;
    this.pending = [];
    this.timer = null;
    this.lines = 0; // Zeilen in der Datei (für das Verdichten)
  }

  /** Alle Einträge lesen (kaputte Zeilen werden übersprungen) */
  load() {
    let text = '';
    try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') log(`${this.file}: ${e.message}`); return []; }
    const out = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* kaputte Zeile */ }
    }
    this.lines = out.length;
    return out;
  }

  /** Eintrag anhängen (gebündelt, spätestens nach 1 s auf der Platte) */
  append(entry) {
    this.pending.push(JSON.stringify(entry));
    if (!this.timer) this.timer = setTimeout(() => this.flush(), 1000);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.pending.length || isFrozen()) { this.pending = []; return; }
    const chunk = `${this.pending.join('\n')}\n`;
    this.lines += this.pending.length;
    this.pending = [];
    try { fs.appendFileSync(this.file, chunk); } catch (e) { log(`Speichern von ${this.file} fehlgeschlagen: ${e.message}`); }
  }

  /** Datei mit genau diesen Einträgen neu schreiben (Verdichten, Leeren) */
  rewrite(entries) {
    clearTimeout(this.timer);
    this.timer = null;
    this.pending = [];
    if (isFrozen()) return;
    const tmp = `${this.file}.tmp`;
    try {
      fs.writeFileSync(tmp, entries.length ? `${entries.map((e) => JSON.stringify(e)).join('\n')}\n` : '');
      fs.renameSync(tmp, this.file);
      this.lines = entries.length;
    } catch (e) { log(`Speichern von ${this.file} fehlgeschlagen: ${e.message}`); }
  }

  /** Verdichten, wenn die Datei deutlich mehr Zeilen hat als die Liste */
  maybeCompact(entries) {
    if (this.lines + this.pending.length > entries.length + Math.max(500, entries.length * 0.5)) {
      this.flush();
      this.rewrite(entries);
    }
  }
}

module.exports = { JsonlStore };
