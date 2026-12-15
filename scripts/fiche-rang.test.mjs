// Fiche sans rang global (15/12, us/wildlands-twitch : /hs/char?ranks=1 renvoie tous les rangs sauf ranks.score) : le bloc Score global
// reste en place avec « — » et l'anneau (jamais « ? »), la fiche est relue en fond par AutoRetry et redessinée quand le rang arrive ;
// l'onglet JcJ montre les rangs disponibles (hk, kd, duels) et la tuile Coups fatals le sien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(root, 'app.js'), 'utf8'), css = readFileSync(join(root, 'style.css'), 'utf8');
const fn = name => { const i = app.indexOf(`function ${name}(`); return app.slice(i, app.indexOf('\n}\n', i) + 2); };
const line = start => { const i = app.indexOf(start); assert.ok(i >= 0, start); return app.slice(i, app.indexOf('\n', i)); };

// charRanks extraite du site, avec de fausses dépendances ; réponses de l'API données dans l'ordre
function harness(answers) {
  const log = { armed: [], renders: 0, kept: [] };
  const fetch = async () => { const j = answers.shift(); return { ok: j !== 503, json: async () => j }; };
  const deps = { state: { view: 'char', c: 'us/wildlands-twitch' }, API: 'https://api.test', tmo: () => ({}), DATA: { players: [] }, SERVER_CHARS: new Map(), DETAIL: new Map(),
    pkey: p => p.key, keepChar: (k, j) => log.kept.push(k), AutoRetry: { arm: w => log.armed.push(w) }, $: () => ({}), NumFx: { snap: () => new Map(), play: () => {} },
    render: () => { log.renders++; }, fetch };
  const f = new Function(...Object.keys(deps), `let SOFT = false; ${fn('charRanks')} return charRanks;`)(...Object.values(deps));
  return { run: async k => { f(k); await new Promise(r => setTimeout(r, 10)); }, log, deps };
}
const base = { key: 'us/wildlands-twitch', name: 'Wildlands', ranks: { hk: { r: 315, v: 8833, of: 87787 }, kd: { r: 516, v: 23.5, of: 86282 } } };

test('sans ranks.score : rien n\'est redessiné, l\'essai suivant est armé ; avec : fiche mise à jour et redessinée une fois', async () => {
  const h = harness([base, 503, { ...base, ranks: { ...base.ranks, score: { r: 1200, v: 71.25, of: 58000 } } }]);
  const srv = { key: 'us/wildlands-twitch', ranks: base.ranks }; h.deps.SERVER_CHARS.set(srv.key, srv);
  await h.run('us/wildlands-twitch');
  assert.deepEqual(h.log.armed, ['rank:us/wildlands-twitch']); assert.equal(h.log.renders, 0);
  await h.run('us/wildlands-twitch');   // serveur en erreur : même chose, aucun message
  assert.equal(h.log.armed.length, 2); assert.equal(h.log.renders, 0);
  await h.run('us/wildlands-twitch');
  assert.equal(h.log.renders, 1); assert.equal(h.log.armed.length, 2);
  assert.equal(srv.ranks.score.r, 1200); assert.equal(srv._full, true); assert.deepEqual(h.log.kept, ['us/wildlands-twitch']);
});

test('autre page ou autre fiche entre-temps : la réponse est ignorée', async () => {
  const h = harness([{ ...base, ranks: { score: { r: 1, v: 99, of: 2 } } }]);
  h.deps.state.c = 'eu/autre'; await h.run('us/wildlands-twitch');
  assert.equal(h.log.renders, 0); assert.equal(h.log.armed.length, 0);
});

test('en-tête et bandeau : bloc Score global toujours là, « — » et l\'anneau (waitDot, relance AutoRetry), jamais « ? »', () => {
  assert.match(app, /const scoreWait = k => `<span class="sc-wait">—<\/span>\$\{waitDot\('rank:' \+ k\)\}`;/);
  assert.match(app, /: num\(scoreWait\(k\), `\$\{low\('scoreT'\)\}<em>&nbsp;<\/em>`\),/);   // même hauteur que le bloc avec rang (ligne du rang réservée)
  assert.match(app, /: kpi\(scoreWait\(pkey\(p\)\), t\('scoreT'\)\),/);
  assert.match(fn('retryNow'), /if \(what\.startsWith\('rank:'\)\) return charRanks\(what\.slice\(5\)\);/);
  assert.match(css, /\.pe-n \.sc-wait,\.rk-kpi \.sc-wait\{color:#d9c7a3;font-weight:600\}/);
});

test('JcJ : rangs hk, kd et duels sous leur chiffre ; Coups fatals avec son rang ; rien sans rang', () => {
  const rkOf = new Function('ord', 'fmt', 't', `return ${line('const rkOf = ').slice('const rkOf = '.length).replace(/;$/, '')}`)(n => n + 'th', n => n.toLocaleString('en-US'), (k, v) => `of ${v.n}`);
  assert.equal(rkOf({ r: 315, of: 87787 }), '315th of 87,787'); assert.equal(rkOf({ r: 5 }), '5th'); assert.equal(rkOf(undefined), ''); assert.equal(rkOf({ r: 0 }), '');
  const pvp = fn('pvpPanel');
  assert.match(pvp, /t\('hk'\), st\.hk, rkOf\(R\.hk\)\)/);
  assert.match(pvp, /rkOf\(R\.duels\)\]\.filter\(Boolean\)\.join\(' · '\)/);
  assert.match(pvp, /kd != null && R\.kd\?\.r \? `<small class="kdrk">\$\{rkOf\(R\.kd\)\}<\/small>` : ''/);
  assert.match(fn('advPanel'), /\[t\('subKb'\), rkOf\(p\.ranks\?\.killingBlows\)\]\.filter\(Boolean\)\.join\(' · '\)/);
});
