// Deux voies du relevé et frein adaptatif (30/11) : simulation minute par minute avec fenêtres glissantes d'une heure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GUARD, HOUR_CAP, HOUR_MAX, BRAKE, brakeStep, laneRates, budgetAllows, dayCapOf } from './crawl-lib.mjs';

test('deux voies : 5 + 2 par défaut, jamais plus de 7 / s au total', () => {
  assert.deepEqual(laneRates(5, 2), { main: 5, disc: 2 });
  assert.deepEqual(laneRates(5, 3), { main: 5, disc: 2 }, 'la découverte prend ce qui reste sous 7 / s');
  assert.deepEqual(laneRates(9, 9), { main: 5, disc: 2 });
  assert.deepEqual(laneRates(2, 3), { main: 2, disc: 3 });
  assert.deepEqual(laneRates(5, 0), { main: 5, disc: 0 }, 'discoveryRate 0 : voie coupée');
  assert.deepEqual(laneRates(0, 2), { main: 0, disc: 2 });
  for (let m = 0; m <= 9; m += 0.5) for (let d = 0; d <= 4; d += 0.5) { const r = laneRates(m, d); assert.ok(r.main + r.disc <= GUARD.PER_SEC + 1e-9); }
});

test('plafond par jour : réglable, 600 000 au plus', () => {
  assert.equal(dayCapOf(undefined), 600000); assert.equal(dayCapOf(200000), 200000); assert.equal(dayCapOf(10 ** 7), 600000); assert.equal(dayCapOf(-1), 600000);
});

// simulation : manual(minute) = appels manuels tentés dans la minute ; le relevé fait facteur × nominal × 60 appels par minute,
// sous ses propres plafonds (HOUR_CAP pour le fond, garde dure pour tout)
function simulate(manualAt, minutes, nominal = 7) {
  const bgM = [], manM = [], out = [];
  let st = { factor: 1, hard: false };
  const lastHour = arr => arr.slice(-60).reduce((a, b) => a + b, 0);
  for (let t = 0; t < minutes; t++) {
    const total = lastHour(bgM) + lastHour(manM);
    // manuel : refusé au-delà de la garde dure
    const want = manualAt(t), man = Math.max(0, Math.min(want, GUARD.HARD - total));
    let bg = 0;
    if (!st.hard) bg = Math.max(0, Math.min(Math.round(st.factor * nominal * 60), HOUR_CAP - lastHour(bgM), GUARD.HARD - total - man));
    if (budgetAllows({ hour: total + man, bg: lastHour(bgM), day: 0, hard: st.hard })) bg = 0;
    bgM.push(bg); manM.push(man);
    st = brakeStep(st, { manualHour: lastHour(manM), manual15: manM.slice(-15).reduce((a, b) => a + b, 0), total: lastHour(bgM) + lastHour(manM), nominal });
    out.push({ t, bgHour: lastHour(bgM), manHour: lastHour(manM), total: lastHour(bgM) + lastHour(manM), factor: st.factor, hard: st.hard, level: st.level });
  }
  return out;
}

test('sans manuel : relevé sous 24 000 / h, total sous 25 000 / h', () => {
  const r = simulate(() => 0, 240);
  for (const x of r) { assert.ok(x.bgHour <= HOUR_CAP, `fond ${x.bgHour}`); assert.ok(x.total <= HOUR_MAX, `total ${x.total}`); }
  assert.ok(r.at(-1).bgHour > 22000, 'le relevé utilise son budget');
});

test('manuel à 10 000 / h : le relevé descend en douceur vers 10 000 / h (réserve 0,5 × manuel), total vers 20 000, loin de 30 000', () => {
  const r = simulate(t => (t < 120 ? 0 : 10000 / 60), 360);
  const after = r.slice(240);
  for (const x of r) assert.ok(x.total <= GUARD.HARD, `total ${x.total}`);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].factor >= r[i - 1].factor * BRAKE.DOWN - 1e-9 || r[i].hard, 'au plus −25 % par minute');
  const expected = HOUR_MAX - 10000 - 0.5 * 10000;   // 25 000 − manuel − réserve = 10 000
  for (const x of after) { assert.ok(Math.abs(x.bgHour - expected) < 600, `relevé vers 10 000 / h (${x.bgHour})`); assert.ok(x.total < 21000 && x.total > 19000, `total ${x.total}`); }
  assert.ok(after.every(x => x.level > 50 && x.level < 65), 'frein vers 60 %');
});

test('manuel en forte hausse : le total ne dépasse jamais 30 000 / h, relevé à 0 en garde dure, reprise sous 28 000', () => {
  const r = simulate(t => (t < 60 ? 0 : t < 180 ? 40000 / 60 : 0), 480);
  for (const x of r) assert.ok(x.total <= GUARD.HARD, `total ${x.total} à la minute ${x.t}`);
  const sat = r.slice(150, 180);
  assert.ok(sat.every(x => x.total > 29000), 'saturé contre la garde dure');
  assert.ok(sat.every(x => x.bgHour <= BRAKE.FLOOR * 3600 + 100), 'relevé au plus au plancher, le manuel passe d’abord');
  for (let i = 181; i < r.length; i++) assert.ok(r[i].factor <= Math.max(r[i - 1].factor * BRAKE.UP, r[i - 1].factor + BRAKE.UP_MIN) + 1e-3, 'remontée d’au plus +10 % par minute');
  assert.ok(r.at(-1).bgHour > 15000, 'le relevé est reparti');
});

test('le manuel retombe : le relevé remonte progressivement, sans à-coup', () => {
  const r = simulate(t => (t >= 60 && t < 120 ? 10000 / 60 : 0), 400);
  const low = r[119].factor, later = r[300].factor;
  assert.ok(low < 0.45 && later > 0.9, `remonte (${low} → ${later})`);
  for (let i = 120; i < r.length; i++) assert.ok(r[i].factor - r[i - 1].factor <= Math.max(r[i - 1].factor * (BRAKE.UP - 1), BRAKE.UP_MIN) + 1e-3, 'arrondi au millième');
});

test('frein : niveau, réserve et raison', () => {
  const a = brakeStep(null, { manualHour: 0, manual15: 0, total: 0, nominal: 7 });
  assert.equal(a.reserve, BRAKE.RESERVE_MIN); assert.equal(a.budget, HOUR_MAX - BRAKE.RESERVE_MIN);
  const b = brakeStep({ factor: 1 }, { manualHour: 6000, manual15: 1500, total: 20000, nominal: 7 });
  assert.equal(b.reserve, 3000); assert.equal(b.budget, 16000); assert.ok(b.level > 0 && b.reason.includes('manuel'));
  const c = brakeStep({ factor: 0.5 }, { manualHour: 31000, manual15: 0, total: 31000, nominal: 7 });
  assert.equal(c.hard, true); assert.equal(c.factor, 0); assert.equal(c.level, 100); assert.match(c.reason, /garde dure/);
  assert.equal(brakeStep(c, { manualHour: 20000, manual15: 0, total: 29000, nominal: 7 }).hard, true, 'reste en garde dure au-dessus de 28 000');
  const e = brakeStep(c, { manualHour: 20000, manual15: 0, total: 27900, nominal: 7 });
  assert.equal(e.hard, false); assert.ok(e.factor <= BRAKE.FLOOR / 7 + BRAKE.UP_MIN + 1e-9, 'reprise progressive depuis le plancher');
  const d = brakeStep({ factor: 1 }, { manualHour: 0, manual15: 0, total: 0, nominal: 0 });
  assert.equal(d.level, 0, 'relevé en pause : pas de frein affiché');
});
