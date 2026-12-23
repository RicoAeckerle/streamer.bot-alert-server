'use strict';
/*
 * Alert-Server – Starter für die Windows-Installation (läuft mit C:\AlertServer\node\node.exe).
 *
 * Ohne Befehl (Windows-Aufgabe beim Systemstart): startet den Server und hält ihn am Laufen.
 *   - Beendet sich der Server mit Code 76, liegt eine Update-Anfrage vor (update-request.json): die neue Version
 *     wird geladen, neben die alte entpackt und gestartet. Startet sie nicht, geht es automatisch zurück.
 *   - Absturz: Neustart nach kurzer Pause.
 * Befehle (über AlertServer.cmd, mit Administratorrechten):
 *   start | stop | neustart | status | update | kanal <latest|beta|dev> | passwort [neu] | passwort-zuruecksetzen | log
 * Dateien in diesem Ordner: alertserver.json (Einstellungen), app\<version>\, logs\, update-*.json, server.pid
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { spawn, spawnSync } = require('child_process');

const HOME = __dirname;
const CONF = path.join(HOME, 'alertserver.json');
const LOGS = path.join(HOME, 'logs');
const PID = path.join(HOME, 'server.pid');
const REQ = path.join(HOME, 'update-request.json');
const RES = path.join(HOME, 'update-result.json');
const NODE = process.execPath;
const REPO = 'RicoAeckerle/streamer.bot-alert-server';
const BRANCH = { latest: 'latest', beta: 'beta', dev: 'release' };
const TASK = 'Alert-Server';
const UPDATE_CODE = 76;

fs.mkdirSync(LOGS, { recursive: true });
function log(msg) {
  const line = `${new Date().toISOString()} [Starter] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(path.join(LOGS, 'starter.log'), line + '\r\n'); } catch (_) { /* egal */ }
}
const readJsonFile = (f, def) => {
  try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { return def; }
};
const writeJsonFile = (f, d) => {
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(d, null, 2));
  fs.renameSync(`${f}.tmp`, f);
};
const conf = () => readJsonFile(CONF, {});
const saveConf = (c) => writeJsonFile(CONF, c);
const appDir = (v) => path.join(HOME, 'app', v);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function cmpVersion(a, b) {
  const pa = String(a || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

// ------------------------------------------------------------ Laden und Entpacken
function download(url, max = 200 * 1048576) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': 'alert-server-starter' }, timeout: 60000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(download(new URL(res.headers.location, url).href, max)); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`HTTP ${res.statusCode} für ${url}`)); }
      const chunks = [];
      let n = 0;
      res.on('data', (c) => { n += c.length; if (n > max) req.destroy(new Error('Download zu groß')); else chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
    req.on('error', reject);
  });
}
async function channelVersion(channel) {
  const b = BRANCH[channel] || 'latest';
  let pkg;
  try {
    pkg = JSON.parse((await download(`https://raw.githubusercontent.com/${REPO}/${b}/package.json`, 1e6)).toString('utf8'));
  } catch (e) {
    // latest gibt es erst nach der ersten Freigabe – bis dahin beta
    if (b !== 'latest' || !/HTTP 404/.test(e.message)) throw e;
    console.log('Kanal latest: noch keine stabile Version – verwende beta');
    pkg = JSON.parse((await download(`https://raw.githubusercontent.com/${REPO}/beta/package.json`, 1e6)).toString('utf8'));
  }
  return String(pkg.version || '');
}
/** Version laden und nach app\<version> entpacken (nur, wenn noch nicht vorhanden) */
async function installVersion(v) {
  if (fs.existsSync(path.join(appDir(v), 'app', 'server.js'))) return;
  log(`Lade Version ${v} …`);
  const buf = await download(`https://codeload.github.com/${REPO}/zip/refs/tags/v${v}`);
  const c = conf();
  // ZIP-Entpacker aus der laufenden Version (ohne Abhängigkeiten)
  const { unzip } = require(path.join(appDir(c.active), 'app', 'lib', 'zip.js'));
  const files = unzip(buf, 500 * 1048576, 20000);
  const tmp = `${appDir(v)}.tmp`;
  fs.rmSync(tmp, { recursive: true, force: true });
  for (const f of files) {
    const rel = f.name.split('/').slice(1).join('/'); // Hauptordner "streamer.bot-alert-server-<v>/" weglassen
    if (!rel || rel.split('/').some((s) => s === '..')) continue;
    const dest = path.join(tmp, ...rel.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.data);
  }
  if (!fs.existsSync(path.join(tmp, 'app', 'server.js'))) throw new Error('Download enthält keinen Server (app/server.js fehlt)');
  fs.rmSync(appDir(v), { recursive: true, force: true });
  fs.renameSync(tmp, appDir(v));
  log(`Version ${v} entpackt`);
}
/** Alte Versionen aufräumen: aktive und vorherige bleiben */
function pruneVersions() {
  const c = conf();
  let dirs = [];
  try { dirs = fs.readdirSync(path.join(HOME, 'app')); } catch (_) { return; }
  for (const d of dirs) {
    if (d === c.active || d === c.previous || d.endsWith('.tmp')) continue;
    try { fs.rmSync(appDir(d), { recursive: true, force: true }); log(`Alte Version ${d} entfernt`); } catch (_) { /* egal */ }
  }
}

// ------------------------------------------------------------ Server betreiben
function killPid(pid) {
  if (!pid) return;
  try { spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch (_) { /* egal */ }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (_) { return false; }
}
function health(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 3000 }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => { try { resolve(JSON.parse(b)); } catch (_) { resolve(null); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
  });
}
function logStream() {
  const f = path.join(LOGS, 'server.log');
  try { if (fs.statSync(f).size > 5 * 1048576) fs.renameSync(f, `${f}.1`); } catch (_) { /* neu */ }
  return fs.createWriteStream(f, { flags: 'a' });
}

/** Update-Anfrage des Servers ausführen (vor dem nächsten Start) */
async function applyRequest() {
  const req = readJsonFile(REQ, null);
  if (!req) return;
  try { fs.unlinkSync(REQ); } catch (_) { /* egal */ }
  const c = conf();
  const v = String(req.version || '');
  if (!v || v === c.active) return;
  try {
    await installVersion(v);
    c.previous = c.active;
    c.active = v;
    c.pending = { version: v, from: c.previous, since: Date.now() };
    saveConf(c);
    log(`Wechsle auf ${v} (vorher ${c.previous})`);
  } catch (e) {
    log(`Update auf ${v} fehlgeschlagen: ${e.message}`);
    writeJsonFile(RES, { status: 'fehler', version: v, active: c.active, error: e.message, at: Date.now() });
  }
}
function rollback(reason) {
  const c = conf();
  if (!c.pending || !c.previous) return false;
  log(`Version ${c.active} startet nicht (${reason}) – zurück auf ${c.previous}`);
  writeJsonFile(RES, { status: 'zurueck', version: c.active, active: c.previous, reason, at: Date.now() });
  c.active = c.previous;
  c.previous = null;
  delete c.pending;
  saveConf(c);
  return true;
}

async function run() {
  // übrig gebliebenen Server (z.B. nach „Aufgabe beenden“) beenden
  const old = parseInt((() => { try { return fs.readFileSync(PID, 'utf8'); } catch (_) { return ''; } })(), 10);
  if (old && old !== process.pid && alive(old)) { log(`Beende übrig gebliebenen Server (PID ${old})`); killPid(old); }
  let crashes = 0;
  for (;;) {
    await applyRequest();
    const c = conf();
    if (!c.active || !fs.existsSync(path.join(appDir(c.active), 'app', 'server.js'))) { log('Keine installierte Version gefunden – bitte den Installer erneut ausführen'); await sleep(60000); continue; }
    const env = {
      ...process.env, DATA_DIR: c.dataDir, PORT: String(c.port || 8787), ALERT_SERVER_MODE: 'windows', ALERT_SERVER_HOME: HOME,
      ALERT_SERVER_CHANNEL: c.channel || 'latest', ALERT_SERVER_PARENT_PID: String(process.pid),
    };
    delete env.ALERT_SERVER_CHILD;
    log(`Starte Alert-Server ${c.active} (Port ${c.port || 8787}, Daten ${c.dataDir})`);
    const out = logStream();
    const child = spawn(NODE, [path.join(appDir(c.active), 'app', 'server.js')], { cwd: appDir(c.active), env, windowsHide: true });
    fs.writeFileSync(PID, String(child.pid));
    child.stdout.pipe(out);
    child.stderr.pipe(out);
    const started = Date.now();
    let exited = null;
    const done = new Promise((r) => child.on('exit', (code) => { exited = code; r(code); }));
    // neue Version: läuft sie? (sonst zurück)
    if (c.pending) {
      let ok = false;
      for (let i = 0; i < 40 && exited === null; i++) {
        await sleep(1500);
        const h = await health(c.port || 8787);
        if (h && h.version === c.active) { ok = true; break; }
      }
      const cc = conf();
      if (ok) {
        log(`Update auf ${c.active} erfolgreich`);
        writeJsonFile(RES, { status: 'ok', version: c.active, from: cc.pending ? cc.pending.from : null, at: Date.now() });
        delete cc.pending;
        saveConf(cc);
        pruneVersions();
      } else if (exited === null) {
        killPid(child.pid);
        await done;
        rollback('antwortet nicht');
        continue;
      }
    }
    const code = await done;
    out.end();
    if (code === UPDATE_CODE) { log('Server beendet für ein Update'); crashes = 0; continue; }
    if (conf().pending && rollback(`beendet mit Code ${code}`)) continue;
    if (code === 0) { log('Server beendet'); return; }
    crashes = Date.now() - started > 120000 ? 0 : crashes + 1;
    const wait = Math.min(60, 3 * 2 ** Math.min(crashes, 4));
    log(`Server beendet mit Code ${code} – Neustart in ${wait} s`);
    await sleep(wait * 1000);
  }
}

// ------------------------------------------------------------ Befehle
function schtasks(args) {
  const r = spawnSync('schtasks', args, { encoding: 'utf8' });
  return r.status === 0;
}
function stopAll() {
  const pid = parseInt((() => { try { return fs.readFileSync(PID, 'utf8'); } catch (_) { return ''; } })(), 10);
  schtasks(['/End', '/TN', TASK]);
  if (pid && alive(pid)) killPid(pid);
}
async function cmdUpdate() {
  const c = conf();
  const v = await channelVersion(c.channel || 'latest');
  console.log(`Installiert: ${c.active} · Kanal ${c.channel}: ${v}`);
  if (!v || cmpVersion(v, c.active) <= 0) { console.log('Alles aktuell.'); return; }
  await installVersion(v);
  stopAll();
  await sleep(1500);
  const cc = conf();
  cc.previous = cc.active;
  cc.active = v;
  cc.pending = { version: v, from: cc.previous, since: Date.now() };
  saveConf(cc);
  schtasks(['/Run', '/TN', TASK]);
  console.log(`Update auf ${v} gestartet – startet die neue Version nicht, geht es automatisch zurück auf ${cc.previous}.`);
}
function cli(args) {
  const c = conf();
  const r = spawnSync(NODE, [path.join(appDir(c.active), 'app', 'cli.js'), ...args], { stdio: 'inherit', env: { ...process.env, DATA_DIR: c.dataDir, PORT: String(c.port || 8787) } });
  return r.status || 0;
}

(async () => {
  const [cmd, arg] = process.argv.slice(2);
  try {
    if (!cmd) return await run();
    if (cmd === 'start') { console.log(schtasks(['/Run', '/TN', TASK]) ? 'Alert-Server gestartet.' : 'Start fehlgeschlagen.'); return; }
    if (cmd === 'stop') { stopAll(); console.log('Alert-Server gestoppt.'); return; }
    if (cmd === 'neustart') { stopAll(); await sleep(1500); schtasks(['/Run', '/TN', TASK]); console.log('Alert-Server neu gestartet.'); return; }
    if (cmd === 'status') {
      const h = await health(c().port || 8787);
      console.log(h ? `Läuft: Version ${h.version} – http://localhost:${c().port || 8787}/admin` : 'Läuft nicht.');
      return;
    }
    if (cmd === 'update') return await cmdUpdate();
    if (cmd === 'kanal') {
      if (!BRANCH[arg]) { console.log('Kanal: latest | beta | dev'); process.exitCode = 2; return; }
      const cc = c(); cc.channel = arg; saveConf(cc);
      console.log(`Kanal auf ${arg} gestellt. Jetzt „update“ ausführen, um die Version des Kanals zu installieren.`);
      return;
    }
    if (cmd === 'passwort') { process.exitCode = cli(arg ? ['passwort', arg] : ['passwort']); return; }
    if (cmd === 'passwort-zuruecksetzen') { process.exitCode = cli(['passwort-zuruecksetzen']); return; }
    if (cmd === 'log') { spawn('explorer', [LOGS], { detached: true, stdio: 'ignore' }).unref(); return; }
    console.log('Befehle: start | stop | neustart | status | update | kanal <latest|beta|dev> | passwort [neu] | passwort-zuruecksetzen | log | deinstallieren');
    process.exitCode = 2;
  } catch (e) {
    log(`Fehler: ${e.message}`);
    process.exitCode = 1;
  }
  function c() { return conf(); }
})();
