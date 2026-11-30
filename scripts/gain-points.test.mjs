// 30/11 : règle des points valables pour les gains, partagée par le serveur et build.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gainPoints, gainPairs, dayPair, GAIN_SPAN } from './gain-points.mjs';

const P = (d, t, o = {}) => ({ d, t, s: { l: 60, p164: t - 700 }, ...o });
test('points valables : lecture complète ; anciens ni premiers ni recopiés ; recopies (r:0) écartées', () => {
  const h = [P('2026-11-27', 900), P('2026-11-28', 900), P('2026-11-29', 950), P('2026-11-30', 950, { r: 0 }), P('2026-12-01', 990, { r: 1, ll: 5 })];
  assert.deepEqual(gainPoints(h).map(x => x.d), ['2026-11-29', '2026-12-01'], 'premier exclu, recopie ancienne exclue, r:0 exclu');
  assert.deepEqual(gainPairs(h).day, null, '2 jours entre les deux derniers points valables : pas un gain du jour');
  const ok = [P('2026-11-30', 950, { r: 1, ll: 1 }), P('2026-12-01', 990, { r: 1, ll: 1 + 864e5 })];
  assert.deepEqual(gainPairs(ok).day.map(x => x.t), [950, 990]);
  assert.equal(gainPairs([...ok, P('2026-12-02', 990, { r: 0 })]).day, null, 'dernier point recopié : pas de gain du jour');
  assert.equal(dayPair({ d: '2026-11-30', ll: 1 }, { d: '2026-12-01', ll: 1 + 3 * 864e5 }), false, 'connexions à plus de 36 h');
  assert.equal(GAIN_SPAN, 1.5 * 864e5);
  assert.deepEqual(gainPairs([P('2026-11-30', 1)]), { day: null, week: null });
});
test('une seule règle : le serveur réutilise ce module (pas de copie)', () => {
  const idx = readFileSync(new URL('../server/hs-index.mjs', import.meta.url), 'utf8');
  assert.match(idx, /from '\.\.\/scripts\/gain-points\.mjs'/);
  assert.doesNotMatch(idx, /const samePoint =/, 'pas de seconde copie dans hs-index');
  const cr = readFileSync(new URL('../server/crawl.mjs', import.meta.url), 'utf8');
  assert.match(cr, /\.\.\.\(h\.r != null \? \{ r: h\.r \} : \{\}\)/, 'r servi aussi à 0 (recopie), absent seulement pour les points anciens');
});
