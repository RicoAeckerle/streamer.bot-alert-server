'use strict';
/*
 * Zugriffsfilter nach Quell-IP (ALLOWED_NETWORKS).
 * Standard: nur private Netze. Ein Sicherheitsnetz – ersetzt keine Firewall!
 */
const net = require('net');
const cfg = require('./config');
const { log } = require('./util');

let list = null; // null = alles erlaubt
let summary = '';

function init() {
  const raw = String(cfg.ALLOWED_NETWORKS || '').trim();
  if (!raw || ['all', '*', 'any'].includes(raw.toLowerCase())) {
    list = null;
    summary = 'ALLE Netze erlaubt (ALLOWED_NETWORKS=all) – nicht empfohlen';
    log(`Zugriff: ${summary}`);
    return;
  }
  list = new net.BlockList();
  const ok = [];
  for (const entry of raw.split(/[\s,;]+/).filter(Boolean)) {
    try {
      const [addr, bits] = entry.split('/');
      const type = net.isIPv6(addr) ? 'ipv6' : net.isIPv4(addr) ? 'ipv4' : null;
      if (!type) throw new Error('keine IP-Adresse');
      if (bits === undefined) list.addAddress(addr, type);
      else list.addSubnet(addr, parseInt(bits, 10), type);
      ok.push(entry);
    } catch (e) {
      log(`ALLOWED_NETWORKS: Eintrag „${entry}“ ignoriert (${e.message})`);
    }
  }
  summary = ok.join(', ');
  log(`Zugriff erlaubt aus: ${summary}`);
}

function normalizeIp(ip) {
  const s = String(ip || '');
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(s);
  return m ? m[1] : s;
}

function allowed(ip) {
  if (!list) return true;
  const a = normalizeIp(ip);
  if (net.isIPv4(a)) return list.check(a, 'ipv4');
  if (net.isIPv6(a)) return list.check(a, 'ipv6');
  return false;
}

module.exports = { init, allowed, normalizeIp };
