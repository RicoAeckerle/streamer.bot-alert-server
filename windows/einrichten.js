'use strict';
/*
 * Alert-Server – Einrichtung für das Windows-Setup (windows/setup.iss ruft diese Datei mit dem mitgelieferten Node.js auf).
 *
 *   einrichten   Einstellungen schreiben (install.json, alertserver.json); „mit Windows“ zusätzlich Rechte und Aufgabe
 *   alt          alte Skript-Installation (C:\AlertServer) entfernen – Daten bleiben liegen (braucht Administratorrechte)
 *   firewall     Firewall-Regel setzen bzw. entfernen (braucht Administratorrechte)
 *   entfernen    Aufgabe entfernen (Deinstallation, „mit Windows“)
 * Angaben: --name wert …
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const TASK = 'Alert-Server';
const RULE = 'Alert-Server';
const LOCAL_SERVICE = '*S-1-5-19';

const [cmd, ...rest] = process.argv.slice(2);
const opt = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) { opt[rest[i].slice(2)] = rest[i + 1]; i++; }

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return null; } };
const writeJson = (f, d) => { fs.writeFileSync(`${f}.tmp`, JSON.stringify(d, null, 2)); fs.renameSync(`${f}.tmp`, f); };
/** Windows-Programm ausführen; gibt true zurück, wenn es geklappt hat */
function run(exe, args) {
  const r = spawnSync(exe, args, { encoding: 'latin1', windowsHide: true });
  const ok = r.status === 0;
  console.log(`${ok ? 'ok ' : 'FEHLER'} ${exe} ${args.join(' ')}${ok ? '' : ` -> ${r.status} ${(r.stderr || r.stdout || (r.error && r.error.message) || '').trim()}`}`);
  return ok;
}
function cmpVersion(a, b) {
  const v = (x) => String(x || '0').split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const [pa, pb] = [v(a), v(b)];
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

// ------------------------------------------------------------ Firewall (nur Netzwerkprofil „Privat“)
function firewall(on, port, node) {
  // alte Regeln weg (auch die der Skript-Installation)
  for (const name of [RULE, `Alert-Server (TCP ${port})`, ...(opt.altport ? [`Alert-Server (TCP ${opt.altport})`] : [])]) {
    spawnSync('netsh', ['advfirewall', 'firewall', 'delete', 'rule', `name=${name}`], { windowsHide: true });
  }
  if (!on) return true;
  return run('netsh', ['advfirewall', 'firewall', 'add', 'rule', `name=${RULE}`, 'dir=in', 'action=allow', 'protocol=TCP',
    `localport=${port}`, 'profile=private', `program=${node}`, 'description=Alert-Server: Zugriff aus dem Heimnetz (Profil Privat)']);
}

// ------------------------------------------------------------ Aufgabe „mit Windows starten“ (Konto „Lokaler Dienst“)
const xml = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function createTask(home) {
  const node = process.execPath;
  const starter = path.join(__dirname, 'starter.js');
  const doc = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>Alert-Server für Streamer.bot (startet mit Windows)</Description></RegistrationInfo>
  <Triggers><BootTrigger><Enabled>true</Enabled></BootTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>S-1-5-19</UserId><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <RestartOnFailure><Interval>PT1M</Interval><Count>999</Count></RestartOnFailure>
  </Settings>
  <Actions Context="Author"><Exec>
    <Command>${xml(node)}</Command>
    <Arguments>${xml(`"${starter}"`)}</Arguments>
    <WorkingDirectory>${xml(__dirname)}</WorkingDirectory>
  </Exec></Actions>
</Task>`;
  const f = path.join(home, 'aufgabe.xml');
  fs.writeFileSync(f, Buffer.from(`\uFEFF${doc.replace(/\r?\n/g, '\r\n')}`, 'utf16le'));
  const ok = run('schtasks', ['/Create', '/TN', TASK, '/XML', f, '/F']);
  fs.rmSync(f, { force: true });
  return ok;
}

/** Betriebs- und Datenordner: Programme und Einstellungen nur für Admins und den Dienst änderbar */
function permissions(home, data) {
  const admins = ['*S-1-5-32-544:(OI)(CI)F', '*S-1-5-18:(OI)(CI)F', `${LOCAL_SERVICE}:(OI)(CI)M`];
  run('icacls', [home, '/setowner', '*S-1-5-32-544', '/T', '/C', '/Q']);
  let ok = run('icacls', [home, '/inheritance:r', '/grant:r', ...admins, '*S-1-5-32-545:(OI)(CI)RX', '/C', '/Q']);
  const inside = path.resolve(data).toLowerCase().startsWith(`${path.resolve(home).toLowerCase()}${path.sep}`);
  // eigener Datenordner: enthält Zugangsdaten -> normale Benutzer lesen nicht mit. Selbst gewählter Ordner: nur ergänzen
  ok = (inside
    ? run('icacls', [data, '/inheritance:r', '/grant:r', ...admins, '/C', '/Q'])
    : run('icacls', [data, '/grant', `${LOCAL_SERVICE}:(OI)(CI)M`, '/T', '/C', '/Q'])) && ok;
  return ok;
}

const commands = {
  einrichten() {
    const { home, version } = opt;
    const system = opt.start === 'system';
    const port = parseInt(opt.port, 10) || 8787;
    const lan = opt.lan === 'ja';
    const conf = path.join(home, 'alertserver.json');
    const old = readJson(conf) || {};
    // schon per Update neuer als dieses Setup? Dann bleibt die neuere Version
    const newer = old.active && cmpVersion(old.active, version) > 0 && fs.existsSync(path.join(home, 'app', old.active, 'app', 'server.js'));
    const active = newer ? old.active : version;
    fs.mkdirSync(path.join(home, 'logs'), { recursive: true });
    fs.mkdirSync(opt.daten, { recursive: true });
    const channel = ['latest', 'beta', 'dev'].includes(old.channel) ? old.channel : ['latest', 'beta', 'dev'].includes(opt.kanal) ? opt.kanal : 'latest';
    const keep = [old.active, old.previous].find((v) => v && v !== active && fs.existsSync(path.join(home, 'app', v, 'app', 'server.js')));
    writeJson(conf, { channel, port, dataDir: opt.daten, lan, active, previous: keep || null });
    writeJson(path.join(__dirname, 'install.json'), { setup: parseInt(opt.setup, 10) || 1, version, home, start: system ? 'system' : 'benutzer', tray: opt.tray === 'ja' });
    const flag = path.join(__dirname, 'mit-windows.txt'); // AlertServer.cmd fragt dann nach Administratorrechten
    if (!system) { fs.rmSync(flag, { force: true }); return true; }
    fs.writeFileSync(flag, 'Startet mit Windows: Befehle brauchen Administratorrechte.\r\n');
    const a = permissions(home, opt.daten);
    return createTask(home) && a;
  },
  alt() {
    const home = opt.alt;
    const c = readJson(path.join(home, 'alertserver.json'));
    if (!c) return true;
    run('schtasks', ['/End', '/TN', TASK]);
    let pid = 0;
    try { pid = parseInt(fs.readFileSync(path.join(home, 'server.pid'), 'utf8'), 10); } catch (_) { /* läuft nicht */ }
    if (pid && pid !== process.pid) {
      const t = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'latin1', windowsHide: true });
      if (/node\.exe/i.test(t.stdout || '')) run('taskkill', ['/PID', String(pid), '/T', '/F']);
    }
    run('schtasks', ['/Delete', '/TN', TASK, '/F']);
    opt.altport = c.port;
    firewall(opt.lan === 'ja', opt.port, opt.node);
    fs.rmSync(path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs\\Alert-Server'), { recursive: true, force: true });
    fs.rmSync(path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop', 'Alert-Server Verwaltung.url'), { force: true });
    // nur die Programmteile – der Datenordner bleibt an seinem Platz. node\ entfernt das Setup danach (läuft gerade noch)
    for (const f of ['app', 'logs', 'starter.js', 'AlertServer.cmd', 'uninstall.ps1', 'server.pid', 'update-request.json', 'update-result.json']) {
      try { fs.rmSync(path.join(home, f), { recursive: true, force: true, maxRetries: 5, retryDelay: 400 }); } catch (e) { console.log(`Rest bleibt liegen: ${f} (${e.message})`); }
    }
    fs.renameSync(path.join(home, 'alertserver.json'), path.join(home, 'alertserver.alt.json'));
    // Benutzerinstallation: Der Server läuft jetzt mit dem eigenen Konto und braucht Schreibrechte auf die Daten
    if (opt.benutzer) {
      run('icacls', [home, '/grant', `${opt.benutzer}:(OI)(CI)M`, '/C', '/Q']);
      if (c.dataDir) run('icacls', [c.dataDir, '/grant', `${opt.benutzer}:(OI)(CI)M`, '/T', '/C', '/Q']);
      try { run('icacls', [path.join(home, 'node'), '/grant', `${opt.benutzer}:(OI)(CI)M`, '/T', '/C', '/Q']); } catch (_) { /* egal */ }
    }
    return true;
  },
  firewall: () => firewall(opt.lan === 'ja', opt.port, opt.node || process.execPath),
  entfernen() { run('schtasks', ['/End', '/TN', TASK]); run('schtasks', ['/Delete', '/TN', TASK, '/F']); return firewall(false, opt.port); },
};
try {
  if (!commands[cmd]) throw new Error(`Unbekannter Befehl: ${cmd}`);
  process.exitCode = commands[cmd]() ? 0 : 1;
} catch (e) {
  console.error(`Fehler: ${e.message}`);
  process.exitCode = 1;
}
