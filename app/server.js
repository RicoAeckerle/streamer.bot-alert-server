'use strict';
/*
 * Alert-Server für Streamer.bot + OBS
 *
 * WICHTIG: Nur für das lokale Netz gedacht – niemals öffentlich erreichbar machen (siehe SECURITY.md).
 *
 * Öffentlich (ohne Passwort):  /overlay  /alert  /skip  /clear  (+ Medien/Assets für das Overlay)
 * Mit Passwort:                /admin    /api/*
 *
 * Keine npm-Abhängigkeiten – läuft direkt mit dem offiziellen node-Image.
 */
const runAs = require('./lib/privileges').dropPrivileges(); // muss zuerst passieren
const http = require('http');
const fs = require('fs');
const path = require('path');
const cfg = require('./lib/config');
const { HttpError, log, sendJson, readBody, readRaw, slugName } = require('./lib/util');
const media = require('./lib/media');
const alerts = require('./lib/alerts');
const queue = require('./lib/queue');
const auth = require('./lib/auth');
const netfilter = require('./lib/netfilter');

// ------------------------------------------------------------ Start
for (const dir of [cfg.CONFIG_DIR, cfg.MEDIA_DIR]) {
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch (e) {
    log(`Ordner ${dir} konnte nicht angelegt werden: ${e.message}`);
  }
}
const CSS_FILE = path.join(cfg.CONFIG_DIR, 'custom.css');
if (!fs.existsSync(CSS_FILE)) {
  try {
    fs.copyFileSync(path.join(cfg.DEFAULTS_DIR, 'custom.css'), CSS_FILE);
  } catch (e) {
    log(`custom.css konnte nicht angelegt werden: ${e.message}`);
  }
}

// Erster Start: Beispielvideo + Beispiel-Alert anlegen (nur einmal, danach nie wieder)
const INIT_MARK = path.join(cfg.CONFIG_DIR, '.initialized');
if (!fs.existsSync(INIT_MARK)) {
  try {
    const firstRun = !fs.existsSync(path.join(cfg.CONFIG_DIR, 'alerts.json'))
      && fs.readdirSync(cfg.MEDIA_DIR).filter((f) => !f.startsWith('.')).length === 0;
    if (firstRun) {
      fs.copyFileSync(path.join(cfg.DEFAULTS_DIR, 'beispiel.webm'), path.join(cfg.MEDIA_DIR, 'beispiel.webm'));
      fs.writeFileSync(path.join(cfg.CONFIG_DIR, 'alerts.json'), JSON.stringify({
        version: 1,
        alerts: [{
          name: 'beispiel', enabled: true, media: ['beispiel.webm'], text: 'Danke für den Follow, **{user|TestUser}**!',
          volume: 80, duration: cfg.DEFAULT_DURATION, style: '', testVars: { user: 'TestUser' },
          lastVars: null, lastVarsAt: null, lastTriggered: null, count: 0,
        }],
      }, null, 2));
      log('Erster Start: Beispiel-Alert „beispiel“ angelegt');
    }
    fs.writeFileSync(INIT_MARK, new Date().toISOString());
  } catch (e) {
    log(`Ersteinrichtung übersprungen: ${e.message}`);
  }
}

netfilter.init();
alerts.init();
queue.init();
auth.init();

const page = (name) => path.join(cfg.PUBLIC_DIR, name);
const redirect = (res, to, headers = {}) => {
  res.writeHead(303, { Location: to, ...headers });
  res.end();
};
const clientIp = (req) => netfilter.normalizeIp(req.socket.remoteAddress);

// ------------------------------------------------------------ /alert
const RESERVED = new Set(['alert', 'alertName', 'video', 'media', 'file', 'text', 'volume', 'duration', 'style', 'token', 'vars']);

async function handleAlert(req, res, url) {
  const body = await readBody(req);
  const p = { ...Object.fromEntries(url.searchParams), ...(body && typeof body === 'object' && !Array.isArray(body) ? body : {}) };
  const rawVars = p.vars && typeof p.vars === 'object' ? { ...p.vars } : {};
  for (const [k, v] of Object.entries(p)) if (!RESERVED.has(k) && typeof v !== 'object') rawVars[k] = v;
  const vars = alerts.cleanVars(rawVars);
  const name = slugName(p.alert || p.alertName || '');

  // 1) Angelegter Alert
  const def = name ? alerts.get(name) : null;
  if (def) {
    alerts.recordReceived(def, vars);
    if (!def.enabled) {
      log(`Alert „${def.name}“ empfangen, ist aber deaktiviert`);
      return sendJson(res, 200, { ok: true, played: false, reason: 'deaktiviert' });
    }
    const built = alerts.buildPlayable(def, vars);
    built.warnings.forEach((w) => log(`Warnung (${def.name}): ${w}`));
    const r = queue.enqueue({ play: built.play, name: def.name, source: 'streamerbot', media: built.media, vars });
    return sendJson(res, 200, { ok: true, played: true, ...r, warnings: built.warnings });
  }

  // 2) Direktmodus: Video und/oder Text werden direkt mitgeschickt
  const directFile = p.video || p.media || p.file || vars.alertVideo || '';
  const directText = p.text !== undefined ? p.text : vars.alertText || '';
  if (directFile || String(directText).trim()) {
    if (directFile && !media.playable(directFile)) throw new HttpError(404, `Mediendatei nicht gefunden: ${directFile}`);
    const built = alerts.buildPlayable({
      text: directText,
      media: directFile ? [directFile] : [],
      volume: p.volume !== undefined ? p.volume : vars.alertVolume,
      duration: p.duration !== undefined ? p.duration : vars.alertDuration,
      style: p.style !== undefined ? p.style : vars.alertStyle,
    }, vars, '__direkt');
    const r = queue.enqueue({ play: built.play, name: null, source: 'direkt', media: built.media, vars });
    return sendJson(res, 200, { ok: true, played: true, ...r });
  }

  // 3) Unbekannter Name -> in der Verwaltung zum Anlegen anbieten
  if (name) {
    alerts.recordUnknown(name, vars);
    log(`Unbekannter Alert „${name}“ empfangen (${Object.keys(vars).length} Variablen)`);
    throw new HttpError(404, `Alert „${name}“ ist nicht angelegt – in der Verwaltung unter „Empfangen, aber nicht angelegt“ anlegen`);
  }
  throw new HttpError(400, 'Parameter "alert" (Alert-Name) fehlt');
}

// ------------------------------------------------------------ Verwaltungs-API
async function handleApi(req, res, url, p) {
  if (!auth.isAuthed(req)) throw new HttpError(401, 'Nicht angemeldet');
  // Schutz gegen fremde Seiten (CSRF): schreibende Aufrufe nur mit eigenem Header
  if (req.method !== 'GET' && req.headers['x-admin'] !== '1') throw new HttpError(403, 'Fehlender Header');
  const M = req.method;

  if (p === '/api/info' && M === 'GET') {
    return sendJson(res, 200, { ok: true, version: cfg.VERSION, maxUploadMb: cfg.MAX_UPLOAD_MB, defaultDuration: cfg.DEFAULT_DURATION });
  }
  if (p === '/api/state' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...queue.snapshot(), unknown: alerts.listUnknown() });
  }

  // --- Alerts
  if (p === '/api/alerts' && M === 'GET') return sendJson(res, 200, { ok: true, alerts: alerts.list() });
  if (p === '/api/alerts/save' && M === 'POST') {
    const b = await readBody(req);
    const a = alerts.save(b.originalName || null, b.alert || {});
    log(`Alert „${a.name}“ gespeichert`);
    return sendJson(res, 200, { ok: true, alert: a });
  }
  if (p === '/api/alerts/delete' && M === 'POST') {
    const b = await readBody(req);
    alerts.remove(b.name);
    log(`Alert „${b.name}“ gelöscht`);
    return sendJson(res, 200, { ok: true });
  }
  if ((p === '/api/alerts/render' || p === '/api/alerts/live') && M === 'POST') {
    const b = await readBody(req);
    const def = alerts.normalize(b.alert || {}, null, { requireName: false });
    const vars = alerts.cleanVars(b.vars);
    const built = alerts.buildPlayable(def, vars, `test:${def.name}`);
    if (p === '/api/alerts/render') {
      return sendJson(res, 200, { ok: true, alert: { id: `vorschau-${Date.now()}`, ...built.play }, warnings: built.warnings });
    }
    const r = queue.enqueue({ play: built.play, name: def.name || null, source: 'test', media: built.media, vars });
    return sendJson(res, 200, { ok: true, ...r, warnings: built.warnings });
  }
  if (p === '/api/unknown/dismiss' && M === 'POST') {
    const b = await readBody(req);
    alerts.dismissUnknown(b.name);
    return sendJson(res, 200, { ok: true });
  }

  // --- Warteschlange & Verlauf
  if (p === '/api/queue/pause' && M === 'POST') {
    const b = await readBody(req);
    queue.setPaused(!!b.paused);
    return sendJson(res, 200, { ok: true, paused: !!b.paused });
  }
  if (p === '/api/queue/remove' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: queue.removeQueued(String(b.id || '')) });
  }
  if (p === '/api/queue/skip' && M === 'POST') return sendJson(res, 200, { ok: true, skipped: queue.skip() });
  if (p === '/api/queue/clear' && M === 'POST') return sendJson(res, 200, { ok: true, removed: queue.clear() });
  if (p === '/api/history/replay' && M === 'POST') {
    const b = await readBody(req);
    return sendJson(res, 200, { ok: true, ...queue.replay(String(b.id || '')) });
  }
  if (p === '/api/history/clear' && M === 'POST') {
    queue.clearHistory();
    return sendJson(res, 200, { ok: true });
  }

  // --- Medien
  if (p === '/api/media' && M === 'GET') {
    const usage = alerts.mediaUsage();
    const files = media.list().map((f) => ({ ...f, usedBy: usage[f.name] || [] }));
    return sendJson(res, 200, { ok: true, files, maxUploadMb: cfg.MAX_UPLOAD_MB });
  }
  if (p === '/api/media/check' && M === 'GET') {
    return sendJson(res, 200, { ok: true, ...media.checkName(url.searchParams.get('name')) });
  }
  if (p === '/api/media/upload' && (M === 'PUT' || M === 'POST')) {
    const r = await media.saveUpload(req, url.searchParams.get('name'), url.searchParams.get('overwrite') === '1');
    log(`Upload: ${r.name} (${(r.size / 1048576).toFixed(1)} MB${r.replaced ? ', ersetzt' : ''})`);
    return sendJson(res, 200, { ok: true, ...r });
  }
  if (p === '/api/media/rename' && M === 'POST') {
    const b = await readBody(req);
    const to = media.rename(String(b.from || ''), String(b.to || ''));
    alerts.renameMediaRefs(String(b.from), to);
    log(`Datei umbenannt: ${b.from} -> ${to}`);
    return sendJson(res, 200, { ok: true, name: to });
  }
  if (p === '/api/media/delete' && M === 'POST') {
    const b = await readBody(req);
    media.remove(String(b.name || ''));
    alerts.removeMediaRefs(String(b.name));
    log(`Datei gelöscht: ${b.name}`);
    return sendJson(res, 200, { ok: true });
  }

  // --- Aussehen
  if (p === '/api/css' && M === 'GET') {
    let css = '';
    try {
      css = fs.readFileSync(CSS_FILE, 'utf8');
    } catch { /* leer */ }
    return sendJson(res, 200, { ok: true, css });
  }
  if (p === '/api/css' && M === 'PUT') {
    const css = (await readRaw(req, 512 * 1024)).toString('utf8');
    try {
      fs.writeFileSync(CSS_FILE, css);
    } catch (e) {
      throw new HttpError(500, `custom.css konnte nicht gespeichert werden (${e.code}) – config-Ordner als Read/Write mounten`);
    }
    queue.reloadCss();
    log('custom.css gespeichert');
    return sendJson(res, 200, { ok: true });
  }

  // --- Einrichtung
  if (p === '/api/streamerbot.cs' && M === 'GET') {
    const host = String(req.headers.host || `localhost:${cfg.PORT}`).replace(/[^A-Za-z0-9.:\-[\]]/g, '');
    const code = fs.readFileSync(path.join(cfg.DEFAULTS_DIR, 'SendAlert.cs'), 'utf8')
      .replace('http://192.168.178.10:8787/alert', `http://${host}/alert`);
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': 'attachment; filename="SendAlert.cs"',
      'Cache-Control': 'no-store',
    });
    return res.end(code);
  }

  throw new HttpError(404, 'Unbekannte API-Route: ' + p);
}

// ------------------------------------------------------------ Router
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const M = req.method;

  // ---- öffentlich
  if (p === '/') return redirect(res, '/admin');
  if (p === '/health') return sendJson(res, 200, { ok: true, version: cfg.VERSION });
  if (p === '/overlay') return media.serveFile(req, res, page('overlay.html'));
  if (p.startsWith('/static/')) return media.serveFile(req, res, page(path.basename(p)));
  if (p === '/custom.css') {
    if (fs.existsSync(CSS_FILE)) return media.serveFile(req, res, CSS_FILE);
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    return res.end('');
  }
  if (p.startsWith('/config-assets/')) {
    const base = path.join(cfg.CONFIG_DIR, 'assets');
    const full = path.resolve(base, decodeURIComponent(p.slice('/config-assets/'.length)));
    if (!full.startsWith(base + path.sep)) throw new HttpError(400, 'Ungültiger Pfad');
    return media.serveFile(req, res, full);
  }
  if (p.startsWith('/media/')) {
    const { full } = media.resolveMedia(decodeURIComponent(p.slice('/media/'.length)));
    return media.serveFile(req, res, full);
  }
  if (p === '/events') return queue.addClient(req, res, url.searchParams.get('ack') !== '0');
  if (p === '/done' && M === 'POST') {
    const b = await readBody(req);
    queue.finish(String(b.id || ''));
    return sendJson(res, 200, { ok: true });
  }
  if (p === '/alert') return handleAlert(req, res, url);
  if (p === '/skip') {
    await readBody(req);
    return sendJson(res, 200, { ok: true, skipped: queue.skip() });
  }
  if (p === '/clear') {
    await readBody(req);
    return sendJson(res, 200, { ok: true, removed: queue.clear() });
  }

  // ---- Anmeldung
  if (p === '/login' && M === 'GET') {
    if (auth.isAuthed(req)) return redirect(res, '/admin');
    return media.serveFile(req, res, page('login.html'));
  }
  if (p === '/login' && M === 'POST') {
    const ip = clientIp(req);
    const b = await readBody(req, 8 * 1024);
    if (!auth.enabled()) return redirect(res, '/login?e=nopw');
    if (auth.blocked(ip)) return redirect(res, '/login?e=wait');
    if (!auth.checkPassword(ip, b.password)) return redirect(res, '/login?e=1');
    return redirect(res, '/admin', { 'Set-Cookie': auth.loginCookie() });
  }
  if (p === '/logout') return redirect(res, '/login', { 'Set-Cookie': auth.logoutCookie() });

  // ---- geschützt
  if (p === '/admin') {
    if (!auth.isAuthed(req)) return redirect(res, auth.enabled() ? '/login' : '/login?e=nopw');
    return media.serveFile(req, res, page('admin.html'));
  }
  if (p.startsWith('/api/')) return handleApi(req, res, url, p);

  throw new HttpError(404, 'Unbekannte Route: ' + p);
}

const deniedLogged = new Map();
const server = http.createServer((req, res) => {
  const ip = clientIp(req);
  if (!netfilter.allowed(ip)) {
    if ((deniedLogged.get(ip) || 0) < Date.now() - 60000) {
      deniedLogged.set(ip, Date.now());
      log(`Zugriff verweigert für ${ip} (nicht in ALLOWED_NETWORKS)`);
      if (deniedLogged.size > 1000) deniedLogged.clear();
    }
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Zugriff verweigert');
  }
  handle(req, res).catch((err) => {
    const status = err.status || 500;
    if (status >= 500 && !(err instanceof HttpError)) log('Fehler:', err);
    else if (status !== 401) log(`${status} ${req.method} ${req.url.split('?')[0]}: ${err.message}`);
    if (!res.headersSent) sendJson(res, status, { ok: false, error: err.message, ...(err.extra || {}) });
    else res.end();
  });
});

server.requestTimeout = 0; // große Uploads nicht abbrechen
server.keepAliveTimeout = 65000;
server.listen(cfg.PORT, () => {
  log(`Alert-Server v${cfg.VERSION} läuft auf Port ${cfg.PORT}`);
  log(`Daten:   ${cfg.DATA_DIR}${runAs ? ` (läuft als ${runAs})` : ''}`);
  log(`Medien:  ${cfg.MEDIA_DIR}`);
  log(`Config:  ${cfg.CONFIG_DIR}`);
  log(`Verwaltung: ${auth.enabled() ? 'aktiv (Passwort gesetzt)' : 'GESPERRT – ADMIN_PASSWORD setzen'}`);
});

const shutdown = () => {
  log('Beende…');
  queue.shutdown();
  alerts.flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
