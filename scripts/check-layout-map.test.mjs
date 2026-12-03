// check-layout incrémental : sélection des pages (scripts/check-layout-map.mjs) et comparaison des captures (check-layout-png.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cssRules, groupOf, pagesFor, ALL, changedGroups } from './check-layout-map.mjs';
import { encodePng, decodePng, diffPng } from './check-layout-png.mjs';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');

test('groupes : chaque page de check-layout appartient à un groupe connu', () => {
  const src = readFileSync(new URL('./check-layout.mjs', import.meta.url), 'utf8');
  for (const p of ['home', 'home-week', 'rank-down', 'acct-menu', 'guilds-hk', 'guild-stats', 'char-tabs', 'wrapped-3', 'wrapped-none', 'codex-rs0', 'raids-more', 'sync-file', 'join-lost', 'notfound'])
    assert.ok(src.includes(`'${p}'`) || src.includes(` ${p}:`) || p.startsWith('wrapped-'), p);
  assert.equal(groupOf('guilds-hk'), 'guilds'); assert.equal(groupOf('guild-stats'), 'guild'); assert.equal(groupOf('wrapped-plain-5'), 'wrapped');
  assert.equal(groupOf('acct-menu'), 'rank'); assert.equal(groupOf('sync-drop'), 'join');
  assert.deepEqual(pagesFor(['home', 'char', 'codex'], new Set(['char'])), ['char']);
  assert.deepEqual(pagesFor(['home', 'char'], new Set([ALL])), ['home', 'char']);
});

test('style.css : règles avec contexte @media et numéros de ligne', () => {
  const r = cssRules('/* x */\n.a{color:red}\n@media (max-width:500px){\n.b .c{x:1}\n}\n@keyframes k{from{o:0}to{o:1}}\n.d{animation:k 1s}');
  assert.deepEqual(r.map(x => [x.ctx, x.sel, x.line]), [['', '.a', 2], ['@media (max-width:500px)', '.b .c', 4], ['@keyframes k', 'from', 6], ['@keyframes k', 'to', 6], ['', '.d', 7]]);
});

test('sélection sur l\'historique : un commit de la fiche seule ne contrôle que la fiche', () => {
  let c; try { c = execFileSync('git', ['rev-parse', '--verify', '-q', '36636c00^{commit}'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch { return; }   // commit absent (clone partiel) : rien à vérifier
  const r = changedGroups(ROOT, c + '^', c);
  assert.deepEqual([...r.groups], ['char']);
});

test('PNG : aller-retour, différence et seuil', () => {
  const w = 40, h = 30, px = Buffer.alloc(w * h * 4, 40); for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const a = encodePng({ w, h, px }), d0 = decodePng(a);
  assert.equal(d0.w, w); assert.ok(d0.px.equals(px));
  assert.equal(diffPng(a, a).count, 0);
  const px2 = Buffer.from(px); for (let x = 5; x < 15; x++) px2[(10 * w + x) * 4] = 250;   // 10 pixels rouges
  const d = diffPng(a, encodePng({ w, h, px: px2 }));
  assert.equal(d.count, 10); assert.deepEqual(d.box, [5, 10, 14, 10]); assert.ok(d.png);
  assert.equal(diffPng(a, encodePng({ w, h, px: px2.map((v, i) => i % 4 === 0 && v === 40 ? 50 : v) }), 24).count, 10);   // écart de 10 sous la tolérance
});
