'use strict';
/*
 * Startet den eigentlichen Server als Kindprozess und startet ihn neu, wenn er mit Code 75 endet
 * (z.B. nach dem Zurückspielen einer Sicherung: alles wird frisch von der Platte gelesen).
 * Signale (docker stop) werden weitergereicht.
 */
const { spawn } = require('child_process');

const RESTART_CODE = 75;

function run(script) {
  const runAs = require('./privileges').dropPrivileges();
  let child = null;
  let stopping = false;
  const start = () => {
    child = spawn(process.execPath, [script, ...process.argv.slice(2)], {
      stdio: 'inherit',
      env: { ...process.env, ALERT_SERVER_CHILD: '1', ALERT_SERVER_RUNAS: runAs || '' },
    });
    child.on('exit', (code, signal) => {
      if (!stopping && code === RESTART_CODE) {
        console.log(`[${new Date().toISOString()}] Server wird neu gestartet …`);
        setTimeout(start, 300);
        return;
      }
      process.exit(code ?? (signal ? 1 : 0));
    });
  };
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(sig, () => {
      stopping = true;
      if (child && child.exitCode === null) child.kill(sig);
      else process.exit(0);
    });
  }
  start();
}

module.exports = { run, RESTART_CODE };
