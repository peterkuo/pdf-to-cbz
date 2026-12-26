'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CbzPacker = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }

  const encoder = new TextEncoder();
  const MAX_ZIP32 = 0xffffffff;

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toDosDateTime(dateInput) {
    const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date();
    const year = Math.max(1980, Math.min(2107, d.getFullYear()));
    const dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    return { dosDate, dosTime };
  }

  function sanitizeEntryName(name, fallback = 'page') {
    const cleaned = String(name ?? '')
      .replace(/[\x00-\x1f\x7f]/g, '')
      .replace(/\\/g, '/')
      .split('/')
      .filter(seg => seg && seg !== '.' && seg !== '..')
      .join('_')
      .replace(/[<>:"|?*]/g, '_')
      .trim();
    return cleaned || fallback;
  }

  function sanitizeArchiveName(name, fallback = 'comic-pack') {
    const base = String(name ?? '')
      .replace(/\.(?:pdf|cbz|zip)$/i, '')
      .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .trim();
    return (base || fallback).slice(0, 120);
  }

  function naturalCompare(a, b) {
    const sa = String(a ?? '');
    const sb = String(b ?? '');
    const pa = sa.match(/\d+|\D+/g) || [];
    const pb = sb.match(/\d+|\D+/g) || [];
    const len = Math.min(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const ca = pa[i];
      const cb = pb[i];
      const na = /^\d+$/.test(ca);
      const nb = /^\d+$/.test(cb);
      if (na && nb) {
        const diff = BigInt(ca) - BigInt(cb);
        if (diff !== 0n) return diff < 0n ? -1 : 1;
        if (ca.length !== cb.length) return ca.length - cb.length;
      } else {
        const cmp = ca.toLowerCase().localeCompare(cb.toLowerCase(), undefined, { sensitivity: 'base' });
        if (cmp !== 0) return cmp;
      }
    }
    return pa.length - pb.length;
  }

  function parsePageRange(input, totalPages) {
    const total = Math.floor(Number(totalPages));
    if (!Number.isFinite(total) || total < 1) return { pages: [], error: 'no-pages' };
    const raw = String(input ?? '').trim();
    if (!raw) {
      return { pages: Array.from({ length: total }, (_, i) => i + 1), error: null };
    }
    const parts = raw.split(/[,，、;；]+/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return { pages: [], error: 'invalid-range' };
    const seen = new Set();
    const pages = [];
    for (const part of parts) {
      const normalized = part.replace(/[–—−～~]/g, '-');
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(normalized);
      if (!m) return { pages: [], error: 'invalid-range' };
      const start = Number(m[1]);
      const end = m[2] !== undefined ? Number(m[2]) : start;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
        return { pages: [], error: 'out-of-range' };
      }
      if (start > total || end > total) {
        return { pages: [], error: 'out-of-range' };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      }
    }
    return pages.length ? { pages, error: null } : { pages: [], error: 'invalid-range' };
  }

  function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return Math.round(n) + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10 * 1024 ? 1 : 0) + ' KB';
    return (n / (1024 * 1024)).toFixed(n < 100 * 1024 * 1024 ? 1 : 0) + ' MB';
  }

  function extFromMime(mime, fallbackName = '') {
    const lower = String(mime || '').toLowerCase();
    if (lower.includes('webp')) return 'webp';
    if (lower.includes('png')) return 'png';
    if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
    if (lower.includes('gif')) return 'gif';
    if (lower.includes('bmp')) return 'bmp';
    if (lower.includes('avif')) return 'avif';
    const m = /\.([a-z0-9]{2,5})$/i.exec(fallbackName);
    if (m) {
      const ext = m[1].toLowerCase();
      return ext === 'jpeg' ? 'jpg' : ext;
    }
    return 'png';
  }

  function buildArchiveEntries(items, options = {}) {
    const coverAlign = options.coverAlign !== false;
    const active = items.filter(Boolean);
    if (!active.length) return [];
    let ordered = active.slice();
    const coverIdx = ordered.findIndex(item => item.isCover);
    if (coverIdx > 0) {
      const [cover] = ordered.splice(coverIdx, 1);
      ordered.unshift(cover);
    }
    const useCoverPrefix = coverAlign && ordered.length > 0 && ordered[0].isCover;
    const countForDigits = useCoverPrefix ? Math.max(1, ordered.length - 1) : ordered.length;
    const digits = Math.max(3, String(countForDigits).length);

    let seq = 1;
    return ordered.map((item, idx) => {
      const ext = extFromMime(item.mime, item.name);
      let entryName;
      if (useCoverPrefix && idx === 0) {
        entryName = '0'.repeat(digits) + '_cover.' + ext;
      } else {
        entryName = String(seq++).padStart(digits, '0') + '.' + ext;
      }
      return {
        name: entryName,
        data: item.data,
        date: item.date
      };
    });
  }

  // Standard PKZIP Store (method 0) builder with UTF-8 flag (0x0800) and IEEE CRC-32.
  // Zero compression preserves WebP/JPEG/PNG bytes intact for maximum comic reader compatibility.
  function buildStoreZip(entries, options = {}) {
    if (!Array.isArray(entries) || !entries.length) {
      throw new Error('ZIP archive requires at least one entry.');
    }
    if (entries.length > 0xffff) {
      throw new Error('Too many files for standard ZIP32 format.');
    }
    const defaultDate = options.date instanceof Date ? options.date : new Date();
    const usedNames = new Set();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const rawData = entry?.data;
      const data = rawData instanceof Uint8Array
        ? rawData
        : rawData instanceof ArrayBuffer
          ? new Uint8Array(rawData)
          : new Uint8Array(rawData?.buffer || [], rawData?.byteOffset || 0, rawData?.byteLength || 0);

      let safeName = sanitizeEntryName(entry?.name, 'page-' + String(i + 1).padStart(3, '0'));
      if (usedNames.has(safeName.toLowerCase())) {
        const dot = safeName.lastIndexOf('.');
        const stem = dot > 0 ? safeName.slice(0, dot) : safeName;
        const ext = dot > 0 ? safeName.slice(dot) : '';
        let suffix = 2;
        while (usedNames.has((stem + '_' + suffix + ext).toLowerCase())) suffix++;
        safeName = stem + '_' + suffix + ext;
      }
      usedNames.add(safeName.toLowerCase());

      const nameBytes = encoder.encode(safeName);
      if (nameBytes.length > 0xffff) throw new Error('Entry name exceeds ZIP limit.');
      const crc = crc32(data);
      const size = data.byteLength;
      const { dosDate, dosTime } = toDosDateTime(entry?.date || defaultDate);

      if (offset + 30 + nameBytes.length + size > MAX_ZIP32) {
        throw new Error('Archive exceeds 4 GB ZIP32 limit. Lower scale or split into smaller volumes.');
      }

      // Local File Header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lhv = new DataView(localHeader.buffer);
      lhv.setUint32(0, 0x04034b50, true); // signature
      lhv.setUint16(4, 20, true);         // version needed (2.0)
      lhv.setUint16(6, 0x0800, true);     // flags: UTF-8 filename
      lhv.setUint16(8, 0, true);          // method: 0 (Store)
      lhv.setUint16(10, dosTime, true);
      lhv.setUint16(12, dosDate, true);
      lhv.setUint32(14, crc, true);
      lhv.setUint32(18, size, true);      // compressed size
      lhv.setUint32(22, size, true);      // uncompressed size
      lhv.setUint16(26, nameBytes.length, true);
      lhv.setUint16(28, 0, true);         // extra length
      localHeader.set(nameBytes, 30);

      // Central Directory Header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const chv = new DataView(centralHeader.buffer);
      chv.setUint32(0, 0x02014b50, true); // signature
      chv.setUint16(4, 20, true);         // version made by
      chv.setUint16(6, 20, true);         // version needed
      chv.setUint16(8, 0x0800, true);     // flags: UTF-8 filename
      chv.setUint16(10, 0, true);         // method: 0 (Store)
      chv.setUint16(12, dosTime, true);
      chv.setUint16(14, dosDate, true);
      chv.setUint32(16, crc, true);
      chv.setUint32(20, size, true);
      chv.setUint32(24, size, true);
      chv.setUint16(28, nameBytes.length, true);
      chv.setUint16(30, 0, true);         // extra length
      chv.setUint16(32, 0, true);         // comment length
      chv.setUint16(34, 0, true);         // disk number start
      chv.setUint16(36, 0, true);         // internal attrs
      chv.setUint32(38, 0, true);         // external attrs
      chv.setUint32(42, offset, true);    // relative offset of local header
      centralHeader.set(nameBytes, 46);

      localParts.push(localHeader, data);
      centralParts.push(centralHeader);
      offset += localHeader.byteLength + size;
    }

    let centralSize = 0;
    for (const part of centralParts) centralSize += part.byteLength;
    if (offset + centralSize + 22 > MAX_ZIP32) {
      throw new Error('Archive exceeds 4 GB ZIP32 limit. Lower scale or split into smaller volumes.');
    }

    // End of Central Directory (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalSize = offset + centralSize + 22;
    const output = new Uint8Array(totalSize);
    let cursor = 0;
    for (const part of localParts) { output.set(part, cursor); cursor += part.byteLength; }
    for (const part of centralParts) { output.set(part, cursor); cursor += part.byteLength; }
    output.set(eocd, cursor);
    return output;
  }

  return {
    crc32,
    toDosDateTime,
    sanitizeEntryName,
    sanitizeArchiveName,
    naturalCompare,
    parsePageRange,
    formatBytes,
    extFromMime,
    buildArchiveEntries,
    buildStoreZip
  };
});
