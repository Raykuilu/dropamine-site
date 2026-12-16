// 10/12 (soir) : export /hs/all.gz lu à partir du Buffer, fiche par fiche (parseExportBuf), sans chaîne de la taille de l'export
// (plafond V8 : 536 870 888 caractères, atteint vers 70 Mo de .gz) ; vraie cause journalisée au lieu d'un « export absent » muet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { parseExportBuf, readExport, fetchExport } from './build.mjs';

const B = s => Buffer.from(s, 'utf8');
const same = (txt, opts) => assert.deepStrictEqual(parseExportBuf(B(txt), opts), JSON.parse(txt), txt.slice(0, 80));
// valeurs piégeuses : crochets, accolades, virgules, guillemets et barres obliques échappés, \u, accents et emoji, nombres
const tricky = i => ({ key: `eu/n${i}`, name: 'a]b}c{d[e,f"g\\h', note: '\\"]}', u: 'é 😀', zz: '', n: -1.5e-7, big: 1e21, t: true, f: false, z: null,
  history: [{ d: '2026-12-01', s: { '10': 1, b: [1, [2, { c: ']' }]] } }], '__proto__': { x: 1 }, nested: { '2': 'deux', '1': 'un', a: [[], {}] } });

test('export : même résultat que JSON.parse (petit export, chaînes et échappements piégeux, clés numériques, __proto__)', () => {
  const players = Array.from({ length: 60 }, (_, i) => tricky(i));
  const head = { at: '2026-12-10T12:00:00.000Z', status: { read: 3, active: 2, msg: 'ok, "rien" [x]' } };
  same(JSON.stringify({ ...head, players }));
  same(JSON.stringify({ players, ...head }));                                         // players pas en dernier
  same(JSON.stringify({ ...head, players }, null, 2));                                // espaces et retours à la ligne
  same(` \n${JSON.stringify({ ...head, players: [] })}\r\n`);
  same(JSON.stringify({ ...head, players: [tricky(1)] }));
  same('{}'); same('{"players":[1,"x",null,[2],{"a":"]"}]}'); same('{"a":1,"a":2}');
  same('{"players":[{"a":"\\"}"},{"b":"\\\\"}]}');                                     // guillemet échappé suivi de } ; barre échappée en fin de chaîne
  same('{"s":"x\\",","players":["\\"]"],"t":"\\\\"}');                                     // mêmes cas hors des fiches
  same('{"__proto__":{"y":2},"players":[{"__proto__":{"x":1},"a":1}]}');                // clés __proto__ propres, comme JSON.parse   // clé en double : la dernière gagne
  same(JSON.stringify({ ...head, players: null }));                                   // players qui n'est pas un tableau
  same('[1,2]'); same('"x"');                                                           // pas un objet : lu en entier
  // la sortie d'export du serveur : texte concaténé fiche par fiche
  same('{"at":"2026-12-10T12:00:00.000Z","status":null,"players":[' + players.map(p => JSON.stringify(p)).join(',') + ']}');
  const o = parseExportBuf(B(JSON.stringify({ players: [tricky(0)] })));
  assert.equal(Object.getPrototypeOf(o.players[0]), Object.prototype);
  assert.deepEqual(Object.keys(o.players[0].nested), ['1', '2', 'a']);
});

test('export : JSON invalide → erreur, comme JSON.parse', () => {
  for (const bad of ['{"players":[1,2}', '{"players":[1,2]', '{"a":1,}', '{"a" 1}', '{a:1}', '{"a":1} x', '{"players":["x]}', '{"players":[1 2]}', '', '{"a":tru}'])
    assert.throws(() => parseExportBuf(B(bad)), Error, bad);
});

test('export : aucune chaîne de la taille de l\'export (limite injectée), et l\'ancienne lecture d\'un bloc l\'aurait dépassée', () => {
  const players = Array.from({ length: 400 }, (_, i) => ({ ...tricky(i), pad: 'x'.repeat(800) }));
  const txt = JSON.stringify({ at: 'a', status: { s: 1 }, players }), b = B(txt);
  const max = 4096;                                                                    // ≈ une fiche ; l'export en fait 400
  assert.ok(b.length > 100 * max);
  assert.deepStrictEqual(parseExportBuf(b, { maxString: max }), JSON.parse(txt));
  // une seule fiche plus grande que la limite : refusée avec la cause
  assert.throws(() => parseExportBuf(B(JSON.stringify({ players: [{ pad: 'x'.repeat(max * 2) }] })), { maxString: max }), /morceau de \d+ octets \(limite 4096\)/);
});

test('export : la vraie cause est journalisée avant le null (HTTP, gunzip, JSON) ; succès inchangé', async () => {
  const gz = body => ({ ok: true, arrayBuffer: async () => gzipSync(body) });
  await assert.rejects(readExport({ ok: false, status: 503 }), /HTTP 503/);
  await assert.rejects(readExport({ ok: true, arrayBuffer: async () => Buffer.from('pas du gzip') }), /gunzip échoué \(11 octets reçus\)/);
  await assert.rejects(readExport(gz('{"players":[1,')), /export illisible \(0 Mo de texte\)/);
  assert.deepEqual(await readExport(gz('{"at":"x","players":[{"a":1}]}')), { at: 'x', players: [{ a: 1 }] });
  const logs = [], seq = [() => Promise.resolve({ ok: false, status: 502 }), () => Promise.reject(new Error('délai dépassé')), () => Promise.resolve({ ok: true, arrayBuffer: async () => Buffer.from('zz') })];
  let n = 0;
  assert.equal(await fetchExport({ ndjsonUrl: null, fetchImpl: () => seq[Math.min(n++, 2)](), sleep: async () => {}, log: m => logs.push(m) }), null);
  const fails = logs.filter(m => m.includes('échoué'));
  assert.equal(fails.length, 8);
  assert.match(fails[0], /essai 1\/8 échoué : HTTP 502/); assert.match(fails[1], /essai 2\/8 échoué : délai dépassé/); assert.match(fails[2], /essai 3\/8 échoué : gunzip échoué/);
});
