// Sessions longues et dernière liste de personnages par compte (01/12, bug de connexion du soir)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SessionMap, makeAccountChars, within, SESSION_DAYS, SESSION_SLIDE_MS } from './session-store.mjs';

const DAY = 864e5;
test('sessions : gardées sur disque (un redémarrage ne déconnecte plus), 60 jours, prolongées au plus une fois par jour', () => {
  assert.equal(SESSION_DAYS, 60); assert.equal(SESSION_SLIDE_MS, DAY);
  const dir = mkdtempSync(join(tmpdir(), 'sess-')), file = join(dir, 'sessions.json');
  let t = 1e12;
  const a = new SessionMap(file, { now: () => t, saveDelay: 1 });
  a.set('id1', { exp: t + SESSION_DAYS * DAY, long: true, bnetId: '42', battletag: 'X#1', characters: new Map([['eu/a-b', { key: 'eu/a-b', level: 60 }]]) });
  a.set('old', { exp: t - 1, characters: new Map() });
  a.save();
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(raw.map(s => s.id), ['id1'], 'expirée : pas gardée');
  const b = new SessionMap(file, { now: () => t });   // « redémarrage »
  const s = b.get('id1');
  assert.equal(s.battletag, 'X#1'); assert.equal(s.characters.get('eu/a-b').level, 60, 'personnages relus en Map');
  // prolongation : pas avant un jour, puis 60 jours pleins
  t += DAY / 2; assert.equal(b.touch(s), false);
  t += DAY; assert.equal(b.touch(s), true); assert.equal(s.exp, t + SESSION_DAYS * DAY);
  assert.equal(b.touch({ exp: t + 3600e3, long: false }), false, 'session courte (admin, lien) : jamais prolongée');
  t = s.exp + 1; b.prune(); assert.equal(b.size, 0, 'expirée : retirée');
});

test('comptes : dernière liste de personnages par empreinte, gardée sur disque, liste vide jamais enregistrée', () => {
  const dir = mkdtempSync(join(tmpdir(), 'acc-')), file = join(dir, 'acc.json');
  let t = 1000;
  const a = makeAccountChars(file, { now: () => t, max: 2 });
  a.put('bnet:A', [{ key: 'eu/a' }]); a.put('bnet:B', []); assert.equal(a.get('bnet:B'), null);
  t = 2000; a.put('bnet:C', [{ key: 'eu/c' }]); t = 3000; a.put('bnet:D', [{ key: 'eu/d' }]);
  assert.equal(a.size(), 2, 'au plus max comptes : les plus anciens partent');
  assert.equal(a.get('bnet:A'), null);
  assert.deepEqual(makeAccountChars(file).get('bnet:D'), { at: 3000, chars: [{ key: 'eu/d' }] }, 'relu après un redémarrage');
});

test('within : la valeur, ou le repli après le délai (ou en cas d’erreur)', async () => {
  assert.equal(await within(Promise.resolve(5), 50, 0), 5);
  assert.equal(await within(new Promise(() => {}), 20, 'repli'), 'repli');
  assert.equal(await within(Promise.reject(new Error('x')), 50, 'repli'), 'repli');
});

test('câblage : retour de connexion borné à 6 s avec repli, session longue sauf admin, /me 3 s au plus et jamais de 5xx', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /const sessions = new SessionMap\(/);
  assert.match(src, /within\(accountCharacters\(tok, charInfo\), 6e3, null\)/);
  assert.match(src, /else if \(known\?\.chars\?\.length\) \{ characters = known\.chars; charsStale = true; \}/);
  assert.match(src, /exp: now \+ \(admin \? SESSION_HOURS \* 3600e3 : SESSION_DAYS \* 864e5\), long: !admin/);
  assert.match(src, /const got = await within\(readRegistry\(\), 3e3, null\)/);
  assert.match(src, /jamais de 5xx pour un compte connecté/);
  assert.match(src, /stale: true, staleAt:/);
  assert.match(src, /const renew = sessions\.touch\(s\)/);
});

test('session admin par clé ou lien : personnages du compte repris, session du même compte gardée', async () => {
  const { adminLoginSession } = await import('./session-store.mjs');
  const acct = makeAccountChars(null, { now: () => 500 });
  acct.put('bnet:R', [{ key: 'eu/ray', level: 60 }]);
  const now = 10_000;
  const a = adminLoginSession({ battletag: 'Ray#1', bnetId: '42', owner: 'bnet:R', accountChars: acct, now, hours: 12, extra: { viaPasskey: true } });
  assert.equal(a.reuse, false);
  assert.deepEqual([...a.session.characters.keys()], ['eu/ray']);
  assert.equal(a.session.charsStale, true); assert.equal(a.session.charsAt, 500); assert.equal(a.session.viaPasskey, true);
  assert.equal(a.session.exp, now + 12 * 3600e3);
  const empty = adminLoginSession({ battletag: 'Ray#1', bnetId: '42', owner: 'bnet:X', accountChars: acct, now, hours: 12 });
  assert.equal(empty.session.characters.size, 0); assert.equal(empty.session.charsBlocked, true, 'repli sur le registre');
  const anon = adminLoginSession({ battletag: 'Ray#1', bnetId: 'admin-link', owner: null, accountChars: acct, now, hours: 12 });
  assert.equal(anon.session.charsBlocked, undefined, 'compte inconnu : pas de repli');
  assert.deepEqual(adminLoginSession({ current: { exp: now + 1, battletag: 'ray#1' }, battletag: 'Ray#1', bnetId: '42', owner: 'bnet:R', accountChars: acct, now, hours: 12 }), { reuse: true });
  assert.equal(adminLoginSession({ current: { exp: now - 1, battletag: 'Ray#1' }, battletag: 'Ray#1', bnetId: '42', owner: 'bnet:R', accountChars: acct, now, hours: 12 }).reuse, false, 'session expirée');
  assert.equal(adminLoginSession({ current: { exp: now + 1, battletag: 'Autre#2' }, battletag: 'Ray#1', bnetId: '42', owner: 'bnet:R', accountChars: acct, now, hours: 12 }).reuse, false, 'autre compte');
});
