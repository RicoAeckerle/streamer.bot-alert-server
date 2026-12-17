'use strict';
const path = require('path');

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);
const envInt = (k, d) => {
  const n = parseInt(env(k, ''), 10);
  return Number.isFinite(n) ? n : d;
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
  DATA_DIR,
  MEDIA_DIR: path.resolve(env('MEDIA_DIR', path.join(DATA_DIR, 'media'))),
  CONFIG_DIR: path.resolve(env('CONFIG_DIR', path.join(DATA_DIR, 'config'))),
  ALLOWED_NETWORKS: env('ALLOWED_NETWORKS', PRIVATE_NETWORKS),
  WIDGETS_DIR: path.resolve(env('WIDGETS_DIR', path.join(DATA_DIR, 'widgets'))),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  DEFAULTS_DIR: path.join(ROOT, 'defaults'),
  EXAMPLES_DIR: path.join(ROOT, '..', 'examples', 'widgets'),

  ADMIN_PASSWORD: env('ADMIN_PASSWORD', ''),
  SESSION_DAYS: envInt('SESSION_DAYS', 30),

  DEFAULT_DURATION: envInt('DEFAULT_DURATION', 6000), // ms, für Alerts ohne Video
  DEFAULT_VOLUME: envInt('DEFAULT_VOLUME', 100), // 0-100
  MAX_ALERT_MS: envInt('MAX_ALERT_MS', 60000), // Sicherheitsnetz pro Alert
  GAP_MS: envInt('GAP_MS', 500), // Pause zwischen zwei Alerts
  QUEUE_MAX_AGE: envInt('QUEUE_MAX_AGE', 300000), // wartende Alerts verfallen danach
  QUEUE_MAX: envInt('QUEUE_MAX', 100),
  HISTORY_MAX: envInt('HISTORY_MAX', 50),
  MAX_UPLOAD_MB: envInt('MAX_UPLOAD_MB', 500),
  MAX_WIDGET_MB: envInt('MAX_WIDGET_MB', 100), // max. entpackte Größe eines Widget-ZIPs
  SESSION_MAX_EVENTS: envInt('SESSION_MAX_EVENTS', 5000), // Stream-Protokoll
};
