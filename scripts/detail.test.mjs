// Fiche complète (site) : loadDetail doit marquer _full sur l'objet joueur DEMANDÉ, même si l'index complet a remplacé
// DATA (nouveaux objets) pendant la lecture. Sinon le tableau de bord connecté se redessinait sans fin, le garde-fou
// affichait « Un souci d'affichage » et l'accueil connecté disparaissait (retour du user, mobile, connecté).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const fn = name => { const a = src.indexOf(`function ${name}(`); assert.ok(a >= 0, name); const b = src.indexOf('\n}\n', a) + 3; return src.slice(a, b); };

const make = () => {
  let release; const gate = new Promise(r => { release = r; });
  const Hs = { get: () => gate.then(() => ({ key: 'eu/ray-kuilu', skills: { cooking: 1 } })) };
  const env = new Function('Hs', 'fetch', 'tmo', 'DATA', 'pkey', `const DETAIL = new Map(), charCached = () => null, keepChar = () => {}, lateChar = () => {};\n${fn('loadDetail')}return loadDetail;`);
  const loadDetail = env(Hs, () => Promise.reject(new Error('pas de fetch')), () => ({}), { updated: '' }, p => `${p.region}/${p.slug}`);
  return { loadDetail, release };
};

test('index remplacé pendant la lecture : le nouvel objet reçoit aussi la fiche et _full', async () => {
  const { loadDetail, release } = make();
  const old = { region: 'eu', slug: 'ray-kuilu', total: 1 };
  const first = loadDetail(old);                                 // tableau de bord : lecture lancée
  const fresh = { region: 'eu', slug: 'ray-kuilu', total: 1 };   // loadFull : DATA remplacé par de nouveaux objets
  const second = loadDetail(fresh);
  release();
  assert.equal(await first, old);
  assert.equal(await second, fresh);
  assert.equal(old._full, true);
  assert.equal(fresh._full, true, 'sans _full, renderDash rappelait loadDetail sans fin');
  assert.deepEqual(fresh.skills, { cooking: 1 });
  // appel suivant après la fin : même chose, sans nouvelle lecture
  const later = { region: 'eu', slug: 'ray-kuilu' };
  assert.equal((await loadDetail(later))._full, true);
});

test('fiche introuvable : _full quand même (on montre ce que l\'index sait)', async () => {
  const Hs = { get: () => Promise.reject(new Error('500')) };
  const loadDetail = new Function('Hs', 'fetch', 'tmo', 'DATA', 'pkey', `const DETAIL = new Map(), charCached = () => null, keepChar = () => {}, lateChar = () => {};\n${fn('loadDetail')}return loadDetail;`)(
    Hs, () => Promise.reject(new Error('hors ligne')), () => ({}), { updated: '' }, p => `${p.region}/${p.slug}`);
  const p = { region: 'eu', slug: 'x', total: 5 };
  assert.equal((await loadDetail(p))._full, true);
  assert.equal(p.total, 5);
});
