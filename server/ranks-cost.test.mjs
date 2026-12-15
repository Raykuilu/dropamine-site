// 15/12 (DEV PERF, essai de charge) : rangs d'une fiche sans recompter tout le classement ; accueil connecté sans lire toute la guilde
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OF_TTL_MS } from './hs-index.mjs';

test('nombre de classés gardé 10 min par base (jamais sous le rang) ; meDash ne lit data que pour les 3 mieux placés', () => {
  assert.equal(OF_TTL_MS, 600e3);
  const s = readFileSync(new URL('./hs-index.mjs', import.meta.url), 'utf8');
  assert.match(s, /of: Math\.max\(countOf\(db, T, c\.region, c\.rs, sk\), n \+ 1\)/);
  assert.match(s, /SELECT key, total, g1, g7 FROM chars WHERE guild = \? AND rs = \? AND data IS NOT NULL ORDER BY total DESC, key/);
  assert.doesNotMatch(s, /SELECT key, total, data, g1, g7 FROM chars WHERE guild/);
});
