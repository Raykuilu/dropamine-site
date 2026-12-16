import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { makeAdminIcons, ADMIN_ICONS } from './admin-icons.mjs';
import { bucketOf } from './ratelimit.mjs';

const call = (route, path, method = 'GET') => {
  const res = { status: 0, headers: null, body: undefined, writeHead(s, h) { this.status = s; this.headers = h; }, end(b) { this.body = b; } };
  const handled = route({ method }, res, new URL('https://api.dropamine.app' + path));
  return { handled, ...res };
};

test('admin-icons : les 7 fichiers de la liste existent et sont des images', () => {
  for (const name of Object.keys(ADMIN_ICONS)) {
    const f = new URL('./admin-icons/' + name, import.meta.url);
    assert.ok(existsSync(f), name);
    const b = readFileSync(f);
    if (name.endsWith('.png')) assert.equal(b.subarray(1, 4).toString(), 'PNG', name);
    else assert.deepEqual([...b.subarray(0, 4)], [0, 0, 1, 0], name);
  }
});

test('admin-icons : liste fermée, cache long, HEAD sans corps, autres routes non prises', () => {
  const route = makeAdminIcons();
  const ok = call(route, '/admin/icons/admin-icon-192-b1.png');
  assert.equal(ok.handled, true); assert.equal(ok.status, 200);
  assert.equal(ok.headers['Content-Type'], 'image/png');
  assert.equal(ok.headers['Cache-Control'], 'public, max-age=31536000, immutable');
  assert.ok(ok.body.length > 1000);
  assert.equal(call(route, '/admin/icons/admin-favicon-b1.ico').headers['Content-Type'], 'image/x-icon');
  const head = call(route, '/admin/icons/admin-icon-512-b1.png', 'HEAD');
  assert.equal(head.status, 200); assert.equal(head.body, undefined);
  for (const p of ['/admin/icons/admin.mjs', '/admin/icons/%2e%2e%2fadmin.html', '/admin/icons/icon-192.png', '/admin/icons/'])
    assert.equal(call(route, p).status, 404, p);
  assert.equal(call(route, '/admin/icons/../admin.mjs').handled, false);   // URL normalisée en /admin/admin.mjs : pas une icône
  assert.equal(call(route, '/admin/icons/admin-icon-192-b1.png', 'POST').status, 405);
  assert.equal(call(route, '/admin/app.webmanifest').handled, false);
  assert.equal(call(route, '/admin/').handled, false);
});

test('admin-icons : lecture du disque une seule fois par fichier', () => {
  let n = 0; const route = makeAdminIcons({ read: () => { n++; return Buffer.from('x'.repeat(10)); } });
  call(route, '/admin/icons/admin-icon-192-b1.png'); call(route, '/admin/icons/admin-icon-192-b1.png');
  assert.equal(n, 1);
});

test('admin-icons : hors limite de débit (liste fermée), le reste de /admin compté', () => {
  assert.equal(bucketOf('/admin/icons/admin-icon-192-b1.png'), null);
  assert.equal(bucketOf('/admin/icons/admin-favicon-b1.ico'), null);
  assert.equal(bucketOf('/admin/icons/x.js')?.bucket, 'a');
  assert.equal(bucketOf('/admin/icons/zz.png')?.bucket, 'a');   // nom hors liste : compté (DEV PERF, 16/12)
  assert.equal(bucketOf('/admin/vigie')?.bucket, 'a');
});

test('server.mjs : route des icônes avant les outils internes', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.indexOf('if (adminIcons(req, res, url)) return;') > 0);
  assert.ok(src.indexOf('if (adminIcons(req, res, url)) return;') < src.indexOf('if (internal && await internal(req, res, url)) return;'));
});

test('connexion admin par clé réussie : événement, pas une ligne du journal des erreurs (16/12)', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(!src.includes("ERRORS.record('warn', 'auth', `connexion admin par clé"));
  assert.ok(src.includes("AUDIT.log('login', stored.battletag, `clé d'accès"));
});

test('journal des 429 : user-agent tronqué à 120 caractères, sans adresse IP (16/12)', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  const line = src.split('\n').find(l => l.includes("ERRORS.record('warn', 'http', `429 trop de requêtes"));
  assert.ok(line && line.includes(".slice(0, 120)") && line.includes("ua: "), line);
  assert.ok(!/ipOf|clientIp|xff/.test(line.split('ERRORS.record')[1]), 'pas d’adresse dans la ligne');
});
