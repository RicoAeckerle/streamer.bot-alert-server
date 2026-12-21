'use strict';
/* Minimaler ZIP-Entpacker und -Packer (Methoden "stored" und "deflate") – ohne Abhängigkeiten */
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

// ------------------------------------------------------------ Packen
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {{name: string, data: Buffer|string}[]} files  ->  ZIP als Buffer */
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
    const name = Buffer.from(f.name, 'utf8');
    const comp = zlib.deflateRawSync(data);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8-Dateinamen
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, comp);
    centrals.push(central, name);
    offset += local.length + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

module.exports = { unzip, zip };

// ------------------------------------------------------------ Streaming (große Sicherungen, auch > 4 GB)
const fs = require('fs');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');

const crcOf = (buf, prev = 0) => (zlib.crc32 ? zlib.crc32(buf, prev) : (prev ? null : crc32(buf)));
const TEXT_RE = /\.(json|css|html?|js|mjs|txt|md|svg|csv|xml|cs)$/i;
const MAX32 = 0xffffffff;

function dosStamp(d) {
  const t = d instanceof Date && !Number.isNaN(d.getTime()) && d.getFullYear() >= 1980 ? d : new Date();
  return {
    time: (t.getHours() << 11) | (t.getMinutes() << 5) | Math.floor(t.getSeconds() / 2),
    date: ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate(),
  };
}

/** Schreibt ein ZIP direkt in einen Stream (HTTP-Antwort oder Datei) – Dateien werden nicht komplett in den Speicher geladen */
class ZipWriter {
  constructor(out) {
    this.out = out;
    this.offset = 0;
    this.entries = [];
    this.err = null;
    out.on('error', (e) => { this.err = this.err || e; });
    out.on('close', () => { if (!this.done) this.err = this.err || new Error('Verbindung getrennt'); });
  }

  write(buf) {
    if (this.err) return Promise.reject(this.err);
    this.offset += buf.length;
    if (this.out.write(buf)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const cleanup = () => { this.out.off('drain', ok); this.out.off('close', bad); this.out.off('error', bad); };
      const ok = () => { cleanup(); resolve(); };
      const bad = (e) => { cleanup(); reject(this.err || e || new Error('Verbindung getrennt')); };
      this.out.on('drain', ok);
      this.out.on('close', bad);
      this.out.on('error', bad);
    });
  }

  localHeader(name, { flags, method, crc, comp, size, stamp }) {
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(flags, 6);
    h.writeUInt16LE(method, 8);
    h.writeUInt16LE(stamp.time, 10);
    h.writeUInt16LE(stamp.date, 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(comp, 18);
    h.writeUInt32LE(size, 22);
    h.writeUInt16LE(name.length, 26);
    return Buffer.concat([h, name]);
  }

  /** kleine Datei / Text aus dem Speicher */
  async addBuffer(fileName, data, mtime) {
    data = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    const name = Buffer.from(fileName, 'utf8');
    const deflated = zlib.deflateRawSync(data);
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const e = { name, flags: 0x0800, method: useDeflate ? 8 : 0, crc: crc32(data), comp: body.length, size: data.length, stamp: dosStamp(mtime), offset: this.offset };
    await this.write(this.localHeader(name, e));
    await this.write(body);
    this.entries.push(e);
  }

  /** Datei von der Platte; große Dateien werden gestreamt (unkomprimiert, Prüfsumme dahinter) */
  async addFile(fileName, abs) {
    const st = fs.statSync(abs);
    if (st.size >= MAX32) throw new Error(`${fileName}: Datei größer als 4 GB – nicht gesichert`);
    if (st.size <= 4 * 1048576 || (TEXT_RE.test(abs) && st.size <= 32 * 1048576)) {
      return this.addBuffer(fileName, fs.readFileSync(abs), st.mtime);
    }
    const name = Buffer.from(fileName, 'utf8');
    const e = { name, flags: 0x0808, method: 0, crc: 0, comp: 0, size: 0, stamp: dosStamp(st.mtime), offset: this.offset };
    await this.write(this.localHeader(name, e));
    let crc = 0;
    let size = 0;
    for await (const chunk of fs.createReadStream(abs, { highWaterMark: 1048576 })) {
      crc = crcOf(chunk, crc);
      size += chunk.length;
      if (size >= MAX32) throw new Error(`${fileName}: Datei wurde während der Sicherung größer als 4 GB`);
      await this.write(chunk);
    }
    e.crc = crc >>> 0;
    e.comp = size;
    e.size = size;
    const dd = Buffer.alloc(16);
    dd.writeUInt32LE(0x08074b50, 0);
    dd.writeUInt32LE(e.crc, 4);
    dd.writeUInt32LE(size, 8);
    dd.writeUInt32LE(size, 12);
    await this.write(dd);
    this.entries.push(e);
  }

  async finish() {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const big = e.offset >= MAX32;
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(big ? 45 : 20, 4);
      c.writeUInt16LE(big ? 45 : 20, 6);
      c.writeUInt16LE(e.flags, 8);
      c.writeUInt16LE(e.method, 10);
      c.writeUInt16LE(e.stamp.time, 12);
      c.writeUInt16LE(e.stamp.date, 14);
      c.writeUInt32LE(e.crc >>> 0, 16);
      c.writeUInt32LE(e.comp, 20);
      c.writeUInt32LE(e.size, 24);
      c.writeUInt16LE(e.name.length, 28);
      let extra = Buffer.alloc(0);
      if (big) {
        extra = Buffer.alloc(12);
        extra.writeUInt16LE(0x0001, 0);
        extra.writeUInt16LE(8, 2);
        extra.writeBigUInt64LE(BigInt(e.offset), 4);
      }
      c.writeUInt16LE(extra.length, 30);
      c.writeUInt32LE(big ? MAX32 : e.offset, 42);
      await this.write(Buffer.concat([c, e.name, extra]));
    }
    const cdSize = this.offset - cdStart;
    const count = this.entries.length;
    const zip64 = cdStart >= MAX32 || this.offset >= MAX32 || count >= 0xffff;
    if (zip64) {
      const z = Buffer.alloc(56);
      const zOff = this.offset;
      z.writeUInt32LE(0x06064b50, 0);
      z.writeBigUInt64LE(44n, 4);
      z.writeUInt16LE(45, 12);
      z.writeUInt16LE(45, 14);
      z.writeBigUInt64LE(BigInt(count), 24);
      z.writeBigUInt64LE(BigInt(count), 32);
      z.writeBigUInt64LE(BigInt(cdSize), 40);
      z.writeBigUInt64LE(BigInt(cdStart), 48);
      const loc = Buffer.alloc(20);
      loc.writeUInt32LE(0x07064b50, 0);
      loc.writeBigUInt64LE(BigInt(zOff), 8);
      loc.writeUInt32LE(1, 16);
      await this.write(Buffer.concat([z, loc]));
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(zip64 ? 0xffff : count, 8);
    end.writeUInt16LE(zip64 ? 0xffff : count, 10);
    end.writeUInt32LE(zip64 ? MAX32 : cdSize, 12);
    end.writeUInt32LE(zip64 ? MAX32 : cdStart, 16);
    await this.write(end);
    this.done = true;
  }
}

/** ZIP-Datei auf der Platte öffnen, ohne sie ganz zu lesen. Gibt { entries, read(e), extract(e, dest), close() } */
function openZip(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const readAt = (pos, len) => {
      const b = Buffer.alloc(len);
      let got = 0;
      while (got < len) {
        const n = fs.readSync(fd, b, got, len - got, pos + got);
        if (!n) break;
        got += n;
      }
      return b.subarray(0, got);
    };
    const tailLen = Math.min(size, 65557 + 20);
    const tailPos = size - tailLen;
    const tail = readAt(tailPos, tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new HttpError(400, 'Keine gültige ZIP-Datei');
    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOff = tail.readUInt32LE(eocd + 16);
    if ((count === 0xffff || cdSize === MAX32 || cdOff === MAX32) && eocd >= 20 && tail.readUInt32LE(eocd - 20) === 0x07064b50) {
      const zOff = Number(tail.readBigUInt64LE(eocd - 20 + 8));
      const z = readAt(zOff, 56);
      if (z.readUInt32LE(0) !== 0x06064b50) throw new HttpError(400, 'ZIP-Datei ist beschädigt (ZIP64)');
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }
    if (cdOff + cdSize > size || cdSize > 256 * 1048576) throw new HttpError(400, 'ZIP-Datei ist beschädigt');
    const cd = readAt(cdOff, cdSize);
    const entries = [];
    let p = 0;
    for (let n = 0; n < count; n++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) throw new HttpError(400, 'ZIP-Datei ist beschädigt');
      const flags = cd.readUInt16LE(p + 8);
      const method = cd.readUInt16LE(p + 10);
      const crc = cd.readUInt32LE(p + 16);
      let comp = cd.readUInt32LE(p + 20);
      let usize = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      let localOff = cd.readUInt32LE(p + 42);
      const name = cd.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
      // ZIP64-Zusatzfeld
      let q = p + 46 + nameLen;
      const qEnd = q + extraLen;
      while (q + 4 <= qEnd) {
        const id = cd.readUInt16LE(q);
        const len = cd.readUInt16LE(q + 2);
        if (id === 0x0001) {
          let r = q + 4;
          if (usize === MAX32) { usize = Number(cd.readBigUInt64LE(r)); r += 8; }
          if (comp === MAX32) { comp = Number(cd.readBigUInt64LE(r)); r += 8; }
          if (localOff === MAX32) { localOff = Number(cd.readBigUInt64LE(r)); }
        }
        q += 4 + len;
      }
      p += 46 + nameLen + extraLen + commentLen;
      entries.push({ name, flags, method, crc, comp, size: usize, localOff, dir: name.endsWith('/') });
    }
    const dataStart = (e) => {
      const h = readAt(e.localOff, 30);
      if (h.length < 30 || h.readUInt32LE(0) !== 0x04034b50) throw new HttpError(400, `ZIP-Datei ist beschädigt (${e.name})`);
      return e.localOff + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
    };
    const check = (e) => {
      if (e.flags & 1) throw new HttpError(400, 'Verschlüsselte ZIP-Dateien werden nicht unterstützt');
      if (e.method !== 0 && e.method !== 8) throw new HttpError(400, `Komprimierungsverfahren ${e.method} wird nicht unterstützt`);
    };
    return {
      entries,
      /** kleinen Eintrag in den Speicher lesen */
      read(e, max = 64 * 1048576) {
        check(e);
        if (e.size > max) throw new HttpError(413, `${e.name} ist zu groß`);
        const raw = readAt(dataStart(e), e.comp);
        const data = e.method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: Math.max(e.size, 1) }) : raw;
        if (data.length !== e.size || crc32(data) !== e.crc) throw new HttpError(400, `ZIP-Datei ist beschädigt (Prüfsumme ${e.name})`);
        return data;
      },
      /** Eintrag gestreamt in eine Datei schreiben (erst .tmp, dann umbenennen) */
      async extract(e, dest) {
        check(e);
        const start = dataStart(e);
        const tmp = `${dest}.restore-tmp`;
        let crc = 0;
        let n = 0;
        const verify = new Transform({
          transform(chunk, _enc, cb) {
            n += chunk.length;
            if (n > e.size) return cb(new HttpError(400, `ZIP-Datei ist beschädigt (${e.name})`));
            crc = crcOf(chunk, crc);
            cb(null, chunk);
          },
        });
        const src = e.comp ? fs.createReadStream(null, { fd, start, end: start + e.comp - 1, autoClose: false }) : require('stream').Readable.from([]);
        const steps = [src];
        if (e.method === 8) steps.push(zlib.createInflateRaw());
        steps.push(verify, fs.createWriteStream(tmp));
        try {
          await pipeline(steps);
          if (n !== e.size || (crc >>> 0) !== e.crc) throw new HttpError(400, `ZIP-Datei ist beschädigt (Prüfsumme ${e.name})`);
          fs.renameSync(tmp, dest);
        } catch (err) {
          try { fs.unlinkSync(tmp); } catch { /* egal */ }
          throw err;
        }
      },
      close() { try { fs.closeSync(fd); } catch { /* egal */ } },
    };
  } catch (e) {
    fs.closeSync(fd);
    throw e;
  }
}

module.exports.ZipWriter = ZipWriter;
module.exports.openZip = openZip;
