// Faux serveur local qui suit le contrat client v1 (routes /client/*), pour essayer l'appli sans la vraie API.
//   node client/test/fake-server.mjs 8787   puis   DropamineClient.exe --test-api=http://127.0.0.1:8787
//   Confirmer le code (à la place du site) : POST /client/approve { code } avec un cookie ; ou démarrer avec --approve (confirme seul après 4 s).
// La lecture de la ligne est celle du vrai serveur (server/lib.mjs). Rien n'est écrit sur le disque, aucun nom n'est affiché.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseHiscoresLine } from '../../server/lib.mjs';

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const sha = s => createHash('sha256').update(s).digest('hex');

export function fakeServer({ approve = false, notMine = [], optout = [] } = {}) {
  const useful = l => l.split(';').filter(x => !/^[tc]=/.test(x)).join(';');
  const codes = new Map(), clients = new Map(), last = new Map(), log = [];
  // réglages des essais : expiresIn, every ; fail = prochaines réponses forcées [{ path, status, body }] ; gap = limite par personnage (ms)
  const t = { expiresIn: 600, every: 3, gap: 600e3, open: 1, visible: 60, config: {}, fail: [], optout, codes, clients, last, log, notMine };
  const newCode = () => { const b = randomBytes(8), s = [...b].map(x => ABC[x % ABC.length]).join(''); return s.slice(0, 4) + '-' + s.slice(4); };
  const srv = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    let body = {}; try { body = JSON.parse(raw || '{}'); } catch { /* corps illisible */ }
    const path = req.url, send = (status, o, h = {}) => { log.push({ path, status, at: Date.now(), line: body.line, version: req.headers['x-dropamine-client'] }); res.writeHead(status, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(o)); };
    const f = t.fail.findIndex(x => x.path === path); if (f >= 0) { const [x] = t.fail.splice(f, 1); return send(x.status, x.body ?? {}, x.headers); }
    if (!t.open) return send(404, { error: 'introuvable' });
    if (path === '/client/config') return req.method === 'GET' ? send(200, { minVersion: '0.1.0', latestVersion: '0.1.0', downloadUrl: 'https://dropamine.app/', uploadEveryMin: 10, pause: false, message: null, visibleInMin: t.visible, ...t.config }) : send(405, { error: 'méthode' });
    if (req.method !== 'POST') return send(405, { error: 'method' });
    if (path === '/client/start') {
      const code = newCode(), secret = randomBytes(32).toString('base64url');
      codes.set(code, { secret: sha(secret), ends: Date.now() + t.expiresIn * 1e3, ok: false });
      if (approve) setTimeout(() => { const c = codes.get(code); if (c) c.ok = true; }, 4000);
      return send(200, { code, secret, expiresIn: t.expiresIn, every: t.every });
    }
    if (path === '/client/approve') {
      if (!req.headers.cookie) return send(401, { error: 'session' });
      const c = codes.get(body.code); if (!c || c.ends < Date.now()) return send(404, { error: 'code' });
      c.ok = true; return send(200, { ok: true });
    }
    if (path === '/client/token') {
      const [code, c] = [...codes].find(([, x]) => x.secret === sha(String(body.secret))) ?? [];
      if (!c || c.ends < Date.now()) return send(410, { error: 'expired' });
      if (!c.ok) return send(202, { pending: true });
      codes.delete(code);
      const token = randomBytes(32).toString('base64url'); clients.set(sha(token), {});
      return send(200, { token, battletag: 'Essai#1234' });
    }
    const key = sha(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
    if (path === '/client/logout') { const had = clients.delete(key); return had ? send(200, { ok: true }) : send(401, { error: 'token' }); }
    if (path === '/client/upload') {
      if (!clients.has(key)) return send(401, { error: 'token' });
      if (raw.length > 400e3) return send(413, { error: 'size' });
      const p = parseHiscoresLine(body.line); if (p.error) return send(400, { error: p.error });
      if (p.level < 10) return send(400, { error: 'level' });
      if (t.notMine.includes(p.name)) return send(400, { error: 'not-yours' });
      const k = p.region + '/' + p.name.toLowerCase(), old = last.get(k), now = Date.now();
      if (t.optout.includes(p.name)) return send(400, { error: 'optout' });
      if (old && useful(old.line) === useful(body.line)) return send(200, { key: k, same: true });
      if (old && now - old.at < t.gap) { const s = Math.ceil((t.gap - now + old.at) / 1e3); return send(429, { error: 'rate', retryAfter: s }, { 'retry-after': String(s) }); }
      last.set(k, { line: body.line, at: now });
      return send(200, { key: k, weapons: p.weapons, count: p.weaponList.length, pending: true, visibleInMin: t.visible });
    }
    return send(404, { error: 'route' });
  });
  return Object.assign(t, { srv, listen: port => new Promise(r => srv.listen(port, '127.0.0.1', () => r('http://127.0.0.1:' + srv.address().port))), close: () => srv.close() });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = fakeServer({ approve: process.argv.includes('--approve') });
  console.log(await s.listen(+process.argv[2] || 8787));
  let n = 0; setInterval(() => { for (; n < s.log.length; n++) console.log(new Date(s.log[n].at).toISOString().slice(11, 19), s.log[n].path, s.log[n].status, s.log[n].line ? s.log[n].line.length + ' caractères' : ''); }, 300);
}
