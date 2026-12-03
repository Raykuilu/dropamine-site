// Portrait 3D à la demande (03/12, user) : Wrapped et image Hiscores relancent « Rafraîchir » si le rendu manque ou a plus de 30 jours,
// une fois par personnage et par jour dans le navigateur ; échec : l'image actuelle reste
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
const src = app.slice(app.indexOf('const Portrait = (() => {'), app.indexOf('\n})();\n', app.indexOf('const Portrait = (() => {')) + 6);
const make = (fetchImpl, store = new Map()) => new Function('API', 'tmo', 'fetch', 'localStorage', 'setTimeout', src + 'return Portrait;')(
  'https://api.x', () => ({}), fetchImpl,
  { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) }, fn => fn());
const day = Math.floor(Date.now() / 864e5);
const res = (body, ok = true) => ({ ok, json: async () => body });

test('rendu absent ou de plus de 30 jours : relecture, puis fiche relue ; le portrait est recopié', async () => {
  const calls = [];
  let n = 0;
  const P = make(async (url, o = {}) => {
    calls.push((o.method || 'GET') + ' ' + url.replace('https://api.x', '').replace(/&nc=\d+/, ''));
    if (url.includes('/hs/refresh')) return res(o.method === 'POST' ? { state: 'queued', pos: 2 } : ++n < 2 ? { state: 'running' } : { state: 'done' });
    return res({ key: 'eu/a-b', render: 'https://r/new-main-raw.png', mediaAt: day, inset: 'i' });
  });
  assert.equal(P.stale({ render: null }), true);
  assert.equal(P.stale({ render: 'x', mediaAt: day - 31 }), true);
  assert.equal(P.stale({ render: 'x', mediaAt: day - 5 }), false);
  const p = { key: 'eu/a-b', render: null }, busy = [];
  const f = await P.ensure('eu/a-b', p, on => busy.push(on));
  assert.equal(f.render, 'https://r/new-main-raw.png');
  assert.equal(p.render, 'https://r/new-main-raw.png'); assert.equal(p.mediaAt, day);
  assert.deepEqual(busy, [true, false], 'indicateur allumé puis éteint');
  assert.deepEqual(calls, ['POST /hs/refresh?k=eu%2Fa-b', 'GET /hs/refresh?k=eu%2Fa-b', 'GET /hs/refresh?k=eu%2Fa-b', 'GET /hs/char?k=eu%2Fa-b&ranks=1']);
});

test('une fois par personnage et par jour ; rendu récent : rien ; échec : null, l’image actuelle reste', async () => {
  let posts = 0;
  const store = new Map();
  const P = make(async (url, o = {}) => { if (o.method === 'POST') posts++; return url.includes('refresh') ? res({ state: 'busy' }, false) : res(null, false); }, store);
  assert.equal(await P.ensure('eu/a-b', { render: 'x', mediaAt: day }), null);
  assert.equal(posts, 0, 'rendu récent : pas d’appel');
  const p = { render: 'old', mediaAt: day - 40 };
  assert.equal(await P.ensure('eu/a-b', p), null);
  assert.equal(p.render, 'old', 'échec : on garde l’existant');
  assert.equal(await P.ensure('eu/a-b', p), null);
  assert.equal(posts, 1, 'déjà demandé aujourd’hui : pas de second appel');
  assert.equal(store.get('ptAsk:eu/a-b'), String(day));
});

test('branché sur le Wrapped et l’image Hiscores, avec indicateur discret, en 7 langues', () => {
  assert.ok(app.includes("Portrait.ensure(k, p, on => dlg.classList.toggle('pt-busy', on && cur === c0))"), 'Wrapped');
  assert.ok(app.includes("Portrait.ensure(pkey(me), me, on => dlg.classList.toggle('pt-busy', on && p === me))"), 'image Hiscores');
  assert.equal((app.match(/Portrait\.ensure\(/g) || []).length, 2, 'seulement sur ces deux actions');
  assert.ok(css.includes('.hsd.pt-busy .pt-spin{display:block;') && css.includes('.wr.pt-busy .wr-pt::after{'));
  assert.ok(app.includes("ptBusy: ['Updating the 3D portrait…', 'Mise à jour du portrait 3D…']"));
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui.ptBusy, l);
  const build = readFileSync(new URL('./build.mjs', import.meta.url), 'utf8');
  assert.ok(!build.includes('/hs/refresh'), 'jamais pendant le build');
});
