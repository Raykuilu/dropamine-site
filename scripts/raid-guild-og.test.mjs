// Page guilde de la course aux raids : aperçu de partage (scripts/raid-guild-og.mjs), données au format de DEV SERVEUR (raid-guild/FORMAT.md)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync, rmSync, cpSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { guildSlug, guildState, guildVersion, guildOgSvg, guildPageHtml, writeGuildOg, fmtKill } from './raid-guild-og.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const J = { v: 1, region: 'eu', guild: { name: 'Les Veilleurs', region: 'eu', realm: 'eu-normal', realmName: 'EU Normal' },
  rank: { world: 2, region: 1, realm: 1 }, progress: { down: 6, total: 22 }, firsts: { world: 2, region: 3, realm: 1 },
  last: { e: 3105, name: { en: 'Elder Tangleclaw', fr: 'Elder Tangleclaw' }, t: 1796938080 }, raids: [], log: [], streamers: [] };

test('adresse : nom en minuscules, sans accents, tirets', () => {
  assert.equal(guildSlug('Les Veilleurs'), 'les-veilleurs');
  assert.equal(guildSlug('Les Chevaliers de la Table Ronde d’Azeroth'), 'les-chevaliers-de-la-table-ronde-d-azeroth');
  assert.equal(guildSlug('Élite  Ñandú'), 'elite-nandu');
  assert.equal(guildSlug('***'), 'guild');
});

test('heures de la région : Paris pour EU, Pacifique pour US', () => {
  assert.equal(fmtKill(1796938080, 'eu', 'en'), '10 Dec 22:28');
  assert.equal(fmtKill(1796938080, 'eu', 'fr'), '10 déc. 22:28');
  assert.equal(fmtKill(1796938080, 'us', 'en'), '10 Dec 13:28');
});

test('titre et description du lien (LISEZMOI des maquettes)', () => {
  const en = guildPageHtml('en', guildState(J, 'en'), 'https://dropamine.app/img/rg/eu/les-veilleurs-en.png?v=1');
  assert.match(en, /<title>Les Veilleurs — 6\/22 · Forever Raid Race · Dropamine<\/title>/);
  assert.match(en, /og:description" content="EU Normal · #2 world · 2 world firsts\. Latest kill: Elder Tangleclaw, 10 Dec 22:28\."/);
  assert.match(en, /og:url" content="https:\/\/dropamine\.app\/raids\/guild\/eu\/les-veilleurs"/);
  assert.match(en, /twitter:card" content="summary_large_image"/);
  assert.match(en, /name="robots" content="noindex"/);
  const fr = guildPageHtml('fr', guildState(J, 'fr'), 'x');
  assert.match(fr, /<title>Les Veilleurs — 6\/22 · Course aux raids Forever · Dropamine<\/title>/);
  assert.match(fr, /EU Normal · 2e mondial · 2 premiers kills mondiaux\. Dernier kill : Elder Tangleclaw, 10 déc\. 22:28\./);
  assert.match(fr, /og:url" content="https:\/\/dropamine\.app\/fr\/raids\/guild\/eu\/les-veilleurs"/);
});

// 15/12 (« Top validé push public ») : la page de lien ouvre la page guilde (section Raids) pour tout le monde
test('page de lien : la page guilde #raids pour tous', () => {
  const h = guildPageHtml('en', guildState(J, 'en'), 'x');
  assert.doesNotMatch(h, /dropAdm/);
  assert.match(h, /location\.replace\("\/\?p=guild&r=eu&g=les-veilleurs#raids"\)/);
  assert.match(h, /<body><a href="\/\?p=guild&amp;r=eu&amp;g=les-veilleurs#raids">/);
  assert.doesNotMatch(h, /http-equiv="refresh"/);
});

test('image : nom, grand chiffre, dernier kill, pastilles ; royaume inconnu et aucun first sans pastille vide', () => {
  const s = guildOgSvg(guildState(J, 'en'));
  for (const t of ['Les Veilleurs', '>6<', '>22<', 'Latest: Elder Tangleclaw · 10 Dec 22:28', '#2  world', '#1  EU', '2 world firsts']) assert.ok(s.includes(t), t);
  const bare = guildOgSvg(guildState({ ...J, rank: { world: null, region: null, realm: null }, firsts: {}, last: null }, 'fr'), { lang: 'fr' });
  assert.ok(bare.includes('Pas encore de kill'));
  assert.doesNotMatch(bare, /mondial|premier/);
});

test('version : change avec les kills, le dernier kill, le rang et les firsts', () => {
  const a = guildVersion(guildState(J));
  assert.notEqual(a, guildVersion(guildState({ ...J, progress: { down: 7, total: 22 } })));
  assert.notEqual(a, guildVersion(guildState({ ...J, rank: { world: 3 } })));
  assert.equal(a, guildVersion(guildState(J, 'fr')));
});

test('relevé : pages EN/FR et images par guilde de guilds[] ; seules les guildes dont « last » a changé sont relues, 1 appel / 2 s, 429 : page gardée', async () => {
  const root = mkdtempSync(join(tmpdir(), 'rg-og-'));
  try {
    mkdirSync(join(root, 'site/img'), { recursive: true });
    cpSync(join(ROOT, 'site/img/dropamine-logo.svg'), join(root, 'site/img/dropamine-logo.svg'));
    let last = 1796938080, busy = false; const calls = [], waits = [];
    const ok = b => ({ ok: true, status: 200, json: async () => b });
    const fetchFn = async u => {
      calls.push(u);
      if (u.endsWith('/hs/raids?r=eu')) return ok({ guilds: [{ guild: 'Les Veilleurs', last }, { guild: 'Fantôme', last: 5 }] });
      if (u.endsWith('/hs/raids?r=us')) return ok({ guilds: [] });
      if (busy) return { ok: false, status: 429, headers: { get: k => (k === 'retry-after' ? '60' : null) }, json: async () => ({}) };
      if (u.includes('g=Les%20Veilleurs')) return ok({ ...J, last: { ...J.last, t: last } });
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const wait = async ms => { waits.push(ms); };
    const guildCalls = () => calls.filter(u => u.includes('/hs/raids/guild')).length;
    assert.deepEqual(await writeGuildOg(root, { fetchFn, wait }), { guilds: 2, pages: 1, drawn: 1, kept: 0, limited: 0 });
    assert.equal(guildCalls(), 2); assert.deepEqual(waits, [2000], 'au plus une requête toutes les 2 s');
    for (const f of ['site/raids/guild/eu/les-veilleurs.html', 'site/fr/raids/guild/eu/les-veilleurs.html', 'site/img/rg/eu/les-veilleurs-en.png', 'site/img/rg/eu/les-veilleurs-fr.png'])
      assert.ok(existsSync(join(root, f)), f);
    assert.ok(!existsSync(join(root, 'site/raids/guild/eu/fantome.html')), '404 : pas de page');
    const v = guildVersion(guildState(J));
    assert.ok(readFileSync(join(root, 'site/raids/guild/eu/les-veilleurs.html'), 'utf8').includes('/img/rg/eu/les-veilleurs-en.png?v=' + v));
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'site/img/rg/index.json'), 'utf8'))['eu/les-veilleurs'], { v, last });
    // relevé suivant sans nouveau kill : aucun appel pour Les Veilleurs (Fantôme, sans page, est relue)
    calls.length = 0; waits.length = 0;
    assert.deepEqual(await writeGuildOg(root, { fetchFn, wait }), { guilds: 2, pages: 0, drawn: 0, kept: 1, limited: 0 });
    assert.ok(!calls.some(u => u.includes('g=Les%20Veilleurs')));
    // nouveau kill, mais l'API répond 429 : attente de Retry-After, la page précédente reste
    last += 600; busy = true; calls.length = 0; waits.length = 0;
    const r = await writeGuildOg(root, { fetchFn, wait });
    assert.equal(r.limited, 2); assert.equal(r.pages, 0); assert.ok(waits.includes(60e3));
    assert.ok(readFileSync(join(root, 'site/raids/guild/eu/les-veilleurs.html'), 'utf8').includes('?v=' + v), 'page précédente gardée');
    // l'API répond de nouveau : la guilde est relue, nouvelle version d'image
    busy = false;
    const r2 = await writeGuildOg(root, { fetchFn, wait });
    assert.equal(r2.pages, 1); assert.equal(r2.drawn, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
