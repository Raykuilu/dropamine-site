// SEO (04/12, user : « faut monter notre site sur Google ») : une description propre à chaque vue et à chaque classement par
// compétence, 140 à 160 signes, en anglais et en français ; la région dans le titre et la description des vues US.
// La fonction seoMeta est prise telle quelle dans site/app.js (bloc « SEO : début » … « SEO : fin »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'app.js'), 'utf8');
const B = app.indexOf('// ---- SEO : début'), E = app.indexOf('// ---- SEO : fin');
const { seoMeta, SEO_NOREGION } = new Function(app.slice(B, E) + 'return { seoMeta, SEO_NOREGION };')();
// littéral JS (tableau ou objet) qui commence à « at », lu jusqu'à sa fermeture
const lit = at => { const o = app[at], c = o === '[' ? ']' : '}'; let d = 0, q = null;
  for (let j = at; j < app.length; j++) { const ch = app[j];
    if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') q = ch; else if (ch === o) d++; else if (ch === c && !--d) return new Function('return ' + app.slice(at, j + 1))(); } };
const obj = name => lit(app.indexOf('{', app.indexOf(`\nconst ${name} = `)));
const i18n = k => { const m = new RegExp(`[\\s{,]'?${k}'?: \\[`).exec(app); assert.ok(m, k); return lit(m.index + m[0].length - 1); };
const WPN = obj('WPN'), PROF = obj('PROF');
const list = src => src.match(/'([^']+)'/g).map(x => x.slice(1, -1));
const STAT_KEYS = list(app.match(/\nconst STAT_KEYS = \[([^\]]+)\]/)[1]);
// toutes les compétences de SKILLS (score compris), avec leur groupe et leur nom dans les deux langues
const SK = [{ id: 'score', l: i18n('scoreT') }, { id: 'total', l: i18n('total') }, { id: 'level', group: 'lvl', l: i18n('level') },
  ...Object.keys(WPN).map(id => ({ id: 'w' + id, group: 'wpn', l: WPN[id] })), { id: 'defense', group: 'wpn', l: i18n('defense') },
  ...Object.keys(PROF).map(id => ({ id: 'p' + id, group: 'prf', l: PROF[id] })),
  ...[['hk', 'hk'], ['kd', 'kd'], ['duels', 'duelsWonT'], ['hpk', 'hpkT'], ['pvprank', 'pvpRank']].map(([id, k]) => ({ id, group: 'pvp', l: i18n(k) })),
  ...STAT_KEYS.map(k => ({ id: k, group: 'stat', l: i18n(k) })),
  ...[['clog', 'dbLog'], ['ach', 'dbAch'], ['played', 'played'], ['rsession', 'recSession'], ['rday', 'recDay'], ['rhour', 'recHour'], ['rcombo', 'recCombo']].map(([id, k]) => ({ id, group: 'book', l: i18n(k) }))];
const VIEWS = ['home', 'guilds', 'raids', 'runs', 'news', 'get', 'join', 'privacy', 'about', 'app', 'noel'];
// une entrée par adresse canonique (les vues sans région n'en ont qu'une) et par langue
const pages = [];
for (const li of [0, 1]) for (const R of ['EU', 'US']) {
  for (const v of VIEWS) if (R === 'EU' || !SEO_NOREGION.includes(v)) pages.push({ k: `${v} ${R} ${li}`, R, v, ...seoMeta(v, R, null, li, 'Dropamine') });
  for (const sk of SK) pages.push({ k: `rank&s=${sk.id} ${R} ${li}`, R, v: 'rank', ...seoMeta('rank', R, { id: sk.id, group: sk.group, label: sk.l[li] }, li, 'Dropamine') });
}

test('chaque compétence du classement a sa page (SKILLS de app.js)', () => {
  const ids = [...app.slice(app.indexOf('\nconst SKILLS = ['), app.indexOf('\n];', app.indexOf('\nconst SKILLS = ['))).matchAll(/\{ id: '([^']+)'/g)].map(m => m[1]);
  for (const id of ids.filter(x => x.length > 1)) assert.ok(SK.some(s => s.id === id), id);
  assert.ok(SK.length >= 45, `${SK.length} compétences`);
});

test('descriptions de 140 à 160 signes, avec WoW Forever', () => {
  for (const p of pages) {
    assert.ok(p.desc.length >= 140 && p.desc.length <= 160, `${p.k} : ${p.desc.length} signes — ${p.desc}`);
    assert.match(p.desc, /WoW Forever/, p.k);
    assert.doesNotMatch(p.desc, /\{[rsl]\}/, p.k);
  }
});

test('deux vues n\'ont jamais la même description (ni le même titre de classement)', () => {
  const seen = new Map();
  for (const p of pages) { assert.ok(!seen.has(p.desc), `${p.k} = ${seen.get(p.desc)}`); seen.set(p.desc, p.k); }
  for (const li of ['0', '1']) { const titles = new Map();   // une langue à la fois (même adresse, langue choisie par le visiteur)
    for (const p of pages.filter(p => p.v === 'rank' && p.k.endsWith(' ' + li))) { assert.ok(!titles.has(p.title), `${p.k} = ${titles.get(p.title)}`); titles.set(p.title, p.k); } }
});

test('vues US : la région dans le titre et la description ; pages sans région : adresse sans &r=', () => {
  for (const p of pages.filter(p => p.R === 'US')) { assert.match(p.desc, /\bUS\b/, p.k); assert.match(p.title, /\bUS\b/, p.k); }
  assert.deepEqual(SEO_NOREGION, ['news', 'get', 'privacy', 'about', 'app', 'noel']);
  assert.match(app, /if \(state\.region !== 'eu' && !SEO_NOREGION\.includes\(state\.view\)\) q\.set\('r', state\.region\);/);
  assert.match(app, /const m = seoMeta\(state\.view === 'guild' \? 'guilds' : state\.view, r, sk, li,/);
});

test('mots recherchés présents dans l\'ensemble : hiscores, collection log / carnet de collection, addon', () => {
  const en = pages.filter(p => p.k.endsWith(' 0')).map(p => p.desc).join(' '), fr = pages.filter(p => p.k.endsWith(' 1')).map(p => p.desc).join(' ');
  for (const w of ['hiscores', 'collection log', 'addon']) assert.ok(en.includes(w), w);
  for (const w of ['hiscores', 'carnet de collection', 'addon']) assert.ok(fr.includes(w), w);
});
