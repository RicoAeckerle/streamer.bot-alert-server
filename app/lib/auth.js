'use strict';
/* Passwortschutz der Verwaltung: signiertes Cookie, kein Server-Speicher nötig (überlebt Neustarts) */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cfg = require('./config');
const { log } = require('./util');

const COOKIE = 'alert_admin';
let key = null;

function init() {
  if (!cfg.ADMIN_PASSWORD) {
    log('WARNUNG: ADMIN_PASSWORD ist nicht gesetzt – die Verwaltung ist gesperrt.');
    return;
  }
  const file = path.join(cfg.CONFIG_DIR, '.secret');
  let secret;
  try {
    secret = fs.readFileSync(file, 'utf8').trim();
  } catch { /* neu erzeugen */ }
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    try {
      fs.writeFileSync(file, secret, { mode: 0o600 });
    } catch (e) {
      log(`Hinweis: ${file} nicht schreibbar (${e.code}) – Anmeldungen gelten nur bis zum Neustart`);
    }
  }
  // Passwort fließt in den Schlüssel ein: Passwort ändern = alle Sitzungen ungültig
  key = crypto.createHmac('sha256', secret).update(cfg.ADMIN_PASSWORD).digest();
}

const enabled = () => !!key;
const sign = (s) => crypto.createHmac('sha256', key).update(s).digest('base64url');

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isAuthed(req) {
  if (!key) return false;
  const v = parseCookies(req)[COOKIE];
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function loginCookie() {
  const maxAge = cfg.SESSION_DAYS * 86400;
  const exp = String(Date.now() + maxAge * 1000);
  return `${COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
}
const logoutCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

// ------------------------------------------------------------ Webansichten
// Eigenes Cookie: öffnet nur Webansichten (nie die Verwaltung). Inhalt: Ablauf + Liste der Ansichten ("*" = alle)
const VIEW_COOKIE = 'alert_view';
function viewScopes(req) {
  if (!key) return new Set();
  const v = parseCookies(req)[VIEW_COOKIE];
  if (!v) return new Set();
  const [exp, scopes, sig] = v.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return new Set();
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(`view:${exp}.${scopes}`));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return new Set();
  return new Set(Buffer.from(scopes, 'base64url').toString('utf8').split(',').filter(Boolean));
}
function viewCookie(req, scope, days = 30) {
  const all = viewScopes(req);
  all.add(scope);
  const maxAge = days * 86400;
  const exp = String(Date.now() + maxAge * 1000);
  const scopes = Buffer.from([...all].slice(-50).join(','), 'utf8').toString('base64url');
  return `${VIEW_COOKIE}=${exp}.${scopes}.${sign(`view:${exp}.${scopes}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

// Einfacher Schutz gegen Durchprobieren: nach 5 Fehlversuchen 60 s Sperre pro IP
const fails = new Map();
function blocked(ip) {
  const f = fails.get(ip);
  return f && f.until > Date.now();
}
/** Admin-Passwort richtig? (ohne Zählen der Fehlversuche) */
function passwordMatches(pw) {
  if (!key) return false;
  const a = crypto.createHash('sha256').update(String(pw || '')).digest();
  const b = crypto.createHash('sha256').update(cfg.ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
/** Ergebnis eines Anmeldeversuchs zählen (Sperre nach 5 Fehlversuchen) */
function recordAttempt(ip, ok, what = 'Anmeldung') {
  if (ok) {
    fails.delete(ip);
    log(`${what} erfolgreich (${ip})`);
    return;
  }
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n++;
  if (f.n >= 5) {
    f.until = Date.now() + 60000;
    f.n = 0;
  }
  fails.set(ip, f);
  log(`Fehlgeschlagene ${what} (${ip})`);
}
function checkPassword(ip, pw) {
  const ok = passwordMatches(pw);
  if (ok) {
    fails.delete(ip);
    log(`Anmeldung erfolgreich (${ip})`);
  } else {
    const f = fails.get(ip) || { n: 0, until: 0 };
    f.n++;
    if (f.n >= 5) {
      f.until = Date.now() + 60000;
      f.n = 0;
    }
    fails.set(ip, f);
    log(`Fehlgeschlagene Anmeldung (${ip})`);
  }
  return ok;
}

module.exports = {
  init, enabled, isAuthed, loginCookie, logoutCookie, blocked, checkPassword, passwordMatches, recordAttempt,
  parseCookies, viewScopes, viewCookie,
};
