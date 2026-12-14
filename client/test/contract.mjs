// L'appli contre le vrai code des routes /client/* (server/clients.mjs), lancé sur ce PC : même contrat des deux côtés.
//   node client/test/contract.mjs client/dist/tests.exe [dossier server/]      Session, liste de personnages et file : en mémoire, inventées.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

const [exe, server = join(import.meta.dirname, '../../server')] = process.argv.slice(2), load = f => import(pathToFileURL(resolve(server, f)));
const { makeClientRoute, makeClientStore } = await load('clients.mjs'), { clientConfig } = await load('client-config.mjs');
const dir = mkdtempSync(join(tmpdir(), 'dropamine-client-contrat-')), store = makeClientStore(join(dir, 'clients.json')), SITE = 'https://dropamine.app';
const chars = new Map(['Zoé', 'Retiré'].map(n => [`eu/${n.toLowerCase()}`, { key: `eu/${n.toLowerCase()}`, name: n, region: 'eu', level: n === 'Zoé' ? 42 : 30 }])), queued = new Map();
let on = true;
const route = makeClientRoute({ store, isOn: () => on, config: () => clientConfig({ clientMsgFr: 'Bonjour' }), clientIp: () => '127.0.0.1', cors: {}, origins: [SITE],
  queue: { isOut: k => k === 'eu/retiré', lineOf: k => queued.get(k), put: q => queued.set(q.key, { h: q.h, at: Date.now() }) },
  session: q => (q.headers.cookie ? { bnetId: '1', battletag: 'Essai#1234', characters: chars } : null), ownerOf: () => 'essai', charactersOf: () => chars,
  send: (res, status, body, h = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(body)); } });
const srv = createServer(async (q, r) => { if (!await route(q, r, new URL(q.url, 'http://x'))) { r.writeHead(404); r.end(); } });
srv.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + srv.address().port, p = spawn(exe, ['contract', url, dir], { stdio: ['pipe', 'pipe', 'inherit'] });
  const CMD = {
    approve: async code => (await fetch(url + '/client/approve', { method: 'POST', headers: { cookie: 'x', origin: SITE, 'content-type': 'application/json' }, body: JSON.stringify({ code, name: 'PC' }) })).status,
    queued: () => queued.size, clients: () => store.list('essai').length, off: () => { on = false; }, on: () => { on = true; },
  };
  createInterface({ input: p.stdout }).on('line', async l => { if (!l.startsWith('@')) return console.log(l); const [c, ...a] = l.slice(1).split(' '); p.stdin.write((await CMD[c](...a) ?? 'ok') + '\n'); });
  p.on('exit', code => { rmSync(dir, { recursive: true, force: true }); process.exit(code ?? 1); });
});
