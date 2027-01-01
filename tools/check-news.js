'use strict';
/*
 * Prüfung vor dem Build (npm run check):
 *   - app/neuigkeiten.json hat einen kurzen Eintrag für die Version aus package.json, CHANGELOG.md ebenso
 *   - app/beispiel-fassungen.json kennt jede ausgelieferte Fassung der Beispiel-Widgets
 * Neue Fassungen eintragen: node tools/check-news.js --write   (alte Prüfsummen nie entfernen)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { dirHash, shipped } = require('../app/lib/examples');
const version = require('../package.json').version;
const errors = [];

const points = JSON.parse(fs.readFileSync(path.join(root, 'app/neuigkeiten.json'), 'utf8'))[version];
if (!Array.isArray(points) || !points.length || points.length > 6) errors.push(`app/neuigkeiten.json: 1 bis 6 Punkte für ${version} eintragen`);
else for (const t of points) if (typeof t !== 'string' || t.length > 160) errors.push(`app/neuigkeiten.json: zu lang (max. 160 Zeichen): ${String(t).slice(0, 50)} …`);
if (!fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').includes(`## ${version} `)) errors.push(`CHANGELOG.md: Abschnitt für ${version} fehlt`);

const file = path.join(root, 'app/beispiel-fassungen.json');
const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
let added = 0;
for (const id of shipped()) {
  const hash = dirHash(path.join(root, 'examples/widgets', id));
  if ((known[id] || []).includes(hash)) continue;
  if (process.argv.includes('--write')) { known[id] = [...(known[id] || []), hash]; added++; } else errors.push(`app/beispiel-fassungen.json: Fassung von „${id}“ fehlt – node tools/check-news.js --write`);
}
if (added) fs.writeFileSync(file, `${JSON.stringify(known, null, 2)}\n`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`Neuigkeiten und Beispiele: ok${added ? ` (${added} Fassung(en) eingetragen)` : ''}`);
