'use strict';
/*
 * Läuft der Prozess als root (Docker-Standard), werden die Rechte auf PUID:PGID abgegeben,
 * bevor irgendeine Datei angelegt wird. So gehören alle Dateien in /data dem Unraid-Benutzer.
 */
function dropPrivileges() {
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) return null;
  const uid = parseInt(process.env.PUID || '', 10);
  const gid = parseInt(process.env.PGID || '', 10);
  if (!Number.isInteger(uid) || !Number.isInteger(gid)) return null;
  if (uid === 0) return 'root (PUID=0 – nicht empfohlen)';
  process.setgroups([gid]);
  process.setgid(gid);
  process.setuid(uid);
  return `${uid}:${gid}`;
}

module.exports = { dropPrivileges };
