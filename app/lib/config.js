'use strict';
const path = require('path');

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);
const envInt = (k, d) => {
  const n = parseInt(env(k, ''), 10);
  return Number.isFinite(n) ? n : d;
};
// Zeitangaben werden in Sekunden eingestellt (Kommazahlen erlaubt), intern in Millisekunden genutzt
const envSec = (k, d) => {
  const n = parseFloat(String(env(k, '')).replace(',', '.'));
  return Math.round((Number.isFinite(n) && n >= 0 ? n : d) * 1000);
};

const ROOT = path.join(__dirname, '..');

let VERSION = '0.0.0';
try {
  VERSION = require(path.join(ROOT, '..', 'package.json')).version;
} catch { /* egal */ }

// Alle Benutzerdaten liegen unter DATA_DIR (im Container: /data) – dieser Ordner muss persistent sein
const DATA_DIR = path.resolve(env('DATA_DIR', path.join(ROOT, '..', 'data')));

// Standard: nur private Netze (Heimnetz, localhost, VPN wie Tailscale/WireGuard)
const PRIVATE_NETWORKS = '127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.0.0/16,100.64.0.0/10,::1/128,fc00::/7,fe80::/10';

module.exports = {
  VERSION,
  PORT: envInt('PORT', 8787),
  LOCAL_ONLY: env('LOCAL_ONLY', '') === '1', // nur von diesem PC aus erreichbar (Windows-Setup ohne „Zugriff von anderen Geräten“)
  DATA_DIR,
  MEDIA_DIR: path.resolve(env('MEDIA_DIR', path.join(DATA_DIR, 'media'))),
  CONFIG_DIR: path.resolve(env('CONFIG_DIR', path.join(DATA_DIR, 'config'))),
  ALLOWED_NETWORKS: env('ALLOWED_NETWORKS', PRIVATE_NETWORKS),
  WIDGETS_DIR: path.resolve(env('WIDGETS_DIR', path.join(DATA_DIR, 'widgets'))),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  DEFAULTS_DIR: path.join(ROOT, 'defaults'),
  EXAMPLES_DIR: path.join(ROOT, '..', 'examples', 'widgets'),
  DOCS_DIR: path.join(ROOT, '..', 'docs'),

  ADMIN_PASSWORD: env('ADMIN_PASSWORD', ''),
  // Windows-Installation (ohne Docker): vom Starter gesetzt
  MODE: env('ALERT_SERVER_MODE', ''), // 'windows' oder leer (Docker/sonstige)
  HOME_DIR: env('ALERT_SERVER_HOME', ''), // z.B. C:\AlertServer
  CHANNEL: env('ALERT_SERVER_CHANNEL', ''), // latest | beta | dev
  SESSION_DAYS: envInt('SESSION_DAYS', 30),

  // Einstellung in Sekunden (z.B. DEFAULT_DURATION_S=6), Werte hier in ms
  DEFAULT_DURATION: envSec('DEFAULT_DURATION_S', 6), // Anzeigedauer für Text-, Bild- und HTML-Alerts ohne Ende-Signal
  DEFAULT_VOLUME: envInt('DEFAULT_VOLUME', 100), // 0-100
  MAX_ALERT_MS: envSec('MAX_ALERT_S', 60), // Sicherheitsnetz pro Alert
  GAP_MS: envSec('GAP_S', 0.5), // Pause zwischen zwei Alerts
  QUEUE_MAX_AGE: envSec('QUEUE_MAX_AGE_S', 300), // wartende Alerts verfallen danach
  QUEUE_MAX: envInt('QUEUE_MAX', 100),
  HISTORY_MAX: envInt('HISTORY_MAX', 50),
  MAX_UPLOAD_MB: envInt('MAX_UPLOAD_MB', 500),
  MAX_WIDGET_MB: envInt('MAX_WIDGET_MB', 100), // max. entpackte Größe eines Widget-ZIPs
  SESSION_MAX_EVENTS: envInt('SESSION_MAX_EVENTS', 5000), // Stream-Protokoll
  MCP_MAX_UPLOAD_MB: envInt('MCP_MAX_UPLOAD_MB', 20), // Datei-Upload über die KI-Schnittstelle (Base64)
  BACKUPS_MAX: envInt('BACKUPS_MAX', 20), // Sicherungen vor KI-Änderungen
  BACKUP_FILE_MAX_MB: envInt('BACKUP_FILE_MAX_MB', 50), // größere Dateien werden nicht mitgesichert
  BACKUP_UPLOAD_MAX_MB: envInt('BACKUP_UPLOAD_MAX_MB', 20480), // max. Größe einer hochgeladenen Sicherung (ZIP)
};
