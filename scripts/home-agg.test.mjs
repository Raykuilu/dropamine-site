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
