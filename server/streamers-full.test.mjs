// 09/12 (CHEF : « tout, fait parfaitement ») : indices du titre, accents, guilde du titre, relecture des changements de guilde,
// note et file CHEF → utilisateur, live de la fiche personnage et de la page guilde, requêtes réelles du relevé.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleClues, namePairs, decide, makeStreamers, STREAMERS, fold } from './streamers.mjs';
import { guildRace } from './raid-guild.mjs';
import { openCrawlDb, charsBriefDb, charsByNamesDb, charsByNamesSliced, guildRosterDb } from './crawl.mjs';

const T0 = Date.parse('2026-12-10T21:00:00Z');
const row = (key, gname, extra = {}) => { const [n, ...s] = key.split('/')[1].split('-'); return { key, region: key.split('/')[0], name: n[0].toUpperCase() + n.slice(1), surname: s.join('-'), gname, guild: gname ? key.split('/')[0] + '/' + fold(gname).replace(/\s+/g, '-') : null, cls: null, fetched: T0 - 3600e3, gone: 0, rs: 1, ...extra }; };
const base = known => ({
  byNames: async pairs => { const want = new Set(pairs.map(p => p.join('|'))); return [...known.values()].filter(r => !r.gone && want.has(fold(r.name) + '|' + fold(r.surname))); },
  brief: async keys => keys.map(k => known.get(k)).filter(Boolean),
  roster: async names => [...known.values()].filter(r => names.some(n => fold(n) === fold(r.gname))),
});

test('titre : guilde « <Echo> », classe ou spécialisation (EN/FR), région', () => {
  assert.deepEqual(titleClues('<Echo> Fury Warrior POV | Forever day 2 EU'), { guild: 'Echo', cls: 1, region: 'eu' });
  assert.deepEqual(titleClues('Forever < Never Again > raid, Chaman amélio, NA'), { guild: 'Never Again', cls: 7, region: 'us' });
  assert.deepEqual(titleClues('Forever chill'), { guild: null, cls: null, region: null });
  assert.equal(titleClues('Démoniste destro !').cls, 9);
  assert.equal(titleClues('holy priest').cls, 5);   // « holy » ambigu, « priest » tranche
});

test('noms à accents : « Élodie Fée » trouvée depuis le login elodiefee et le nom affiché ÉlodieFée', () => {
  assert.ok(namePairs('elodiefee').some(p => p.join('|') === 'elodie|fee'));
  assert.ok(namePairs('ÉlodieFée').some(p => p.join('|') === 'elodie|fee'));
  const r = row('eu/élodie-fée', 'Les Veilleurs', { name: 'Élodie', surname: 'Fée' });
  assert.equal(decide({ login: 'elodiefee', name: 'elodiefee', title: 'Forever' }, [r]).link.key, 'eu/élodie-fée');
});

test('le titre départage : guilde, puis classe, puis région ; candidats triés par score avec leurs raisons', () => {
  const a = row('eu/ray-kuilu', 'Echo', { cls: 1 }), b = row('us/ray-kuilu', 'Autre', { cls: 8 });
  assert.equal(decide({ login: 'raykuilu', name: 'RayKuilu', title: '<Echo> Forever' }, [a, b]).link.key, 'eu/ray-kuilu');
  assert.equal(decide({ login: 'raykuilu', name: 'RayKuilu', title: 'Forever mage day' }, [a, b]).link.key, 'us/ray-kuilu');
  assert.equal(decide({ login: 'raykuilu', name: 'RayKuilu', title: 'Forever NA' }, [a, b]).link.key, 'us/ray-kuilu');
  const d = decide({ login: 'raykuilu', name: 'RayKuilu', title: 'Forever' }, [a, b]);
  assert.equal(d.reason, 'several');
  const c = decide({ login: 'raykuilu', name: 'RayKuilu', title: 'Forever warrior' }, [a, b, row('eu/ray-kuilux', 'X')]);
  assert.equal(c.link.key, 'eu/ray-kuilu');
  // deux candidats dans la guilde du titre, la classe tranche entre eux
  const e = decide({ login: 'raykuilu', name: 'RayKuilu', title: '<Echo> Fury' }, [a, row('us/ray-kuilu', 'Echo', { cls: 8 })]);
  assert.equal(e.link.key, 'eu/ray-kuilu');
  const f = decide({ login: 'raykuilu', name: 'RayKuilu', title: '<Echo>' }, [a, row('us/ray-kuilu', 'Echo', { cls: 8 })]);
  assert.equal(f.reason, 'several');
  assert.ok(f.candidates.every(x => x.why.includes('name') && x.why.includes('title-guild') && x.score >= 130));
});

test('guilde du titre : personnage trouvé parmi ses membres quand le login ne donne pas le nom complet', () => {
  const m = [row('eu/trapi-forever', 'Echo'), row('eu/kaelis-dawn', 'Echo'), row('eu/bob-trap', 'Echo')];
  const d = decide({ login: 'jokerdtv', name: 'JokerDTV', title: '<Echo> Forever' }, [], m);
  assert.equal(d.reason, 'none');   // aucun membre dont le nom est dans le login
  const k = decide({ login: 'kaelis_tv', name: 'Kaelis', title: '<Echo> Forever' }, [], m);
  assert.deepEqual([k.link.key, k.why.sort()], ['eu/kaelis-dawn', ['guild-member', 'title-guild']]);
  // deux membres possibles : à confirmer, les deux en candidats
  const two = decide({ login: 'trapibob', name: 'TrapiBob', title: '<Echo>' }, [], m.concat(row('eu/bobby-trapi', 'Echo')));
  assert.equal(two.reason, 'several');
});

test("l'armurerie contredit le titre : personnage dans une autre guilde que « <Echo> » → à confirmer (armory)", () => {
  const d = decide({ login: 'raykuilu', name: 'RayKuilu', title: '<Echo> Forever' }, [row('eu/ray-kuilu', 'Autre')]);
  assert.deepEqual([d.reason, d.candidates[0].r.key, d.clues.guild], ['armory', 'eu/ray-kuilu', 'Echo']);
});

test('relecture quotidienne : changement de guilde noté (auto et admin), relecture armurerie demandée si fiche > 20 h, disparu → cas', async () => {
  let t = T0;
  const known = new Map([['eu/ray-kuilu', row('eu/ray-kuilu', 'Echo')], ['eu/lapi-forever', row('eu/lapi-forever', 'Never Again')]]);
  const refreshed = [], logs = [];
  const S = makeStreamers({ now: () => t, ...base(known), refresh: async k => { refreshed.push(k); }, log: m => logs.push(m),
    lookup: async (r, n) => ({ key: `${r}/${n.toLowerCase().replace(' ', '-')}` }) });
  await S.pass({ streams: [{ login: 'raykuilu', name: 'RayKuilu', title: 'Forever' }] });
  await S.act({ login: 'lapi', action: 'char', name: 'Lapi Forever', region: 'eu' });
  // le lendemain, hors ligne : les deux ont changé de guilde
  t += STREAMERS.RECHECK_MS + 1;
  known.set('eu/ray-kuilu', row('eu/ray-kuilu', 'Nouvelle', { fetched: t - 3600e3 }));
  known.set('eu/lapi-forever', row('eu/lapi-forever', null, { fetched: t - 30 * 3600e3 }));
  const r = await S.pass({ streams: [] });
  assert.equal(r.relinked, 2);
  const v = S.view(), ray = v.links.find(l => l.login === 'raykuilu'), lapi = v.links.find(l => l.login === 'lapi');
  assert.deepEqual([ray.guild, ray.prevGuild, ray.guildChangedAt, ray.source], ['Nouvelle', 'Echo', new Date(t).toISOString(), 'auto']);
  assert.deepEqual([lapi.guild, lapi.prevGuild, lapi.source], [null, 'Never Again', 'admin']);
  assert.deepEqual(refreshed, ['eu/lapi-forever']);   // fiche de plus de 20 h : relue par le relevé, lien revu 30 min plus tard
  assert.ok(logs.some(m => m.includes('change de guilde')));
  t += STREAMERS.AFTER_READ_MS + 1;
  known.set('eu/lapi-forever', row('eu/lapi-forever', 'Echo', { fetched: t - 60e3 }));
  assert.equal((await S.pass({ streams: [] })).relinked, 1);
  assert.deepEqual(S.view().links.find(l => l.login === 'lapi').guild, 'Echo');
  // personnage disparu de l'armurerie : cas « armory » pour le CHEF, le lien reste jusqu'à sa décision
  t += STREAMERS.RECHECK_MS + 1;
  known.set('eu/ray-kuilu', row('eu/ray-kuilu', 'Nouvelle', { gone: 1, fetched: t }));
  await S.pass({ streams: [] });
  const p = S.view().pending.find(x => x.login === 'raykuilu');
  assert.deepEqual([p.reason, p.queue, S.view().links.some(l => l.login === 'raykuilu')], ['armory', 'chef', true]);
  // page guilde : guilde à jour
  assert.deepEqual(S.guildStreamers().filter(x => x.guild === 'Echo').map(x => x.login), ['lapi']);
});

test('cas : file CHEF puis utilisateur, note (300 caractères), badge = cas utilisateur seulement', async () => {
  const S = makeStreamers({ now: () => T0 });
  await S.pass({ streams: [{ login: 'ghost', name: 'Ghost', title: '<Echo> Forever warrior', big: 'b' }, { login: 'other', name: 'Other', title: 'Forever' }] });
  let v = S.view();
  assert.deepEqual(v.pending.map(p => [p.login, p.queue, p.note, p.clues.guild, p.clues.cls]).sort(), [['ghost', 'chef', null, 'Echo', 1], ['other', 'chef', null, null, null]]);
  assert.deepEqual([S.counts().pending, S.counts().pendingChef], [0, 2]);
  assert.deepEqual(await S.act({ login: 'ghost', action: 'note', note: '' }), { error: 'note' });
  assert.deepEqual(await S.act({ login: 'ghost', action: 'note', note: 'x'.repeat(301) }), { error: 'note' });
  assert.deepEqual(await S.act({ login: 'nobody', action: 'note', note: 'x' }), { error: 'pending' });
  assert.equal((await S.act({ login: 'ghost', action: 'note', note: 'Armurerie : Ghost introuvable en EU et US' })).pending.note, 'Armurerie : Ghost introuvable en EU et US');
  const e = await S.act({ login: 'ghost', action: 'escalate', note: 'Capture illisible, à toi' });
  assert.deepEqual([e.pending.queue, e.pending.note, !!e.pending.escalatedAt], ['user', 'Capture illisible, à toi', true]);
  assert.deepEqual([S.counts().pending, S.counts().pendingChef, S.view().counts.pendingUser], [1, 1, 1]);
  // un nouveau passage garde file et note
  await S.pass({ streams: [{ login: 'ghost', name: 'Ghost', title: '<Echo> Forever', big: 'b2' }] });
  v = S.view(); const g = v.pending.find(p => p.login === 'ghost');
  assert.deepEqual([g.queue, g.note, g.thumb], ['user', 'Capture illisible, à toi', 'b2']);
  assert.equal((await S.act({ login: 'ghost', action: 'back' })).pending.queue, 'chef');
  assert.equal(S.counts().pending, 0);
  await S.act({ login: 'ghost', action: 'escalate' });
  await S.act({ login: 'ghost', action: 'guild', guild: 'Echo', region: 'eu' });   // réglé : sort de la file
  assert.deepEqual([S.counts().pending, S.view().pending.some(p => p.login === 'ghost')], [0, false]);
});

test('live : fiche personnage (charLive) et page guilde (membres en direct avec leur personnage)', async () => {
  const known = new Map([['eu/ray-kuilu', row('eu/ray-kuilu', 'Echo', { cls: 1, level: 27 })], ['eu/lapi-forever', row('eu/lapi-forever', 'Echo')]]);
  let clock = T0;
  const S = makeStreamers({ now: () => clock, ...base(known), lookup: async () => ({ key: 'eu/lapi-forever' }) });
  await S.pass({ streams: [{ login: 'raykuilu', name: 'RayKuilu', title: 'Forever' }] });
  await S.act({ login: 'lapi', action: 'char', name: 'Lapi Forever', region: 'eu', role: 'GM' });
  const watch = l => (l === 'raykuilu' ? { live: true, name: 'RayKuilu', title: '<Echo> Forever', viewers: 120, thumb: 'th' } : { live: false });
  assert.deepEqual(S.charLive('eu/ray-kuilu', watch), { login: 'raykuilu', name: 'RayKuilu', title: '<Echo> Forever', viewers: 120, thumb: 'th', url: 'https://www.twitch.tv/raykuilu' });
  assert.equal(S.charLive('EU/Lapi-Forever', watch), null);
  assert.equal(S.charLive('eu/personne-ici', watch), undefined);
  assert.deepEqual(S.watched().sort(), ['lapi', 'raykuilu']);
  const kills = [{ region: 'eu', guild: 'Echo', realm: 'r', e: 1, t: 1796860000, source: 'addon' }];
  const g = guildRace({ kills, region: 'eu', guild: 'Echo', now: 1796860100, streamers: S.guildStreamers(watch) });
  assert.deepEqual(g.live, [{ login: 'raykuilu', name: 'RayKuilu', char: { key: 'eu/ray-kuilu', name: 'Ray kuilu', cls: 1, level: 27, url: 'https://dropamine.app/?p=char&c=eu%2Fray-kuilu' }, role: null,
    title: '<Echo> Forever', viewers: 120, thumb: 'th', url: 'https://www.twitch.tv/raykuilu' }]);
  assert.deepEqual(g.streamers[0].char, { key: 'eu/ray-kuilu', name: 'Ray kuilu', cls: 1, level: 27 });
  assert.deepEqual(g.streamers.map(s => [s.login, s.live, s.char?.key, s.role]), [['raykuilu', true, 'eu/ray-kuilu', null], ['lapi', false, 'eu/lapi-forever', 'GM']]);
  known.get('eu/ray-kuilu').level = 28;   // relecture quotidienne : niveau et classe suivent la fiche
  clock = T0 + STREAMERS.RECHECK_MS + 1;
  await S.pass({ streams: [] });
  assert.equal(S.guildStreamers(watch)[0].char.level, 28);
});

test('relevé réel : recherche par prénom et nom repliés, membres de la guilde du titre par sa clé', () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, name, surname, nf, sf, guild, gname, cls, fetched, gone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)');
  ins.run('eu/élodie-fée', 'eu', 'élodie-fée', 'Élodie', 'Fée', 'elodie', 'fee', 'eu/l-echo', "L'Echo", 5, T0);
  ins.run('eu/ray-kuilu', 'eu', 'ray-kuilu', 'Ray', 'Kuilu', 'ray', 'kuilu', 'eu/lecho', "L'Echo", 1, T0);
  ins.run('us/ray-kuilu', 'us', 'ray-kuilu', 'Ray', 'Kuilu', 'ray', 'kuilu', null, null, 8, T0);
  ins.run('eu/ray-other', 'eu', 'ray-other', 'Ray', 'Other', 'ray', 'other', null, null, 8, T0);
  db.prepare('INSERT INTO guilds (key, region, slug, name) VALUES (?, ?, ?, ?)').run('eu/lecho', 'eu', 'lecho', "L'Echo");
  db.prepare('INSERT INTO guilds (key, region, slug, name) VALUES (?, ?, ?, ?)').run('eu/l-echo', 'eu', 'l-echo', "L'Echo");
  assert.deepEqual(charsByNamesDb(db, [['Élodie', 'FÉE'], ['ray', 'kuilu'], ['', 'x'], [1, 2]]).map(r => r.key).sort(), ['eu/ray-kuilu', 'eu/élodie-fée', 'us/ray-kuilu'].sort());
  assert.deepEqual(charsBriefDb(db, ['eu/ray-kuilu'])[0].cls, 1);
  assert.deepEqual(guildRosterDb(db, ["L'Echo"]).map(r => r.key).sort(), ['eu/ray-kuilu', 'eu/élodie-fée'].sort());
  assert.deepEqual(guildRosterDb(db, ['Inconnue']), []);
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT key FROM chars WHERE nf = ? AND +sf = ? LIMIT 20').all('a', 'b').map(r => r.detail).join(' ');
  assert.match(plan, /USING (COVERING )?INDEX chars_nfs? /);   // index du prénom, jamais toute la table
});

// 09/12 (CHEF : 25 lignes « char » perdues à 14:40, quota Blizzard atteint)
test('dépôt : clé connue de la base reliée sans Blizzard ; quota → ligne gardée puis reliée au retour du quota ; refus → cas CHEF', async () => {
  const known = new Map([['eu/kalbfred-otter', row('eu/kalbfred-otter', null, { fetched: null, cls: 3, level: 12 })]]);
  let clock = T0, quota = true, lines = [], calls = 0;
  const logs = [];
  const S = makeStreamers({ now: () => clock, ...base(known), log: m => logs.push(m), inbox: async () => { const l = lines; lines = []; return l; },
    lookupWhy: async (region, name) => { calls++; if (quota) return { why: 'quota' }; if (name === 'ara kiri') { known.set('eu/ara-kiri', row('eu/ara-kiri', 'Echo')); return { row: { key: 'eu/ara-kiri' } }; } return { why: 'introuvable' }; } });
  lines = [JSON.stringify({ login: 'kalb', action: 'char', name: 'eu/kalbfred-otter', region: 'eu' }),
    JSON.stringify({ login: 'arak', action: 'char', name: 'eu/ara-kiri', region: 'eu' }),
    JSON.stringify({ login: 'nobody', action: 'char', name: 'us/nobody-here', region: 'eu' })];
  await S.pass({ streams: [] });
  const v = S.view();
  assert.equal(v.links.find(l => l.login === 'kalb')?.char.key, 'eu/kalbfred-otter', 'clé de la base, fiche pas encore lue : reliée sans Blizzard');
  assert.equal(v.links.find(l => l.login === 'kalb').char.cls, 3);
  assert.deepEqual(v.inboxWaiting.map(x => [x.login, x.quota]).sort(), [['arak', true], ['nobody', true]]);
  assert.ok(v.inbox.some(x => x.login === 'arak' && x.error === 'quota' && x.waiting));
  assert.equal(v.counts.pending, 0, 'quota : pas de refus, pas de cas');
  assert.equal(calls, 2);
  clock += 4 * 60e3; await S.pass({ streams: [] });
  assert.equal(S.view().inbox.filter(x => x.login === 'arak').length, 1, 'attente notée une seule fois');
  quota = false; clock += 4 * 60e3; await S.pass({ streams: [] });
  const w = S.view();
  assert.equal(w.links.find(l => l.login === 'arak')?.char.key, 'eu/ara-kiri');
  assert.deepEqual(w.inboxWaiting, []);
  const p = w.pending.find(x => x.login === 'nobody');
  assert.equal(p.reason, 'inbox'); assert.equal(p.queue, 'chef'); assert.match(p.note, /dépôt refusé \(introuvable\)/);
  assert.ok(logs.some(m => /nobody char → introuvable/.test(m)));
});

test('dépôt : quota pendant plus de 48 h → cas CHEF « quota (48 h dépassées) »', async () => {
  let clock = T0, lines = [JSON.stringify({ login: 'late', action: 'char', name: 'Late Bloomer', region: 'us' })];
  const S = makeStreamers({ now: () => clock, ...base(new Map()), inbox: async () => { const l = lines; lines = []; return l; }, lookupWhy: async () => ({ why: 'quota' }) });
  await S.pass({ streams: [] });
  assert.equal(S.view().inboxWaiting.length, 1);
  clock += STREAMERS.QUOTA_WAIT_MS + 1; await S.pass({ streams: [] });
  const v = S.view();
  assert.equal(v.inboxWaiting.length, 0);
  assert.match(v.pending.find(x => x.login === 'late').note, /quota \(48 h dépassées\)/);
});

test('charsByNamesSliced : mêmes réponses que charsByNamesDb, en rendant la main (budget 0 ms)', async () => {
  const db = openCrawlDb(':memory:');
  const ins = db.prepare('INSERT INTO chars (key, region, slug, name, surname, nf, sf, fetched, gone) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)');
  ins.run('eu/élodie-fée', 'eu', 'élodie-fée', 'Élodie', 'Fée', 'elodie', 'fee', T0);
  ins.run('us/ray-kuilu', 'us', 'ray-kuilu', 'Ray', 'Kuilu', 'ray', 'kuilu', T0);
  const pairs = [['Élodie', 'FÉE'], ['ray', 'kuilu'], ['', 'x'], [1, 2], ['nobody', 'here']];
  let ticks = 0; const t = setInterval(() => ticks++, 0);
  const got = (await charsByNamesSliced(db, pairs, 0)).map(r => r.key).sort();
  clearInterval(t);
  assert.deepEqual(got, charsByNamesDb(db, pairs).map(r => r.key).sort());
});
