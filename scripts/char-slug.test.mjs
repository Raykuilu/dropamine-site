// 10/12 (plafond des aperçus) : lien /c/<r>/<slug sans accents> sans page → 404.html → ?p=char&c=eu/discipline.
// La fiche retrouve la vraie clé (eu/patience-disciplïne) ; le partage donne ?p=char avec la vraie clé quand le slug diffère.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { previewSlug } from './preview.mjs';

const src = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const pvSlug = '), src.indexOf('function renderChar() {'));

function load(players, search) {
  const calls = [];
  const ctx = {
    DATA: { players }, pkey: p => p.key || `${p.region || 'eu'}/${p.slug}`,
    Hs: { get: path => { calls.push(path); return search(path); } },
  };
  vm.createContext(ctx);
  vm.runInContext(block + '; this.pvSlug = pvSlug; this.slugFix = slugFix;', ctx);
  return { ...ctx, calls };
}

test('pvSlug découpe comme previewSlug (scripts/preview.mjs)', () => {
  const { pvSlug } = load([], () => Promise.resolve(null));
  for (const s of ['patience-disciplïne', 'skral-raya', 'éowyn-lùthien', 'сегат-болестраж', 'A-B'])
    assert.equal(pvSlug(s), previewSlug(s), s);
});

test('slugFix : index local, même région seulement', () => {
  const players = [{ key: 'eu/patience-disciplïne', region: 'eu', slug: 'patience-disciplïne' },
    { key: 'us/patience-disciplïne', region: 'us', slug: 'patience-disciplïne' }];
  const c = load(players, () => { throw new Error('pas de réseau attendu'); });
  assert.deepEqual([...c.slugFix('eu/patience-discipline')], ['eu/patience-disciplïne']);
  assert.equal(c.calls.length, 0);
});

test('slugFix : sinon /hs/search (nom prénom), filtré sur la région et le slug, puis retenu', async () => {
  const res = { results: [
    { key: 'eu/patience-disciplïne', region: 'eu', slug: 'patience-disciplïne' },
    { key: 'eu/patience-disciplinea', region: 'eu', slug: 'patience-disciplinea' },
    { key: 'us/patience-discipline', region: 'us', slug: 'patience-discipline' }] };
  const c = load([], () => Promise.resolve(res));
  const p = c.slugFix('eu/patience-discipline');
  assert.equal(typeof p.then, 'function');
  assert.deepEqual([...await p], ['eu/patience-disciplïne']);
  assert.equal(c.calls[0], '/hs/search?q=patience%20discipline&r=eu');
  assert.deepEqual([...c.slugFix('eu/patience-discipline')], ['eu/patience-disciplïne'], 'réponse retenue, pas de second appel');
  assert.equal(c.calls.length, 1);
});

test('slugFix : plusieurs réponses, échec réseau, slug sans lettres', async () => {
  const two = { results: [{ key: 'eu/ana-ëlo', region: 'eu', slug: 'ana-ëlo' }, { key: 'eu/äna-elo', region: 'eu', slug: 'äna-elo' }] };
  assert.equal((await load([], () => Promise.resolve(two)).slugFix('eu/ana-elo')).length, 2);
  assert.deepEqual([...await load([], () => Promise.reject(503)).slugFix('eu/ana-elo')], []);
  const c = load([], () => { throw new Error('pas de réseau attendu'); });
  assert.deepEqual([...c.slugFix('eu/-')], []);
});

test('fiche introuvable : redirection (1) ou liste (plusieurs) ; partage : ?p=char quand le slug diffère', () => {
  assert.match(src, /fx\.length === 1\) \{ state\.c = fx\[0\]; writeUrl\(false\); renderChar\(\); return; \}/);
  assert.match(src, /t\('slugPickT'\)/);
  assert.match(src, /url = slug\(p\.slug\) === p\.slug \? `https:\/\/dropamine\.app\$\{LANG === 'fr' \? '\/fr' : ''\}\/c\/\$\{p\.region \|\| 'eu'\}\/\$\{slug\(p\.slug\)\}\/` : `https:\/\/dropamine\.app\/\?p=char&c=\$\{encodeURIComponent\(pkey\(p\)\)\}`/);
});
