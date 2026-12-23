#!/usr/bin/env node
'use strict';
/*
 * Prüft die PowerShell-Skripte unter windows/ (läuft bei "npm run check" und vor jedem Build):
 *   - Typografische Anführungszeichen „ “ ” ‘ ’ ‚ außerhalb von Kommentaren: PowerShell liest sie wie " bzw. ',
 *     ein Text endet dann mitten im Satz und der Rest wird zu einem weiteren Argument (Fehler im Installer 0.7.3).
 *     Stattdessen »…« verwenden.
 *   - Externe Programme mit `2>$null` bzw. `2>&1` direkt aufgerufen, obwohl $ErrorActionPreference = 'Stop': Windows
 *     PowerShell 5.1 bricht dann ab, sobald das Programm nach stderr schreibt (Fehler im Installer 0.7.4).
 *     Stattdessen Invoke-Quiet { … } bzw. cmd /c "… >nul 2>&1".
 *   - Kodierung: UTF-8 mit BOM (sonst zeigt Windows PowerShell 5.1 Umlaute falsch) und CRLF.
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'windows');
const BAD = /[\u201E\u201C\u201D\u2018\u2019\u201A]/;
let errors = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ps1'))) {
  const raw = fs.readFileSync(path.join(dir, f));
  if (!(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf)) { console.error(`${f}: UTF-8 ohne BOM`); errors++; }
  const text = raw.toString('utf8');
  if (/[^\r]\n/.test(text)) { console.error(`${f}: Zeilenenden nicht CRLF`); errors++; }
  const stop = /\$ErrorActionPreference\s*=\s*'Stop'/i.test(text);
  let block = false;
  text.split(/\r?\n/).forEach((line, i) => {
    let code = line;
    if (block) { const e = code.indexOf('#>'); if (e < 0) return; code = code.slice(e + 2); block = false; }
    const s = code.indexOf('<#');
    if (s >= 0) { block = !code.includes('#>', s); code = code.slice(0, s); }
    const hash = code.search(/(^|\s)#/); // einfacher Zeilenkommentar
    if (hash >= 0) code = code.slice(0, hash);
    if (stop && /2>\s*(\$null|&1)/.test(code) && !/function\s+Invoke-Quiet/.test(code) && !/& \$Block/.test(code)) {
      console.error(`${f}:${i + 1}: stderr-Umleitung bei $ErrorActionPreference = 'Stop' – bricht in PowerShell 5.1 ab, Invoke-Quiet { … } verwenden:\n  ${line.trim()}`);
      errors++;
    }
    if (BAD.test(code)) { console.error(`${f}:${i + 1}: typografisches Anführungszeichen – PowerShell liest es als Quote, »…« verwenden:\n  ${line.trim()}`); errors++; }
  });
}
if (errors) { console.error(`${errors} Problem(e) in windows/*.ps1`); process.exit(1); }
console.log('windows/*.ps1: ok');
