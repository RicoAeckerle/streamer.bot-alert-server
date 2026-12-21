#!/usr/bin/env node
'use strict';
/*
 * Abgleich der Streamer.bot-Ereignisse mit der offiziellen Doku – vor JEDEM Build ausführen:
 *
 *   npm pack @streamerbot/client                      (-> Typen der WebSocket-Daten, dist/index.d.ts)
 *   git clone --depth 1 https://github.com/Streamerbot/docs   (-> Trigger-Variablen)
 *   node tools/update-sb-docs.js <pfad/zu/index.d.ts> <pfad/zu/docs> [client-version] [docs-commit]
 *
 * Schreibt app/lib/sbdocs.json und gibt aus, was sich gegenüber dem bisherigen Stand geändert hat
 * (kommt ins CHANGELOG; der Server erzeugt daraus beim Start Ereignis-Infos).
 */
const fs = require('fs');
const path = require('path');

const [dtsFile, docsDir, clientVersion = '', docsCommit = ''] = process.argv.slice(2);
if (!dtsFile || !fs.existsSync(dtsFile)) {
  console.error('Aufruf: node tools/update-sb-docs.js <index.d.ts> [docs-ordner] [client-version] [docs-commit]');
  process.exit(1);
}
const OUT = path.join(__dirname, '..', 'app', 'lib', 'sbdocs.json');
const dts = fs.readFileSync(dtsFile, 'utf8');

// ------------------------------------------------------------ Ereignisliste je Quelle
const sources = {};
const listBlock = dts.slice(dts.indexOf('declare const StreamerbotEvents'), dts.indexOf('type StreamerbotEventsType'));
for (const m of listBlock.matchAll(/readonly (\w+): readonly \[([^\]]*)\];/g)) {
  sources[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

// ------------------------------------------------------------ Typdefinitionen (type X = { ... };)
const types = {};
for (const m of dts.matchAll(/^type (\w+) = \{\n([\s\S]*?)\n\};/gm)) types[m[1]] = m[2];
const PRIM = /^(string|number|boolean|any|unknown|null|undefined|Date)(\s*\|.*)?$/;

/** Felder eines Objekt-Rumpfs (Text zwischen { }) flach machen; Arrays -> "name" (array) */
function fieldsOf(body, prefix = '', depth = 0, out = []) {
  if (depth > 3) return out;
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const m = /^(\w+)\??: (.*)$/.exec(line);
    if (!m) continue;
    const name = prefix + m[1];
    let t = m[2].replace(/;$/, '').trim();
    if (t === '{') {
      // verschachteltes Objekt bis zur passenden Klammer
      let lvl = 1;
      const inner = [];
      for (i++; i < lines.length; i++) {
        const l = lines[i];
        lvl += (l.match(/\{/g) || []).length - (l.match(/\}/g) || []).length;
        if (lvl <= 0) break;
        inner.push(l);
      }
      fieldsOf(inner.join('\n'), `${name}.`, depth + 1, out);
      continue;
    }
    if (/^Array<|\[\]$/.test(t)) { out.push({ path: name, type: 'array' }); continue; }
    if (PRIM.test(t)) { out.push({ path: name, type: t.split('|')[0].trim() }); continue; }
    if (types[t]) { fieldsOf(types[t], `${name}.`, depth + 1, out); continue; }
    out.push({ path: name, type: 'object' });
  }
  return out;
}

// ------------------------------------------------------------ Zuordnung Ereignis -> Typ
const payload = {};
for (const m of dts.matchAll(/^type (\w+)Events = VerifyEventTypes<'(\w+)', \{\n([\s\S]*?)\n\}>;/gm)) {
  const src = m[2];
  for (const e of m[3].matchAll(/^\s+(\w+): (\w+);/gm)) {
    const [, ev, t] = e;
    if (t === 'UnknownEventData' || !types[t]) continue;
    payload[`${src}.${ev}`] = fieldsOf(types[t]);
  }
}

// ------------------------------------------------------------ Trigger-Variablen aus der Doku (C#-Argumente)
const trigger = {};
const pascal = (s) => s.split(/[-_]/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
function walk(dir, fn) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, fn);
    else if (f.name.endsWith('.md')) fn(p);
  }
}
const SRC_DIR = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', trovo: 'Trovo', obs: 'Obs', general: 'General', misc: 'Misc', custom: 'Custom' };
if (docsDir) {
  const base = path.join(docsDir, 'streamerbot', '3.api', '2.triggers');
  if (fs.existsSync(base)) {
    walk(base, (file) => {
      const rel = path.relative(base, file).split(path.sep);
      const src = SRC_DIR[rel[0]];
      if (!src || !sources[src]) return;
      const text = fs.readFileSync(file, 'utf8');
      const fm = (text.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
      const vars = fm.includes('variables:') ? [...fm.split('variables:')[1].split(/\n\w/)[0].matchAll(/- name: (\w+)/g)].map((x) => x[1]) : [];
      const name = pascal(path.basename(file, '.md').replace(/^\d+\./, ''));
      // Dateiname ≈ Ereignisname (z.B. watch-streak -> WatchStreak); nur bekannte Ereignisse übernehmen
      const ev = sources[src].find((e) => e.toLowerCase() === name.toLowerCase())
        || sources[src].find((e) => e.toLowerCase() === name.toLowerCase().replace(/^twitch/, ''));
      if (ev && vars.length) trigger[`${src}.${ev}`] = vars;
    });
  }
}

const out = {
  generatedAt: new Date().toISOString().slice(0, 10),
  clientVersion,
  docsCommit,
  sources,
  events: Object.fromEntries([...new Set([...Object.keys(payload), ...Object.keys(trigger)])].sort().map((k) => [k, {
    ...(payload[k] ? { payload: payload[k] } : {}),
    ...(trigger[k] ? { trigger: trigger[k] } : {}),
  }])),
};

// ------------------------------------------------------------ Unterschiede zum bisherigen Stand
let old = null;
try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { /* erster Lauf */ }
if (old) {
  const evs = (o) => new Set(Object.entries(o.sources || {}).flatMap(([s, l]) => l.map((e) => `${s}.${e}`)));
  const a = evs(old);
  const b = evs(out);
  const added = [...b].filter((x) => !a.has(x));
  const removed = [...a].filter((x) => !b.has(x));
  const varKey = (o, k) => new Set([...(o.events[k] && o.events[k].payload || []).map((f) => f.path), ...(o.events[k] && o.events[k].trigger || [])]);
  const changed = [...b].filter((k) => a.has(k) && JSON.stringify([...varKey(old, k)].sort()) !== JSON.stringify([...varKey(out, k)].sort()));
  console.log(`Neue Ereignisse (${added.length}): ${added.join(', ') || '–'}`);
  console.log(`Entfernte Ereignisse (${removed.length}): ${removed.join(', ') || '–'}`);
  console.log(`Geänderte Variablen (${changed.length}): ${changed.join(', ') || '–'}`);
}
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.log(`${OUT}: ${Object.values(sources).flat().length} Ereignisse, ${Object.keys(payload).length} mit Datenaufbau, ${Object.keys(trigger).length} mit Trigger-Variablen`);
