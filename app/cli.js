#!/usr/bin/env node
'use strict';
/*
 * Befehle für die lokale Verwaltung (Windows-Installation: über „AlertServer.cmd …“):
 *   node app/cli.js passwort [neues-passwort]   Admin-Passwort setzen (ohne Angabe: Abfrage)
 *   node app/cli.js passwort-zuruecksetzen      Admin-Passwort löschen – danach am PC selbst neu vergeben
 *   node app/cli.js version                     installierte Version
 * Datenordner über DATA_DIR. ADMIN_PASSWORD (Docker) hat immer Vorrang vor der Datei.
 */
const readline = require('readline');
const cfg = require('./lib/config');

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.stdoutMuted = true;
    rl._writeToOutput = function (s) { if (!rl.stdoutMuted || s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

(async () => {
  const [cmd, arg] = process.argv.slice(2);
  const auth = require('./lib/auth');
  try {
    if (cmd === 'passwort') {
      let pw = arg;
      if (!pw) {
        pw = await askHidden('Neues Admin-Passwort: ');
        const pw2 = await askHidden('Wiederholen: ');
        if (pw !== pw2) throw new Error('Die beiden Passwörter sind nicht gleich');
      }
      auth.setPassword(pw);
      console.log(`Admin-Passwort gespeichert (${auth.ADMIN_FILE}). Alle bisherigen Anmeldungen sind ungültig.`);
      if (cfg.ADMIN_PASSWORD) console.log('Hinweis: ADMIN_PASSWORD ist gesetzt und hat Vorrang vor der Datei.');
    } else if (cmd === 'passwort-zuruecksetzen') {
      auth.resetPassword();
      console.log('Admin-Passwort gelöscht. Neues Passwort am PC selbst vergeben: http://localhost:' + cfg.PORT + '/admin');
    } else if (cmd === 'version') {
      console.log(cfg.VERSION);
    } else {
      console.log('Befehle: passwort [neu] | passwort-zuruecksetzen | version');
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(`Fehler: ${e.message}`);
    process.exitCode = 1;
  }
})();
