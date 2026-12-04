// 04/12 (Cloudflare, go du user pour le site ; l'API reste en DNS seul pour l'instant) : plages d'adresses de Cloudflare, embarquées
// (https://www.cloudflare.com/ips-v4 et ips-v6, relues le 04/12). Une requête passée par Cloudflare arrive avec l'adresse d'un nœud
// Cloudflare comme pair ; la vraie adresse du visiteur est alors dans CF-Connecting-IP. Cet en-tête n'est cru que si le pair est
// dans ces plages (sinon n'importe qui pourrait l'envoyer en direct). À relire de temps en temps : la liste change rarement.
export const CF_V4 = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14',
  '172.64.0.0/13', '131.0.72.0/22'];
export const CF_V6 = ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32'];

// adresse → BigInt (v4 : 32 bits, v6 : 128 bits) ; null si invalide. « ::ffff:1.2.3.4 » est lue comme une adresse v4.
export function parseIp(s) {
  s = String(s ?? '').trim().toLowerCase();
  const mapped = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) s = mapped[1];
  if (/^\d+\.\d+\.\d+\.\d+$/.test(s)) {
    const p = s.split('.').map(Number);
    if (p.some(x => x > 255)) return null;
    return { v: 4, n: p.reduce((a, x) => (a << 8n) | BigInt(x), 0n) };
  }
  if (!/^[0-9a-f:]+$/.test(s) || s.length > 39 || (s.match(/::/g) ?? []).length > 1) return null;
  const [head, tail] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  if (tail === null && h.length !== 8) return null;
  const fill = 8 - h.length - t.length;
  if (fill < 0 || (tail !== null && fill < 1)) return null;
  const groups = [...h, ...Array(tail === null ? 0 : fill).fill('0'), ...t];
  if (groups.some(g => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return { v: 6, n: groups.reduce((a, g) => (a << 16n) | BigInt(parseInt(g, 16)), 0n) };
}
const ranges = list => list.map(c => { const [ip, bits] = c.split('/'), p = parseIp(ip), size = p.v === 4 ? 32 : 128;
  return { v: p.v, base: p.n >> BigInt(size - +bits), shift: BigInt(size - +bits) }; });
const RANGES = [...ranges(CF_V4), ...ranges(CF_V6)];
export function isCloudflare(ip) {
  const p = parseIp(ip);
  return !!p && RANGES.some(r => r.v === p.v && (p.n >> r.shift) === r.base);
}
// CF-Connecting-IP : une seule adresse valide (v4 ou v6), sinon null
export function cfClient(req) {
  const h = String(req?.headers?.['cf-connecting-ip'] ?? '').trim();
  return h && h.length <= 45 && parseIp(h) ? h : null;
}
