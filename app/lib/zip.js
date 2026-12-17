'use strict';
/* Minimaler ZIP-Entpacker (Methoden "stored" und "deflate") – ohne Abhängigkeiten */
const zlib = require('zlib');
const { HttpError } = require('./util');

/**
 * @param {Buffer} buf  ZIP-Datei
 * @param {number} maxTotal  max. entpackte Gesamtgröße in Bytes
 * @returns {{name: string, data: Buffer}[]}
 */
function unzip(buf, maxTotal, maxFiles = 2000) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new HttpError(400, 'Keine gültige ZIP-Datei');
  const count = buf.readUInt16LE(eocd + 10);
  if (count > maxFiles) throw new HttpError(400, `Zu viele Dateien im ZIP (max. ${maxFiles})`);
  let p = buf.readUInt32LE(eocd + 16);
  let total = 0;
  const files = [];
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new HttpError(400, 'ZIP-Datei ist beschädigt');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue; // Ordner
    if (flags & 1) throw new HttpError(400, 'Verschlüsselte ZIP-Dateien werden nicht unterstützt');
    if (compSize === 0xffffffff || size === 0xffffffff) throw new HttpError(400, 'ZIP64 wird nicht unterstützt');
    total += size;
    if (total > maxTotal) throw new HttpError(413, `ZIP entpackt zu groß (max. ${Math.round(maxTotal / 1048576)} MB)`);
    if (buf.readUInt32LE(localOff) !== 0x04034b50) throw new HttpError(400, 'ZIP-Datei ist beschädigt');
    const start = localOff + 30 + buf.readUInt16LE(localOff + 26) + buf.readUInt16LE(localOff + 28);
    const raw = buf.subarray(start, start + compSize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(size, 1) });
    else throw new HttpError(400, `Komprimierungsverfahren ${method} wird nicht unterstützt`);
    files.push({ name, data });
  }
  return files;
}

module.exports = { unzip };
