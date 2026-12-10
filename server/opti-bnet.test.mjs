// 10/12 (audit serveur, GO du CHEF) : débit de la file unique, reprise douce réservée aux refus, 5xx d'un même personnage, bruit admin
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { schedGap, SCHED_MAX, SCHED_429_MS, makeBreaker, GUARD, TIER, laneRates, HOUR_MAX } from './crawl-lib.mjs';
import { autopilotToAlerts } from './admin-alerts.mjs';
import { bucketOf } from './ratelimit.mjs';
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');

test('file unique : moyenne au palier (aléa centré), jamais au-dessus de 32 000 / h', () => {
  const mean = (rate, tier) => (schedGap(rate, tier, () => 0) + schedGap(rate, tier, () => 1)) / 2;
  assert.equal(Math.round(1000 / mean(8.33, 9) * 100) / 100, 8.33, 'palier 9 : 8,33 / s en moyenne (avant : 5,8)');
  assert.ok(1000 / mean(50, 9) <= SCHED_MAX + 0.01, 'réglage trop haut : borné à SCHED_MAX');
  assert.ok(SCHED_MAX * 3600 <= HOUR_MAX, '≤ 32 000 / h');
  assert.equal(Math.round(1000 / mean(50, 7)), 7, 'palier 7 : 7 / s');
  assert.equal(schedGap(0, 9), Infinity, 'en pause : aucun appel');
  assert.equal(schedGap(8, 9, () => 0.5), 125, 'milieu de l’aléa = 1 / rythme'); assert.equal(schedGap(9, 9, () => 0.5), 113, 'palier 9 borné à 32 000 / h (8,89 / s)');
  const r = laneRates(5, 2 * 5 / 5, true, 9); assert.ok(r.main + r.disc > GUARD.PER_SEC, 'les voies dépassent 7 / s au palier 9');
  assert.equal(SCHED_429_MS, 3600e3);
});
test('file unique : retour à l’ancien rythme après un 429 récent, manuel inchangé', () => {
  const c = src('./crawl.mjs');
  assert.match(c, /SCHED_ON && !manual && Date\.now\(\) - last429 > SCHED_429_MS \? schedGap\(r, fallback\.active \? GUARD\.PER_SEC : tier\.level\) : paceGap\(/);
});
test('disjoncteur : blizz vrai seulement si la série contient 403 / 429 / 5xx', () => {
  const b = makeBreaker();
  b.fail(0); b.fail(0); b.fail(0); assert.equal(b.blizz, false, 'délais dépassés seuls');
  b.ok(); b.fail(0); b.fail(500); b.fail(0); assert.equal(b.blizz, true, '5xx dans la série');
  b.ok(); b.fail(0); assert.equal(b.blizz, false, 'nouvelle série : remis à faux');
  b.ok(); b.fail(429); assert.equal(b.blizz, true);
});
test('reprise : pas de reprise douce après des délais dépassés seuls ; « Blizzard lent » si le fil n’a pas gelé', () => {
  const c = src('./crawl.mjs');
  assert.match(c, /if \(!brk\.blizz\) \{ recovery = null; decide\('reprise'/);
  assert.match(c, /const local = !refus && gwRecent\(now\) && frozeRecently\(now\);/);
  assert.match(c, /decide\(local \? 'échec local' : 'Blizzard lent'/);
});
test('5xx : même personnage que le précédent 5xx de la série → disjoncteur non compté', () => {
  const c = src('./crawl.mjs');
  assert.match(c, /if \(!net && brk\.fails > 0 && who === last5xx\)/);
});
test('admin : « Blizzard lent » rangé avec les pauses réseau', () => {
  const infos = []; const alerts = { info: (t, r) => infos.push(t), open: () => null, close: () => null };
  autopilotToAlerts({ action: 'Blizzard lent', reason: 'x' }, alerts); assert.deepEqual(infos, ['netpause']);
});
test('admin : /config/env.js en compartiment fréquent ; mode d’adresse noté seulement s’il change', () => {
  assert.equal(bucketOf('/config/env.js').bucket, 'f');
  assert.match(src('./server.mjs'), /if \(prev !== m\.mode\) \{ ERRORS\.record\('warn', 'http', msg\)/);
});
test('statut : guard.perSec = plafond réel (palier borné à SCHED_MAX), limite Blizzard en référence', async () => {
  const { BLIZZARD_LIMIT } = await import('./crawl-lib.mjs');
  assert.deepEqual(BLIZZARD_LIMIT, { PER_SEC: 100, HOUR: 36000 });
  assert.match(src('./crawl.mjs'), /guard: \{ perSec: SCHED_ON && !fallback\.active && Date\.now\(\) - last429 > SCHED_429_MS \? Math\.round\(Math\.min\(Math\.max\(GUARD\.PER_SEC, tier\.level\), SCHED_MAX\) \* 100\) \/ 100 : GUARD\.PER_SEC, perSecLegacy: GUARD\.PER_SEC, blizzardPerSec: BLIZZARD_LIMIT\.PER_SEC, blizzardHour: BLIZZARD_LIMIT\.HOUR,/);
});
test('plafond du jour : 720 000 (30 000 / h × 24, 83 % des 864 000 / jour de Blizzard), réglage borné pareil', async () => {
  const { GUARD, dayCapOf } = await import('./crawl-lib.mjs');
  const { SETTINGS_RANGE } = await import('./lib.mjs');
  assert.equal(GUARD.DAY, 720000); assert.equal(dayCapOf(10 ** 7), 720000); assert.deepEqual(SETTINGS_RANGE.dayCap, [0, 720000]);
  assert.ok(GUARD.DAY <= 36000 * 24 * 0.85);
});
