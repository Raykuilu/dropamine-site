// /now/ : actualité des raids en texte statique (scripts/now-pages.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nowState, nowLines, nowPage, writeNow, NOW_PATH, NOW_TXT } from './now-pages.mjs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const RAIDS = [{ id: 'ony', order: 1, name: { en: "Onyxia's Lair", fr: "Repaire d'Onyxia" }, bosses: [{ e: 1, name: { en: 'Onyxia', fr: 'Onyxia' } }] },
  { id: 'barrow', order: 2, name: { en: 'Barrow Deeps', fr: 'Barrow Deeps' }, bosses: [{ e: 10, name: { en: 'Khalith', fr: 'Khalith' } }, { e: 11, name: { en: 'Umbrinoth', fr: 'Umbrinoth' } }, { e: 12, name: { en: 'Gorvash', fr: 'Gorvash' } }] },
  { id: 'hyjal', order: 3, name: { en: 'Hyjal Summit', fr: "Sommet d'Hyjal" }, bosses: [{ e: 20, name: { en: 'Rage Winterchill', fr: 'Rage Froidhiver' } }, { e: 21, name: { en: 'Archimonde', fr: 'Archimonde' } }] },
  { id: 'other', order: 9, name: { en: 'Other', fr: 'Autre' }, bosses: [{ e: 99, name: { en: 'X', fr: 'X' } }] }];
const AT = 1797400000;
const eu = { at: AT, raids: RAIDS, firsts: [{ e: 1, guild: 'Hanterbart', t: AT - 9 * 86400 }, { e: 20, guild: 'Numen', t: AT - 5 * 3600 }, { e: 21, guild: 'Numen', t: AT - 3 * 3600 }, { e: 99, guild: 'Nope', t: AT - 60 }, { e: 10, guild: 'Rename', t: AT - 40 * 60 }],
  guilds: [{ guild: 'Late', killed: [20, 21], last: AT - 100 }, { guild: 'Numen', killed: [20, 21, 10], last: AT - 3 * 3600 }, { guild: 'Rename', killed: [10, 11], last: AT - 50 }] };
const us = { at: AT - 30, raids: RAIDS, firsts: [{ e: 11, guild: 'Eternal', t: AT - 2 * 3600 - 10 }, { e: 12, guild: 'Eternal', t: AT - 7200 + 5 }], guilds: [{ guild: 'Eternal', killed: [10, 11, 12], last: AT - 7200 }] };
const row = (c, s, reg, avg, x = {}) => ({ class: c, spec: s, role: 'dps', region: reg, avg, n: 100, low: false, ...x });
const dps = { raid: 'hyjal', at: new Date((AT - 600) * 1000).toISOString(), rows: [row('Rogue', 'Subtlety', 'EU', 1000), row('Rogue', 'Subtlety', 'US', 980),
  row('Warrior', 'Fury', 'EU', 1100), row('Warrior', 'Fury', 'US', 800), row('Priest', 'Holy', 'EU', 5000, { role: 'heal' }), row('Mage', 'Fire', 'EU', 4000, { low: true }), row('Hunter', 'BeastMastery', 'US', 3000, { n: 0 })] };

test('/now/ : 5 derniers premiers kills, course de chaque raid à plusieurs boss, spé en tête au DPS', () => {
  const st = nowState(eu, us, dps);
  assert.deepEqual(st.firsts.map(f => [f.guild, f.reg]), [['Rename', 'eu'], ['Eternal', 'us'], ['Eternal', 'us'], ['Numen', 'eu'], ['Numen', 'eu']], 'récents d’abord, 5 au plus, boss hors raid ignorés');
  assert.deepEqual(st.race.map(r => r.id), ['barrow', 'hyjal'], 'Onyxia (1 boss) et « other » hors course');
  assert.deepEqual(st.race[1].lead, { eu: { guild: 'Numen', n: 2 }, us: null }, 'à égalité, la guilde arrivée la première');
  assert.deepEqual(st.race[0].lead, { eu: { guild: 'Rename', n: 2 }, us: { guild: 'Eternal', n: 3 } });
  assert.equal(st.top.spec, 'Subtlety', 'EU et US à poids égal (990 contre 950), soins, petits échantillons et n=0 exclus');
  assert.equal(st.at, AT);
  const en = nowLines(st, 'en', app), fr = nowLines(st, 'fr', app);
  assert.equal(en.firsts[0], 'Rename got the first Khalith kill in Europe, 40 minutes ago.');
  assert.equal(en.firsts[1], 'Eternal got the first Gorvash kill in the US, 1 hour ago.');
  assert.equal(en.firsts[2], 'Eternal got the first Umbrinoth kill in the US, 2 hours ago.');
  assert.equal(fr.firsts[3], 'Numen a fait le premier kill de Archimonde en Europe, il y a 3 heures.');
  assert.deepEqual(en.race[0].lines, ['In Europe, Rename leads with 2 of 3 bosses.', 'In the US, Eternal cleared all 3 bosses first.']);
  assert.deepEqual(fr.race[1], { name: "Sommet d'Hyjal", lines: ['En Europe, Numen a tué les 2 boss en premier.', 'En Amérique du Nord, aucune guilde n’a encore de kill.'] });
  assert.equal(en.top, 'The top DPS spec on Hyjal Summit is Subtlety Rogue, at 990 damage per second on average in the top 100.');
  assert.equal(fr.top, "La meilleure spé DPS du Sommet d'Hyjal est Voleur finesse, avec 990 dégâts par seconde en moyenne dans le top 100.", 'noms français du site');
  assert.equal(en.at, `Data from ${new Date(AT * 1000).toISOString().slice(11, 16)} UTC.`);
});

test('/now/ : balises, texte lisible sans JavaScript, première phrase en description, rien d’admin', () => {
  const st = nowState(eu, us, dps);
  for (const lang of ['en', 'fr']) {
    const h = nowPage(lang, st, app), L = nowLines(st, lang, app);
    assert.ok(h.includes(`<title>${NOW_TXT[lang].title}</title>`));
    assert.ok(h.includes(`<meta name="description" content="${L.firsts[0]}">`), 'description = première phrase');
    assert.ok(h.includes(`<link rel="canonical" href="https://dropamine.app${NOW_PATH[lang]}">`));
    const main = h.slice(h.indexOf('<main'), h.indexOf('</main>'));
    assert.doesNotMatch(main, /<script|data-admin|cadeau|gift/i);
    for (const p of [...L.firsts, ...L.race.flatMap(r => r.lines), L.top]) assert.ok(main.includes(`<p>${p}</p>`), p);
    assert.ok(main.includes(`${L.at}</p>`));
  }
  assert.equal(NOW_TXT.en.title, 'Dropamine now — WoW Forever raid news');
  assert.deepEqual(NOW_PATH, { en: '/now/', fr: '/now/fr/' });
  // pas de nom de joueur possible : seules les guildes de /hs/raids et la classe/spé de /hs/dps sont lues
  const src = readFileSync(new URL('./now-pages.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.chars\b|\.gifts\b|\.player\b|Bnet/);
});

test('/now/ : sources vides ou en panne → sections omises, jamais de page blanche', () => {
  const only = nowState(null, null, dps);
  assert.deepEqual([only.firsts, only.race, only.top], [[], [], null], 'pas de raids connus : pas de spé non plus (nom du raid inconnu)');
  const noDps = nowState(eu, null, { rows: [] });
  assert.equal(noDps.top, null); assert.ok(noDps.race.every(r => !('us' in r.lead)), 'US muette : seulement l’Europe');
  const h = nowPage('en', nowState(eu, us, { rows: [row('Mage', 'Fire', 'EU', 1, { low: true })] }), app);
  assert.doesNotMatch(h, /Top DPS/);
  for (const lang of ['en', 'fr']) {
    const e = nowPage(lang, nowState(null, { raids: 'x' }, 'x'), app);
    assert.ok(e.includes(`<p>${NOW_TXT[lang].none}</p>`) && e.includes(`content="${NOW_TXT[lang].none}"`), lang);
  }
});

test('/now/ : écrite au relevé avec les guides, dans le plan du site, hors du menu', async () => {
  const d = mkdtempSync(join(tmpdir(), 'now-'));
  try {
    const urls = await writeNow(d, { fetchFn: async () => { throw new Error('ko'); }, now: Date.parse('2026-12-16T08:00:00Z') });
    assert.deepEqual(urls, [{ loc: 'https://dropamine.app/now/', lastmod: '2026-12-16' }, { loc: 'https://dropamine.app/now/fr/', lastmod: '2026-12-16' }]);
    assert.ok(readFileSync(join(d, 'site/now/index.html'), 'utf8').includes(NOW_TXT.en.none));
    assert.ok(readFileSync(join(d, 'site/now/fr/index.html'), 'utf8').includes('lang="fr"'));
    const J = { '/hs/raids?r=eu': eu, '/hs/raids?r=us': us, '/hs/dps?zone=hyjal': dps };
    await writeNow(d, { fetchFn: async u => ({ ok: true, json: async () => J[u.replace('https://api.dropamine.app', '')] }) });
    assert.match(readFileSync(join(d, 'site/now/index.html'), 'utf8'), /Subtlety Rogue/);
  } finally { rmSync(d, { recursive: true, force: true }); }
  const g = readFileSync(new URL('./guides-pages.mjs', import.meta.url), 'utf8');
  assert.match(g, /now = await writeNow\(root\);[\s\S]*\.\.\.noel, \.\.\.now\];/);
  assert.match(readFileSync(new URL('../.gitignore', import.meta.url), 'utf8'), /^site\/now\/$/m);
  for (const f of ['../site/app.js', '../site/index.html', './site-chrome.mjs']) assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /["'(]\/now\//, `${f} : pas dans le menu`);
});
