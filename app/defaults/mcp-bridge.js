#!/usr/bin/env node
/*
 * Brücke: Claude Desktop (stdio) <-> Streamer.bot Alert-Server (MCP über HTTP im Heimnetz).
 * Ohne Abhängigkeiten. Wird von der Desktop-Erweiterung (.mcpb) gestartet oder von Hand:
 *
 *   ALERT_SERVER_URL=http://192.168.178.10:8787/mcp  ALERT_SERVER_TOKEN=sbas_…  node mcp-bridge.js
 *
 * Liest JSON-RPC-Nachrichten zeilenweise von stdin, schickt sie per POST an den Server und
 * schreibt die Antworten zeilenweise nach stdout. Meldungen gehen nach stderr (Claude-Desktop-Log).
 */
'use strict';
const http = require('http');
const https = require('https');
const readline = require('readline');

let target = String(process.env.ALERT_SERVER_URL || '').trim();
const token = String(process.env.ALERT_SERVER_TOKEN || '').trim();
const info = (m) => process.stderr.write(`[alert-server-bridge] ${m}\n`);

if (!target) {
  info('ALERT_SERVER_URL fehlt (z.B. http://192.168.178.10:8787/mcp)');
  process.exit(1);
}
if (!/^https?:\/\//i.test(target)) target = `http://${target}`;
let url;
try {
  url = new URL(target);
} catch (e) {
  info(`Ungültige Adresse: ${target}`);
  process.exit(1);
}
if (url.pathname === '/' || url.pathname === '') url.pathname = '/mcp';
const lib = url.protocol === 'https:' ? https : http;
info(`verbinde mit ${url.origin}${url.pathname}`);

let sessionId = null;
const out = (obj) => process.stdout.write(`${JSON.stringify(obj)}\n`);

function post(body) {
  return new Promise((resolve) => {
    const data = Buffer.from(body, 'utf8');
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'Content-Length': data.length,
      'User-Agent': 'alert-server-bridge',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (sessionId) headers['Mcp-Session-Id'] = sessionId;
    const req = lib.request(url, { method: 'POST', headers, timeout: 120000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.headers['mcp-session-id']) sessionId = res.headers['mcp-session-id'];
        resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') });
      });
    });
    req.on('timeout', () => req.destroy(new Error('Zeitüberschreitung')));
    req.on('error', (e) => resolve({ status: 0, text: '', error: e.message }));
    req.end(data);
  });
}

function fail(msg, text) {
  const ids = [].concat(msg).filter((m) => m && m.id !== undefined && m.id !== null).map((m) => m.id);
  for (const id of ids) out({ jsonrpc: '2.0', id, error: { code: -32000, message: text } });
}

let chain = Promise.resolve();
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    info('Ungültiges JSON von stdin ignoriert');
    return;
  }
  chain = chain.then(async () => {
    const r = await post(trimmed);
    if (r.error) {
      info(`Server nicht erreichbar: ${r.error}`);
      return fail(msg, `Alert-Server nicht erreichbar (${r.error}) – Adresse prüfen: ${url.origin}`);
    }
    if (r.status === 202 || (!r.text && r.status < 300)) return;
    let parsed = null;
    try { parsed = JSON.parse(r.text); } catch { /* kein JSON */ }
    if (r.status >= 400 || !parsed) {
      const text = (parsed && (parsed.error && (parsed.error.message || parsed.error))) || r.text || `HTTP ${r.status}`;
      info(`HTTP ${r.status}: ${text}`);
      return fail(msg, `Alert-Server: ${typeof text === 'string' ? text : JSON.stringify(text)}`);
    }
    [].concat(parsed).forEach(out);
  });
});
rl.on('close', () => chain.then(() => process.exit(0)));
