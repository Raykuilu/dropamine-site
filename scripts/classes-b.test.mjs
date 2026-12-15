// Couleurs de classe, option B (09/12, user « B Recommandé ») : d'abord pour les admins, pour tous depuis le 09/12 (user « go live ») ; styles sous html.cc
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const app = readFileSync(join(site, 'app.js'), 'utf8'), css = readFileSync(join(site, 'style.css'), 'utf8'), html = readFileSync(join(site, 'index.html'), 'utf8');
const fn = name => { const m = app.match(new RegExp(`\\nconst ${name} = [^\\n]+`)); assert.ok(m, name); return m[0]; };

test('couleurs officielles des classes (Chaman éclairci #3B8FFF pour le contraste, Guerrier officiel #C69B6D)', () => {
  const cc = Function(`return ${fn('CC').replace(/^\nconst CC = /, '').replace(/;$/, '')}`)();
  assert.deepEqual(cc, { 1: '#C69B6D', 2: '#F48CBA', 3: '#AAD372', 4: '#FFF468', 5: '#FFFFFF', 7: '#3B8FFF', 8: '#3FC7EB', 9: '#8788EE', 11: '#FF7C0A' });
});

test('paliers par centile du classement : top 1 % orange, 5 % violet, 20 % bleu, 50 % vert, sinon gris ; rien sans rang', () => {
  const pctTier = Function(`return ${fn('pctTier').replace(/^\nconst pctTier = /, '').replace(/;$/, '')}`)();
  assert.equal(pctTier(1, 112031), 5); assert.equal(pctTier(1120, 112031), 5); assert.equal(pctTier(1121, 112031), 4);
  assert.equal(pctTier(5601, 112031), 4); assert.equal(pctTier(5602, 112031), 3); assert.equal(pctTier(22406, 112031), 3);
  assert.equal(pctTier(22407, 112031), 2); assert.equal(pctTier(56015, 112031), 2); assert.equal(pctTier(56016, 112031), 1);
  assert.equal(pctTier(null, 100), 0); assert.equal(pctTier(3, 0), 0);
  assert.match(css, /html\.cc \.tv1\{color:#9d9d9d\}html\.cc \.tv2\{color:#5fd35f\}html\.cc \.tv3\{color:#5AA0FF\}html\.cc \.tv4\{color:#b464f0\}html\.cc \.tv5\{color:#ff8000\}/);
});

test('pour tous : couleur et retrait du mot de la classe sous html.cc, posée dès le démarrage et après /me pour chaque visiteur ; sans icône dans le nom', () => {
  assert.ok(!/cc-ic/.test(css) && !/cc-ic/.test(app), 'pas d’icône de classe dans le nom (user : « la couleur suffit »)');
  assert.match(css, /\n\.ccn\{display:contents\}/);
  assert.match(css, /\nhtml\.cc \.ccn\{color:var\(--cc,inherit\)\}\nhtml\.cc \.ccw\{display:none\}/);
  assert.match(css, /html\.cc \.row \.tot\{text-align:right\}/);
  for (const sel of ['.ccw', '.tv1', '.tv5']) assert.ok(!new RegExp(`(^|[},\\s])\\${sel}\\s*\\{`).test(css.replace(/html\.cc [^{]+\{/g, '')), `${sel} hors de html.cc`);
  assert.match(app, /document\.documentElement\.classList\.add\('cc'\);/);
  assert.ok(!/classList\.toggle\('cc'/.test(app), 'plus réservé aux admins');
  assert.match(html, /try \{ document\.documentElement\.classList\.add\('cc'\); if \(localStorage\.getItem\('dropAdm'\) === '1'\) document\.documentElement\.classList\.add\('lx'\); \}/);
});

test('partout où un personnage apparaît : nom coloré (nmC) dans le classement, le podium, la fiche, les guildes, le LFG, la recherche et le fil en direct', () => {
  for (const s of ['<b>${nmC(p)}</b>${plus(p, (state.dw ? g7 : g1)', '${avatar(x.p)}<b>${nmC(x.p)}</b><small>${who(x.p)}</small>', '<h2>${nmC(p)}</h2>',
    "'inherit'}\">${nmC(p)}</b>", "'inherit'}\">${nmC(x.p)}</b>", '<span><b>${p ? nmC(p) : esc(', 'data-key="${esc(pkey(p))}">${nmC(p)}<small>',
    "t('lvUp', { n: nmC(p),", "t('lvFound', { n: nmC(p),", "t('lvRun', { n: nmC(p),", '${avatar(r.p)}<span><b>${nmC(r.p)}</b>'])
    assert.ok(app.includes(s), s);
  assert.match(app, /const who = p => `\$\{ccw\(p\)\}\$\{p\.level\}/);
  assert.ok(app.includes('tierV(r, j.total, showVal(sk, v, p, decD.get(pkey(p))))') && app.includes('tierV(x.r, j.total, showVal(sk, x.v, x.p'));
  assert.ok(app.includes("kpi(tierV(R.score.r, R.score.of, SCORE_SK.show(R.score.v)), t('scoreT')"));
});

test('page guilde : les données de démo (localhost, ?demo=rg) portent le badge « Maquette »', () => {
  assert.ok(app.includes("${DEMO === 'rg' ? ` <span class=\"adm-b rg-demo\">${t('rgDemo')}</span>` : ''}</h2>"));
  assert.match(app, /rgDemo: \['Mockup', 'Maquette'\]/);
  assert.match(app, /const DEMO = location\.hostname === 'localhost' \?/);   // jamais en production
});

test('raids : ouverture par raid, le contrat serveur rg6 (raids[i].opensAt / open) l’emporte sur l’horaire en dur', () => {
  const src = app.slice(app.indexOf('const RAID_AT = '), app.indexOf('const roIn = '));
  const raidShut = new Function('RAID_OPEN', src + '; return raidShut;')(1796857200e3);
  const now = Date.now(), soon = Math.floor(now / 1e3) + 3600, past = Math.floor(now / 1e3) - 3600;
  assert.equal(raidShut({ id: 'barrow', opensAt: past }), false);          // serveur : déjà ouvert
  assert.equal(raidShut({ id: 'barrow', opensAt: soon }), true);           // serveur : pas encore
  assert.equal(raidShut({ id: 'barrow', open: true, opensAt: soon }), false);   // open:true par raid gagne
  assert.equal(raidShut({ id: 'zzz' }), false);                            // raid inconnu, sans champ : ouvert
  assert.equal(raidShut({ id: 'barrow' }), now < 1796857200e3);           // sans champ : horaire en dur (09/12 23:00 UTC, les 3 raids)
});

test('noms longs jamais coupés en plein mot sur les raids, la page guilde et la carte Raids de l’accueil (« … » sur une ligne)', () => {

  assert.ok(css.includes(':is(#raids-panel,#rguild-panel,#hraid) *{overflow-wrap:normal!important;word-break:normal!important;hyphens:manual!important}'));
  assert.ok(css.includes('.rb-gw b,.rb-pod b,.rb-gl b,.rg-top h1,.rb-pod b>a,.rb-gl b>a{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}'));
  assert.ok(app.includes('<div class="rb-gw"><b title="${esc(f.guild || \'\')}">'));
});
