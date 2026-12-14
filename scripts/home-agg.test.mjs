// Accueil allégé : avec les seuls joueurs gardés et les agrégats de la mise à jour, l'accueil montre exactement ce qu'il
// montrait avec toute la sélection (podiums, frise, champions passés, défi commun, effectifs, rangs, guildes qui montent).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeIndex, homePlayer, indexPlayer } from './build.mjs';
import { siteWeek, inCombo, HOME_RS } from './home-agg.mjs';

// 600 joueurs inventés, deux régions, quatre types, 4 semaines de relevés avec des gains variés (graine fixe)
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
const day = i => new Date(Date.UTC(2026, 10, 3 + i)).toISOString().slice(0, 10);
const players = Array.from({ length: 600 }, (_, i) => {
  let l = 10 + rnd(50), p = 50 + rnd(250), hk = rnd(500);
  const history = []; for (let d = 0; d < 28; d += 1 + rnd(3)) { if (rnd(3)) { l = Math.min(60, l + rnd(2)); p = Math.min(300, p + rnd(9)); hk += rnd(40); }
    history.push({ d: day(d), t: l + p, s: { l, p171: p }, hk }); }
  return { key: `${i % 5 ? 'eu' : 'us'}/p-${i}`, region: i % 5 ? 'eu' : 'us', slug: `p-${i}`, name: 'P' + i, total: l + p, level: l, rulesetId: [1, 2, 3, 15][i % 4],
    preview: i % 50 !== 0, guild: { slug: 'g' + (i % 17), name: 'G' + (i % 17) }, professions: [{ id: 171, skill: p }], defense: 5 * l, history,
    loots: rnd(9) ? [] : [[100 + i, day(20 + rnd(8))]] };
});

test('accueil allégé : mêmes podiums, frise, champions et agrégats qu\'avec toute la sélection', () => {
  const { WEEK } = siteWeek(), h = homeIndex(players, new Date(Date.UTC(2026, 10, 30)).toISOString());
  assert.ok(h.players.length < players.length, `allégé (${h.players.length} sur ${players.length})`);
  const k = r => r?.p ? `${r.p.key}:${r.v}` : '-';
  let n = 0;
  for (const region of ['eu', 'us']) for (const rs of HOME_RS) {
    const A = h.week[`${region}|${rs}`]; if (!A) continue; n++;
    // l'accueil d'avant : toute la sélection, telle que home.json l'envoyait (index allégé, historique nettoyé)
    const full = players.map(p => homePlayer(indexPlayer(p))).filter(inCombo(region, rs)), slim = h.players.filter(inCombo(region, rs));
    const bf = WEEK.board(full, A.m, A.last), bs = WEEK.board(slim, A.m, A.last, A.skill);
    const sig = b => JSON.stringify([b.skiller.map(x => x.slice(0, 3).map(k)), b.hunter.slice(0, 3).map(k), b.skillTop.slice(0, 3).map(k), b.fighter.slice(0, 3).map(k), b.days.map(d => d.top.slice(0, 3).map(k))]);
    assert.equal(sig(bs), sig(bf), `${region}|${rs} : podiums et frise`);
    const psig = l => JSON.stringify(l.map(w => [w.num, w.skiller.map(x => k(x[0])), k(w.hunter[0]), k(w.skillTop[0]), k(w.fighter[0])]));
    assert.equal(psig(WEEK.past(slim, A.m, 3, A.pastSkills)), psig(WEEK.past(full, A.m)), `${region}|${rs} : champions passés`);
    assert.deepEqual([A.skill, A.common, A.lastCommon, A.goal, A.active, A.helpers, A.hunters, A.commonToday, A.n],
      [bf.skill, bf.common, bf.lastCommon, bf.goal, bf.active, bf.helpers, bf.hunters, bf.commonToday, bf.skiller.map(x => x.length)], `${region}|${rs} : agrégats`);
    for (const r of bf.rows) if (!r.p.preview) assert.ok(r.p.key in A.pos, `${region}|${rs} : rang de l'inscrit ${r.p.key}`);
    assert.ok(Array.isArray(h.rising[`${region}|${rs}`]));
  }
  assert.ok(n >= 8, `${n} combinaisons`);
});

// semaines passées de la frise : DATA.week[…].days et week.who donnent, jour par jour, ce que la semaine montrait ce jour-là (gain, niveau, durée)
import vm from 'node:vm'; import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
test('semaines passées : le site montre le vrai top 3 de chaque jour, avec la même durée (« en n jours »)', () => {
  const { WEEK } = siteWeek(), h = homeIndex(players.map(p => ({ ...p, avatar: `https://render.worldofwarcraft.com/forever-eu/character/1/${p.slug.slice(2)}-avatar.jpg` })), new Date(Date.UTC(2026, 10, 30)).toISOString());
  const DATA = h, src = APP.slice(APP.indexOf('const WK_BACK = 3;'), APP.indexOf('const wkRange = '));
  const { wkPast, wkBack } = vm.runInNewContext(src + '\n({ wkPast, wkBack })', { WEEK, DATA });
  let days = 0, spans = 0;
  for (const region of ['eu', 'us']) for (const rs of HOME_RS) {
    const A = h.week[`${region}|${rs}`], full = players.map(p => homePlayer(indexPlayer(p))).filter(inCombo(region, rs));
    assert.equal(wkBack(A, A.m), 3); let m = A.m;
    for (let i = 0; i < 3; i++) { m = WEEK.prev(m); const sol = WEEK.board(full, m, A.last).days, got = wkPast(A, m);
      got.forEach((d, j) => { assert.equal(d.d, sol[j].d); days++;
        const sig = (t, lv) => JSON.stringify(t.slice(0, 3).map(r => { if (r.g.span > 1) spans++; return [r.p.key, r.p.name, r.v, Math.max(1, r.g.span), lv(r)]; }));
        assert.equal(sig(d.top, r => r.p.level), sig(sol[j].top, r => r.p.history.find(x => x.d === d.d).s.l), `${region}|${rs} ${d.d}`);
        for (const r of d.top) assert.match(r.p.avatar, /^https:\/\/render\.worldofwarcraft\.com\/forever-eu\/character\/1\/\d+-avatar\.jpg$/); }); }
  }
  assert.ok(days === 210 && spans > 0, `${days} jours, ${spans} durées`);
  assert.equal(wkBack({}, '2026-11-23'), 0, 'données d\'avant cette version : flèches éteintes');
});
test('semaines passées : flèches, dates et résumé du lundi et du mardi dans le bloc, textes en 7 langues', () => {
  const r = APP.slice(APP.indexOf('function renderWeekNow(box) {'), APP.indexOf("document.addEventListener('click', e => {\n  const c = e.target.closest('[data-wb]')"));
  assert.match(r, /data-wo="1"[^>]*\$\{WO >= back \? ' disabled' : ''\}/); assert.match(r, /data-wo="-1"[^>]*\$\{WO \? '' : ' disabled'\}/);
  assert.match(r, /b\.today <= WEEK\.days\(m\)\[1\]/); assert.match(r, /WEEK\.board\(players, m, last/);
  for (const l of ['de', 'es', 'it', 'pt', 'ru']) { const ui = JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui; for (const k of ['wkPrevW', 'wkNextW', 'wkLastW', 'wkSeeW']) assert.ok(ui[k], l + ' ' + k); }
});
