// Compteur de cadeaux et lutins de Noël : faux personnages, ligne d'export réelle (contrat nl de l'addon 3.22.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applySettings, hsChecksum, parseHiscoresLine } from './lib.mjs';
import { capAt, makeNoel, NOEL, parseNl } from './noel.mjs';
import { entryOf, lineHash, makeUploadLine } from './upload.mjs';

const H = 3600e3, DAY = 24 * H, s = iso => Date.parse(iso) / 1000;
const ligne = (o = {}) => { const f = { n: 'Ray', l: 31, r: 'eu', g: '', d: 120, w: '43=100', p: '356=75', v: '3.22.2', t: s('2026-12-20T12:00:00Z'), lc: 'frFR', ...o }, x = Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join(';'); return `DROP:HS2:${x};c=${hsChecksum(x)}`; };
const perso = (n, i = 0) => ({ key: `eu/${n.toLowerCase()}-mox`, name: n, surname: 'Mox', classId: 1 + (i % 9), level: 31, region: 'eu' });
function monde(t = '2026-12-20T13:00:00Z') {
  const dir = mkdtempSync(join(tmpdir(), 'noel-')), W = { t: Date.parse(t), on: true, out: new Set(), gone: new Set(), calculs: 0, pendant: null };
  const mk = () => makeNoel({ file: join(dir, 'noel.db'), now: () => W.t, isOn: () => W.on, hidden: async () => W.out, warn() {},
    brief: async ks => { W.calculs++; assert.ok(ks.length <= NOEL.LOT); await W.pendant?.(); return ks.filter(k => !k.includes('inconnu')).map(k => ({ key: k, name: k.slice(3, 4).toUpperCase() + k.slice(4, -4), surname: 'Mox', cls: 5, gone: W.gone.has(k) ? 1 : 0 })); } });
  W.n = mk(); W.relance = () => { W.n.close(); W.n = mk(); };
  W.env = (nom, nl, o = {}, i) => { const p = parseHiscoresLine(ligne({ n: nom, nl, t: W.t / 1000, ...o })); assert.ok(!p.error, p.error); W.n.take(perso(nom, i), p); };
  W.vue = async () => (W.t += NOEL.TTL, (await W.n.view()).body); W.fin = () => { W.n.close(); rmSync(dir, { recursive: true, force: true }); };
  return W;
}
const essai = (nom, fn) => test(nom, async () => { const W = monde(); try { await fn(W); } finally { W.fin(); } });

test('champ nl : lu, absent ou illisible ; jamais écrit avec la ligne ni dans son empreinte', () => {
  assert.deepEqual(parseHiscoresLine(ligne({ nl: '7~5' })).noel, { g: 7, d: 5 }); assert.equal(parseHiscoresLine(ligne()).noel, undefined);
  for (const x of ['', 'a~b', '7', '-1~2', '7~5~1', '1.5~1']) assert.equal(parseNl(x), null, x);
  const a = parseHiscoresLine(ligne({ nl: '7~5' })), b = parseHiscoresLine(ligne()); assert.ok(!JSON.stringify(entryOf(a)).includes('noel')); assert.equal(lineHash(a), lineHash(b));
});
test('plafond : 5 par jour depuis l’ouverture, 100 au plus', () => {
  assert.equal(capAt(Date.parse('2026-12-14T12:00:00Z')), 10); assert.equal(capAt(Date.parse('2026-12-20T12:00:00Z')), 40); assert.equal(capAt(Date.parse('2027-01-05T00:00:00Z')), 100);
});
essai('total, donneurs, 10 premiers par joueurs différents ; renvoyé : compté une fois ; bornes', async W => {
  assert.deepEqual(await W.vue(), { open: true, gifts: 0, givers: 0, top: [], at: new Date(W.t).toISOString() });
  W.env('Ray', '7~5'); W.env('Ray', '7~5'); W.env('Ray', '8~6'); W.env('Tao', '9~2'); W.env('Zero', '0~0'); W.env('Triche', '999999~999999'); W.env('Plus', '3~9'); W.env('Casse', 'x~y');
  const v = await W.vue(); assert.equal(v.givers, 4); assert.equal(v.gifts, 8 + 9 + 40 + 3); assert.deepEqual(v.top, [{ name: 'Triche Mox', cls: 5, d: 40 }, { name: 'Ray Mox', cls: 5, d: 6 }, { name: 'Plus Mox', cls: 5, d: 3 }, { name: 'Tao Mox', cls: 5, d: 2 }]);
  for (let i = 0; i < 12; i++) W.env('Lutin' + 'abcdefghijkl'[i], '20~20', {}, i); const w = await W.vue(); assert.equal(w.top.length, 10); assert.equal(w.top[1].name, 'Lutina Mox'); assert.equal(w.givers, 16);
  W.relance(); const x = await W.vue(); assert.deepEqual([x.gifts, x.top], [w.gifts, w.top], 'gardé au redémarrage');
});
essai('décocher retire tout de suite ; une vieille ligne ne fait pas revenir ; recocher remet', async W => {
  W.env('Ray', '7~5'); assert.equal((await W.vue()).givers, 1); const vieux = W.t / 1000 - 60;
  W.env('Ray', undefined); assert.equal((await W.n.view()).body.givers, 0, 'sans attendre la minute'); W.env('Ray', '7~5', { t: vieux }); assert.equal((await W.vue()).givers, 0);
  W.env('Ray', '7~5'); assert.equal((await W.vue()).givers, 1); W.env('Ray', undefined, { t: vieux }); assert.equal((await W.vue()).givers, 1, 'vieille ligne sans accord : ignorée');
  W.env('Ray', '9~6', { t: W.t / 1000 + 9e5 }); W.t += H; W.env('Ray', undefined); assert.equal((await W.vue()).givers, 0, 'horloge du PC en avance : le retrait marche quand même');
});
essai('fin de saison : une ligne sans nl ne retire plus ; après le 7 janvier, fermé', async W => {
  W.env('Ray', '7~5'); W.t = Date.parse('2027-01-03T10:00:00Z'); W.env('Ray', undefined); assert.equal((await W.vue()).givers, 1);
  W.t = NOEL.CLOSE + 1; assert.deepEqual((await W.n.view()).body, { open: false, gifts: 0, givers: 0, top: [], at: null });
});
essai('masqué, supprimé, retiré du site, inconnu du relevé ; liste des retraits inconnue', async W => {
  for (const x of ['Ray', 'Tao', 'Parti', 'Inconnu']) W.env(x, '4~4'); W.out = new Set(['eu/tao-mox']); W.gone.add('eu/parti-mox');
  const v = await W.vue(); assert.equal(v.gifts, 8); assert.deepEqual(v.top.map(x => x.name), ['Inconnu Mox', 'Ray Mox']);
  W.n.forget(['eu/ray-mox']); assert.equal((await W.n.view()).body.givers, 1, 'tout de suite');
  W.out = null; W.t += NOEL.TTL; assert.equal((await W.n.view()).status, 503, 'on ne montre personne');
});
essai('cache : un calcul par minute, partagé ; un retrait pendant le calcul est respecté ; réglage', async W => {
  W.env('Ray', '7~5'); W.env('Tao', '4~4'); await Promise.all(Array.from({ length: 50 }, () => W.n.view())); await W.n.view(); assert.equal(W.calculs, 1);
  W.t += NOEL.TTL; let une = true; W.pendant = async () => { if (une) { une = false; W.n.forget(['eu/ray-mox']); } }; assert.deepEqual((await W.n.view()).body.top.map(x => x.name), ['Tao Mox']);
  W.on = false; assert.equal((await W.n.view()).status, 404); assert.equal(applySettings({}, { noelGifts: 0 }).registry.noelGifts, 0); assert.equal(applySettings({}, { noelGifts: 2 }).error, 'noelGifts');
});
essai('ligne collée : comptée après l’enregistrement ; base en panne : la ligne passe quand même', async W => {
  const chars = new Map([['eu/ray-mox', perso('Ray')]]), deps = { updateRegistry: async () => ({}), updateUploads: async () => ({}), log() {}, refreshSite() {} };
  const up = makeUploadLine({ ...deps, noel: W.n }); assert.equal((await up(ligne({ nl: '7~5' }), { characters: chars })).key, 'eu/ray-mox'); assert.equal((await W.vue()).gifts, 7);
  const panne = makeNoel({ file: join(tmpdir(), 'absent-xyz', 'a', 'noel.db'), hidden: async () => new Set(), brief: async () => [], now: () => W.t, warn() {} });
  assert.equal((await makeUploadLine({ ...deps, noel: panne })(ligne({ nl: '7~5' }), { characters: chars })).key, 'eu/ray-mox'); assert.equal((await panne.view()).status, 503);
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'); assert.match(src, /'\/hs\/noel'/); assert.match(src, /NOEL_GIFTS\.forget\(r\.done\)/); assert.equal(src.split('noel: NOEL_GIFTS').length, 3);
});
essai('lecture des fiches bornée par calcul ; les suivantes au calcul d’après ; supprimé retiré du total ensuite', async W => {
  const nom = i => 'P' + String.fromCharCode(97 + i % 26, 97 + Math.floor(i / 26)); for (let i = 0; i < 300; i++) W.env(nom(i), '2~1'); W.gone.add('eu/' + nom(299).toLowerCase() + '-mox');
  assert.equal((await W.vue()).givers, 300); assert.equal(W.calculs, NOEL.READ / NOEL.LOT); assert.equal((await W.vue()).givers, 299); assert.equal(W.calculs, 2 * NOEL.READ / NOEL.LOT); assert.equal((await W.vue()).gifts, 598);
});

// 15/12 (503 après 30 s sous le trafic Reddit) : la dernière réponse sert pendant un calcul lent ou en panne, et survit au redémarrage
test('compteur : calcul lent ou en panne → ancienne réponse en WAIT au plus ; relue au démarrage ; effacée par un retrait', async () => {
  const W = monde();
  try {
    W.env('Ray', '7~5'); assert.equal((await W.vue()).gifts, 7);
    W.env('Tao', '4~4'); W.pendant = () => new Promise(ok => setTimeout(ok, NOEL.WAIT + 1500));
    let t0 = Date.now(); assert.equal((await W.vue()).gifts, 7, 'ancienne réponse'); assert.ok(Date.now() - t0 < NOEL.WAIT + 800, 'pas d’attente longue');
    await new Promise(ok => setTimeout(ok, 1800)); W.pendant = null; assert.equal((await W.n.view()).body.gifts, 11, 'calcul fini en fond');
    W.pendant = async () => { throw Error('délai dépassé'); };
    const r = await W.n.view(); W.t += NOEL.TTL; const r2 = await W.n.view(); assert.equal(r2.status, 200); assert.equal(r2.body.gifts, 11, 'panne : ancienne réponse');
    W.relance(); W.pendant = () => new Promise(ok => setTimeout(ok, NOEL.WAIT + 500));
    t0 = Date.now(); const d = await W.n.view(); assert.equal(d.status, 200); assert.equal(d.body.gifts, 11, 'relue sur disque'); assert.ok(Date.now() - t0 < NOEL.WAIT + 400);
    await new Promise(ok => setTimeout(ok, 700)); W.pendant = null;
    W.n.forget(['eu/tao-mox']); W.relance(); assert.equal((await W.n.view()).body.gifts, 7, 'retrait : plus de réponse gardée qui le montre');
    void r;
  } finally { W.fin(); }
});
