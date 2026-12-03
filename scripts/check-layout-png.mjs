// check-layout : PNG sans dépendance (captures de Chrome/Edge : 8 bits, RGB ou RGBA, non entrelacées), comparaison et image de différence.
import { inflateSync, deflateSync } from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('pas un PNG');
  let o = 8, w = 0, h = 0, ct = 0, depth = 0, il = 0; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o), type = buf.toString('latin1', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    o += 12 + len;
  }
  if (depth !== 8 || il || (ct !== 2 && ct !== 6)) throw new Error(`PNG non pris en charge (profondeur ${depth}, type ${ct}, entrelacé ${il})`);
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0, x = line[i];
      cur[i] = f === 0 ? x : f === 1 ? x + a : f === 2 ? x + b : f === 3 ? x + ((a + b) >> 1) : x + paeth(a, b, c);
    }
    for (let i = 0, j = y * w * 4; i < stride; i += bpp, j += 4) { px[j] = cur[i]; px[j + 1] = cur[i + 1]; px[j + 2] = cur[i + 2]; px[j + 3] = bpp === 4 ? cur[i + 3] : 255; }
    [prev, cur] = [cur, prev];
  }
  return { w, h, px };
}
function paeth(a, b, c) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4), t = Buffer.from(type, 'latin1'), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc32(Buffer.concat([t, data]))); return Buffer.concat([l, t, data, c]); };
export function encodePng({ w, h, px }) {
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([SIG, chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// Comparaison : un pixel diffère si un canal s'écarte de plus de `tol` (0-255). Résultat : part des pixels différents (0-1),
// cadre des différences, et une image : la nouvelle capture assombrie, les pixels différents en rouge vif, le cadre en jaune.
export function diffPng(aBuf, bBuf, tol = 24) {
  const a = decodePng(aBuf), b = decodePng(bBuf);
  const w = Math.max(a.w, b.w), h = Math.max(a.h, b.h), out = Buffer.alloc(w * h * 4);
  let n = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + x) * 4, inA = x < a.w && y < a.h, inB = x < b.w && y < b.h, ia = (y * a.w + x) * 4, ib = (y * b.w + x) * 4;
    let d = !inA || !inB;
    if (!d) for (let k = 0; k < 3; k++) if (Math.abs(a.px[ia + k] - b.px[ib + k]) > tol) { d = true; break; }
    if (d) { n++; out[j] = 255; out[j + 1] = 0; out[j + 2] = 64; out[j + 3] = 255; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    else { const s = inB ? b.px : a.px, i = inB ? ib : ia, g = (s[i] * 0.3 + s[i + 1] * 0.59 + s[i + 2] * 0.11) * 0.35; out[j] = out[j + 1] = out[j + 2] = g; out[j + 3] = 255; }
  }
  if (n) for (let x = Math.max(0, x0 - 3); x <= Math.min(w - 1, x1 + 3); x++) for (const y of [Math.max(0, y0 - 3), Math.min(h - 1, y1 + 3)]) { const j = (y * w + x) * 4; out[j] = 255; out[j + 1] = 220; out[j + 2] = 0; }
  if (n) for (let y = Math.max(0, y0 - 3); y <= Math.min(h - 1, y1 + 3); y++) for (const x of [Math.max(0, x0 - 3), Math.min(w - 1, x1 + 3)]) { const j = (y * w + x) * 4; out[j] = 255; out[j + 1] = 220; out[j + 2] = 0; }
  return { ratio: n / (w * h), count: n, size: a.w === b.w && a.h === b.h ? null : `${a.w}×${a.h} → ${b.w}×${b.h}`, box: n ? [x0, y0, x1, y1] : null, png: n ? encodePng({ w, h, px: out }) : null };
}
