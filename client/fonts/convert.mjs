// Polices du site (woff2) → .ttf fixes que GDI+ sait lire : décompresse, fige la graisse, met les chiffres alignés comme sur le site
// (lining-nums tabular-nums). Rien n'est téléchargé ; à relancer seulement si site/fonts change.
//   node client/fonts/convert.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const dir = new URL('.', import.meta.url), site = new URL('../../site/fonts/', dir);
const K = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill';

class R {   // lecture gros-boutiste
  constructor(b, p = 0) { this.b = b; this.p = p; }
  u8() { return this.b[this.p++]; } i8() { return this.b.readInt8(this.p++); }
  u16() { this.p += 2; return this.b.readUInt16BE(this.p - 2); } i16() { this.p += 2; return this.b.readInt16BE(this.p - 2); }
  u32() { this.p += 4; return this.b.readUInt32BE(this.p - 4); }
  v() { const c = this.u8(); return c === 253 ? this.u16() : c === 255 ? this.u8() + 253 : c === 254 ? this.u8() + 506 : c; }   // 255UInt16
  b128() { let v = 0; for (let i = 0; i < 5; i++) { const c = this.u8(); v = v * 128 + (c & 127); if (!(c & 128)) return v; } throw Error('base128'); }
}

function tables(file) {
  const r = new R(readFileSync(new URL(file, site)), 12), n = r.u16(), list = []; r.p = 20; const size = r.u32(); r.p = 48;
  for (let i = 0; i < n; i++) {
    const f = r.u8(), tag = (f & 63) === 63 ? r.b.toString('latin1', r.p, r.p += 4) : K.substr((f & 63) * 5, 4), orig = r.b128(), gl = tag === 'glyf' || tag === 'loca';
    const packed = gl ? f >> 6 === 0 : f >> 6 !== 0; if (packed && !gl) throw Error(tag + ' transformée');
    list.push([tag, packed ? r.b128() : orig]);
  }
  const d = brotliDecompressSync(r.b.subarray(r.p, r.p + size)), t = {}; let p = 0;
  for (const [tag, len] of list) { t[tag] = d.subarray(p, p + len); p += len; }
  return t;
}

// glyf transformée (WOFF2, 5.1) → contours, ou composants
function glyphs(b) {
  const h = new R(b); h.p = 4; const n = h.u16(); h.p += 2; const sizes = Array.from({ length: 7 }, () => h.u32()); let at = h.p;
  const s = sizes.map(x => { const r = new R(b, at); at += x; return r; }), [nc, np, fl, gl, co, bb, ins] = s, box = bb.p; bb.p += 4 * ((n + 31) >> 5);
  const out = [];
  for (let g = 0; g < n; g++) {
    const c = nc.i16(), boxed = b[box + (g >> 3)] & (128 >> (g & 7)); if (boxed) bb.p += 8;
    if (c === 0) { out.push({ pts: [], ends: [] }); continue; }
    if (c < 0) {
      const parts = []; let f, hasIns = false;
      do {
        f = co.u16(); const q = { g: co.u16(), m: [1, 0, 0, 1] }; hasIns ||= !!(f & 0x100); if (!(f & 2)) throw Error('composant par points');
        [q.x, q.y] = f & 1 ? [co.i16(), co.i16()] : [co.i8(), co.i8()]; const z = () => co.i16() / 16384;
        if (f & 8) q.m[0] = q.m[3] = z(); else if (f & 0x40) { q.m[0] = z(); q.m[3] = z(); } else if (f & 0x80) q.m = [z(), z(), z(), z()];
        parts.push(q);
      } while (f & 0x20);
      if (hasIns) ins.p += gl.v(); out.push({ parts }); continue;
    }
    const ends = []; let tot = 0; for (let i = 0; i < c; i++) ends.push((tot += np.v()) - 1);
    const pts = []; let x = 0, y = 0;
    for (let i = 0; i < tot; i++) {
      const v = fl.u8(), k = v & 127, sg = (q, a) => (q & 1 ? a : -a); let dx, dy;
      if (k < 10) { dx = 0; dy = sg(k, ((k & 14) << 7) + gl.u8()); }
      else if (k < 20) { dx = sg(k, (((k - 10) & 14) << 7) + gl.u8()); dy = 0; }
      else if (k < 84) { const a = k - 20, e = gl.u8(); dx = sg(k, 1 + (a & 48) + (e >> 4)); dy = sg(k >> 1, 1 + ((a & 12) << 2) + (e & 15)); }
      else if (k < 120) { const a = k - 84; dx = sg(k, 1 + (Math.floor(a / 12) << 8) + gl.u8()); dy = sg(k >> 1, 1 + (((a % 12) >> 2) << 8) + gl.u8()); }
      else if (k < 124) { const a = gl.u8(), e = gl.u8(), f = gl.u8(); dx = sg(k, (a << 4) + (e >> 4)); dy = sg(k >> 1, ((e & 15) << 8) + f); }
      else { dx = sg(k, gl.u16()); dy = sg(k >> 1, gl.u16()); }
      pts.push({ x: x += dx, y: y += dy, on: !(v & 128) });
    }
    ins.p += gl.v(); out.push({ pts, ends });
  }
  return out;
}

// graisse demandée → position sur l'axe (fvar puis avar)
function axis(t, w) {
  const f = new R(t.fvar, 4), off = f.u16(); f.p = 8; if (f.u16() !== 1) throw Error('un seul axe attendu'); f.p = off + 4;
  const [lo, def, hi] = [f.u32(), f.u32(), f.u32()].map(v => v / 65536); let v = w < def ? -(def - w) / (def - lo || 1) : (w - def) / (hi - def || 1);
  if (t.avar) { const a = new R(t.avar, 8), n = a.u16(), m = Array.from({ length: n }, () => [a.i16() / 16384, a.i16() / 16384]); for (let i = 1; i < n; i++) if (v <= m[i][0]) { const [p, q] = [m[i - 1], m[i]]; v = p[1] + (q[1] - p[1]) * (v - p[0]) / (q[0] - p[0] || 1); break; } }
  return v;
}

function vary(t, list, adv, v) {
  const b = t.gvar, h = new R(b, 4); h.u16(); const ns = h.u16(), so = h.u32(), n = h.u16(), long = h.u16() & 1, data = h.u32();
  const offs = Array.from({ length: n + 1 }, () => long ? h.u32() : h.u16() * 2), shared = Array.from({ length: ns }, (_, i) => b.readInt16BE(so + 2 * i) / 16384);
  for (let g = 0; g < n; g++) {
    if (offs[g] === offs[g + 1]) continue;
    const o = list[g], base = o.parts ?? o.pts, count = base.length + 4, dx = new Float64Array(count), dy = new Float64Array(count);
    const start = data + offs[g], r = new R(b, start), tc = r.u16(), d = new R(b, start + r.u16());
    const points = () => { let k = d.u8(); if (!k) return null; if (k & 128) k = ((k & 127) << 8) | d.u8(); const a = []; let p = 0; while (a.length < k) { const c = d.u8(); for (let i = 0; i <= (c & 127); i++) a.push(p += c & 128 ? d.u16() : d.u8()); } return a; };
    const deltas = k => { const a = []; while (a.length < k) { const c = d.u8(); for (let i = 0; i <= (c & 63); i++) a.push(c & 128 ? 0 : c & 64 ? d.i16() : d.i8()); } return a; };
    const common = tc & 0x8000 ? points() : null;
    for (let i = 0; i < (tc & 0xfff); i++) {
      const size = r.u16(), ti = r.u16(), peak = ti & 0x8000 ? r.i16() / 16384 : shared[ti & 0xfff]; let lo = Math.min(peak, 0), hi = Math.max(peak, 0); if (ti & 0x4000) { lo = r.i16() / 16384; hi = r.i16() / 16384; }
      const next = d.p + size, k = peak === 0 ? 1 : v === peak ? 1 : v <= lo || v >= hi ? 0 : v < peak ? (v - lo) / (peak - lo) : (hi - v) / (hi - peak);
      if (k) {
        const own = ti & 0x2000 ? points() : common, idx = own ?? Array.from({ length: count }, (_, j) => j), X = deltas(idx.length), Y = deltas(idx.length);
        const ax = new Float64Array(count), ay = new Float64Array(count), set = new Uint8Array(count); idx.forEach((p, j) => { if (p < count) { ax[p] = X[j]; ay[p] = Y[j]; set[p] = 1; } });
        if (own && o.pts) { let a = 0; for (const e of o.ends) { iup(o.pts, ax, set, a, e, 'x'); iup(o.pts, ay, set, a, e, 'y'); a = e + 1; } }
        for (let j = 0; j < count; j++) { dx[j] += k * ax[j]; dy[j] += k * ay[j]; }
      }
      d.p = next;
    }
    base.forEach((p, j) => { p.x += dx[j]; p.y += dy[j]; }); adv[g] = Math.round(adv[g] + dx[base.length + 1] - dx[base.length]);
  }
}
// points sans valeur : entre les deux voisins qui en ont une
function iup(pts, d, set, a, e, c) {
  const on = []; for (let i = a; i <= e; i++) if (set[i]) on.push(i); if (!on.length) return; const n = e - a + 1;
  on.forEach((p, k) => {
    const q = on[(k + 1) % on.length]; for (let i = a + (p - a + 1) % n; i !== q; i = a + (i - a + 1) % n) {
      if (p === q) { d[i] = d[p]; continue; }
      const [l, h] = pts[p][c] <= pts[q][c] ? [p, q] : [q, p], x = pts[i][c], x1 = pts[l][c], x2 = pts[h][c];
      d[i] = x <= x1 ? d[l] : x >= x2 ? d[h] : d[l] + (d[h] - d[l]) * (x - x1) / (x2 - x1); if (x1 === x2) d[i] = d[l] === d[h] ? d[l] : x <= x1 ? d[l] : d[h];
    }
  });
}

function flat(list, g) {
  const o = list[g]; if (!o.parts) return o; const pts = [], ends = [];
  for (const q of o.parts) { const s = flat(list, q.g), n = pts.length, [a, b, c, d] = q.m; for (const p of s.pts) pts.push({ x: p.x * a + p.y * c + q.x, y: p.x * b + p.y * d + q.y, on: p.on }); for (const e of s.ends) ends.push(e + n); }
  return { pts, ends };
}

// substitution simple d'une fonction OpenType (lnum, tnum) : glyphe → glyphe
function single(gsub, want) {
  const r = p => gsub.readUInt16BE(p), m = new Map(), F = r(6), L = r(8);
  const cover = p => { const a = []; if (r(p) === 1) for (let i = 0; i < r(p + 2); i++) a.push(r(p + 4 + 2 * i)); else for (let i = 0; i < r(p + 2); i++) for (let g = r(p + 4 + 6 * i); g <= r(p + 6 + 6 * i); g++) a.push(g); return a; };
  for (let i = 0; i < r(F); i++) {
    if (gsub.toString('latin1', F + 2 + 6 * i, F + 6 + 6 * i) !== want) continue; const f = F + r(F + 6 + 6 * i);
    for (let j = 0; j < r(f + 2); j++) {
      const l = L + r(L + 2 + 2 * r(f + 4 + 2 * j));
      for (let k = 0; k < r(l + 4); k++) { let s = l + r(l + 6 + 2 * k), type = r(l); if (type === 7) { type = r(s + 2); s += gsub.readUInt32BE(s + 4); } if (type !== 1) continue; cover(s + r(s + 2)).forEach((g, x) => m.set(g, r(s) === 1 ? (g + gsub.readInt16BE(s + 4)) & 0xffff : r(s + 6 + 2 * x))); }
    }
  }
  return m;
}
function cmap(b) {
  const m = new Map(), n = b.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const s = b.readUInt32BE(8 + 8 * i); if (b.readUInt16BE(s) !== 4) continue; const c = b.readUInt16BE(s + 6) / 2, E = s + 14, S = E + 2 * c + 2, D = S + 2 * c, O = D + 2 * c;
    for (let k = 0; k < c; k++) for (let u = b.readUInt16BE(S + 2 * k); u <= b.readUInt16BE(E + 2 * k) && u < 0xffff; u++) { const o = b.readUInt16BE(O + 2 * k), d = b.readUInt16BE(D + 2 * k); let g = o ? b.readUInt16BE(O + 2 * k + o + 2 * (u - b.readUInt16BE(S + 2 * k))) : u; if (g || !o) m.set(u, (g + d) & 0xffff); }
  }
  return m;
}

const W = { u16: v => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; } };
function build(from, to, family, weight) {
  const t = tables(from), list = glyphs(t.glyf), n = list.length, nh = t.hhea.readUInt16BE(34), adv = list.map((_, g) => t.hmtx.readUInt16BE(4 * Math.min(g, nh - 1)));
  if (weight) vary(t, list, adv, axis(t, weight));
  const shape = list.map((_, g) => flat(list, g)), map = cmap(t.cmap), ln = single(t.GSUB, 'lnum'), tn = single(t.GSUB, 'tnum'); let digits = 0;
  const pick = Array.from({ length: 10 }, (_, i) => { const g = map.get(48 + i); let x = ln.get(g) ?? g; x = tn.get(x) ?? x; if (x !== g) digits++; return [g, shape[x], adv[x]]; }); for (const [g, s, a] of pick) { shape[g] = s; adv[g] = a; }
  const gl = [], loca = [0], hm = []; let off = 0, B = [32767, 32767, -32768, -32768], maxP = 0, maxC = 0;
  for (let g = 0; g < n; g++) {
    const { pts, ends } = shape[g]; let bufs = [], x0 = 0;
    if (pts.length) {
      const X = pts.map(p => Math.round(p.x)), Y = pts.map(p => Math.round(p.y)), bx = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; x0 = bx[0];
      B = [Math.min(B[0], bx[0]), Math.min(B[1], bx[1]), Math.max(B[2], bx[2]), Math.max(B[3], bx[3])]; maxP = Math.max(maxP, pts.length); maxC = Math.max(maxC, ends.length);
      const F = [], xs = [], ys = []; let px = 0, py = 0;
      const one = (d, out, short, same) => { if (d === 0) return same; if (Math.abs(d) < 256) { out.push(Buffer.from([Math.abs(d)])); return short | (d > 0 ? same : 0); } out.push(W.u16(d)); return 0; };
      pts.forEach((p, i) => { F.push((p.on ? 1 : 0) | (i ? 0 : 0x40) | one(X[i] - px, xs, 2, 16) | one(Y[i] - py, ys, 4, 32)); px = X[i]; py = Y[i]; });   // 0x40 : contours qui se chevauchent
      bufs = [W.u16(ends.length), ...bx.map(W.u16), ...ends.map(W.u16), W.u16(0), Buffer.from(F), ...xs, ...ys];
    }
    let b = Buffer.concat(bufs); if (b.length % 4) b = Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]); gl.push(b); loca.push(off += b.length); hm.push(W.u16(adv[g]), W.u16(x0));
  }
  const head = Buffer.from(t.head); head.writeUInt32BE(0, 8); B.forEach((v, i) => head.writeInt16BE(v, 36 + 2 * i)); head.writeUInt16BE(0, 44); head.writeInt16BE(1, 50);
  const hhea = Buffer.from(t.hhea); hhea.writeUInt16BE(Math.max(...adv), 10); hhea.writeUInt16BE(n, 34);
  const maxp = Buffer.alloc(32); t.maxp.copy(maxp, 0, 0, 32); maxp.writeUInt16BE(maxP, 6); maxp.writeUInt16BE(maxC, 8); maxp.fill(0, 10, 14); maxp.fill(0, 28, 32); maxp.writeUInt16BE(0, 26);
  const os2 = Buffer.from(t['OS/2']); os2.writeUInt16BE(400, 4); os2.writeUInt16BE((os2.readUInt16BE(62) & ~0x21) | 0x40, 62);   // graisse du fichier : la seule, vue comme « normale » par GDI+
  // noms : droits et licence d'origine, famille propre à ce fichier
  const nt = t.name, so = nt.readUInt16BE(4), keep = new Map(); for (let i = 0; i < nt.readUInt16BE(2); i++) { const r = 6 + 12 * i, id = nt.readUInt16BE(r + 6); if (nt.readUInt16BE(r) === 3 && [0, 5, 7, 8, 9, 11, 13, 14].includes(id)) keep.set(id, nt.subarray(so + nt.readUInt16BE(r + 10), so + nt.readUInt16BE(r + 10) + nt.readUInt16BE(r + 8))); }
  const be = s => Buffer.from(s, 'utf16le').swap16(); for (const [id, s] of [[1, family], [2, 'Regular'], [3, family + ' dropamine'], [4, family], [6, family.replace(/ /g, '')]]) keep.set(id, be(s));
  const ids = [...keep.keys()].sort((a, b) => a - b), recs = [], strs = []; let sp = 0; for (const id of ids) { const s = keep.get(id); recs.push(...[3, 1, 0x409, id, s.length, sp].map(W.u16)); strs.push(s); sp += s.length; }
  const name = Buffer.concat([W.u16(0), W.u16(ids.length), W.u16(6 + 12 * ids.length), ...recs, ...strs]);
  const post = Buffer.alloc(32); t.post.copy(post, 0, 0, 32); post.writeUInt32BE(0x30000, 0);
  const lb = Buffer.alloc(4 * loca.length); loca.forEach((v, i) => lb.writeUInt32BE(v, 4 * i));
  const T = { 'OS/2': os2, cmap: t.cmap, gasp: Buffer.from([0, 1, 0, 1, 255, 255, 0, 10]), glyf: Buffer.concat(gl), head, hhea, hmtx: Buffer.concat(hm), loca: lb, maxp, name, post }, tags = Object.keys(T).sort();
  const sum = b => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24 | (b[i + 1] ?? 0) << 16 | (b[i + 2] ?? 0) << 8 | (b[i + 3] ?? 0)) >>> 0)) >>> 0; return s; };
  const nt2 = tags.length, lg = Math.floor(Math.log2(nt2)), hd = Buffer.alloc(12 + 16 * nt2); hd.writeUInt32BE(0x10000, 0); [nt2, 16 << lg, lg, nt2 * 16 - (16 << lg)].forEach((v, i) => hd.writeUInt16BE(v, 4 + 2 * i));
  let at = hd.length; const body = []; tags.forEach((k, i) => { const b = T[k], o = 12 + 16 * i; hd.write(k, o, 'latin1'); hd.writeUInt32BE(sum(b), o + 4); hd.writeUInt32BE(at, o + 8); hd.writeUInt32BE(b.length, o + 12); const pad = (4 - b.length % 4) % 4; body.push(b, Buffer.alloc(pad)); at += b.length + pad; });
  const all = Buffer.concat([hd, ...body]), hp = all.readUInt32BE(12 + 16 * tags.indexOf('head') + 8); all.writeUInt32BE((0xB1B0AFBA - sum(all)) >>> 0, hp + 8);
  writeFileSync(new URL(to, dir), all);
  console.log(`${to} : ${all.length} octets, ${n} glyphes, ${map.size} caractères, chiffres remplacés : ${digits}`);
  const s = id => keep.get(id) && Buffer.from(keep.get(id)).swap16().toString('utf16le'); console.log('  ' + s(0) + '\n  ' + s(13));
}
build('eb-garamond-500-latin.woff2', 'EBGaramond-Medium.ttf', 'EB Garamond Medium', 500);
build('cormorant-sc-700-latin.woff2', 'CormorantSC-Bold.ttf', 'Cormorant SC Bold', 0);
build('cormorant-garamond-600-latin.woff2', 'CormorantGaramond-SemiBold.ttf', 'Cormorant Garamond SemiBold', 600);
