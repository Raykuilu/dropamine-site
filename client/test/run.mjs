// Lance les essais de l'appli contre le faux serveur : node client/test/run.mjs client/dist/tests.exe [dossier de captures]
// tests.exe pilote l'appli et demande au serveur de changer de comportement par des lignes « @… » sur sa sortie.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fakeServer } from './fake-server.mjs';

const [exe, shots] = process.argv.slice(2);
const s = fakeServer({ notMine: ['Pasmoi'], optout: ['Retiré'] }), url = await s.listen(0), port = s.srv.address().port, dir = mkdtempSync(join(shots ? process.env.PUBLIC : tmpdir(), shots ? 'Jeux-' : 'dropamine-client-essai-'));   // captures : pas de nom d'utilisateur dans le chemin montré
const p = spawn(exe, shots === 'mesure' || shots === 'addon' ? [shots, url, dir] : shots ? ['shots', url, dir, shots] : ['all', url, dir], { stdio: ['pipe', 'pipe', 'inherit'] });
const CMD = {
  approve: async () => { for (const code of s.codes.keys()) await fetch(url + '/client/approve', { method: 'POST', headers: { cookie: 'session=essai' }, body: JSON.stringify({ code }) }); },
  revoke: () => s.clients.clear(),
  fail: (path, status, body, headers) => { s.fail.push({ path, status: +status, body: JSON.parse(body ?? '{}'), headers: JSON.parse(headers ?? '{}') }); },
  config: j => { s.config = JSON.parse(Buffer.from(j, 'base64')); },
  optin: () => { s.optout.length = 0; },
  versions: () => [...new Set(s.log.filter(x => x.path.startsWith('/client/') && x.path !== '/client/approve').map(x => x.version))].join(','),
  names: () => Buffer.from([...new Set(s.log.filter(x => x.line).map(x => /n=([^;]*)/.exec(x.line)[1]))].sort().join(',')).toString('base64'),
  set: (k, v) => { s[k] = +v; },
  str: (k, v) => { s[k] = v; },
  unstr: k => { delete s[k]; },
  keyed: () => s.log.filter(x => /^.(hs|rendu)/.test(x.path) && x.auth).length,
  forget: () => s.last.clear(),
  addon: (version, file, mode) => { s.zip = { version, data: readFileSync(Buffer.from(file, 'base64').toString()), mode }; },
  noaddon: () => { s.zip = null; },
  zips: () => s.log.filter(x => x.path.startsWith('/Raykuilu/')).length,
  addonkeyed: () => s.log.filter(x => /^.(repos|Raykuilu|fichiers)/.test(x.path) && (x.auth || x.version)).length,
  count: path => s.log.filter(x => x.path === path).length,
  clearlog: () => { s.log.length = 0; s.from = 0; },
  mark: () => { s.from = s.log.length; },
  trace: () => { const l = s.log.slice(s.from); return [...new Set(l.map(x => (x.method ?? 'GET') + ':' + x.path.split('?')[0] + (x.auth ? ':cle' : '')))].sort().join(',') || 'rien'; },
  clients: () => s.clients.size,
  lastline: () => { const x = s.log.filter(x => x.line).at(-1); return Buffer.from(x?.line ?? '').toString('base64'); },
  down: () => new Promise(r => { s.srv.close(r); s.srv.closeAllConnections(); }),
  up: () => s.listen(port),
};
createInterface({ input: p.stdout }).on('line', async l => {
  if (!l.startsWith('@')) return console.log(l);
  const [c, ...a] = l.slice(1).split(' '); p.stdin.write((await CMD[c](...a) ?? 'ok') + '\n');
});
p.on('exit', code => { try { s.close(); } catch { /* déjà fermé */ } rmSync(dir, { recursive: true, force: true }); process.exit(code ?? 1); });
