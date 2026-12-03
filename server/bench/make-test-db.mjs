// Base de test au schéma réel et au volume de la prod (03/12, allègement du serveur) : jamais la base de prod.
// Fiches lues : un export réel /hs/all.gz (≈ 146 000 fiches), complété par des copies renommées jusqu'à READ fiches ;
// personnages connus non lus : lignes synthétiques (niveau, classe, race, faction, guilde) jusqu'à KNOWN lignes.
// Puis index de classement (reindexAll), Score global, population du jour : comme le relevé.
//
//   node server/bench/make-test-db.mjs <export.gz> <sortie.db> [READ=217000] [KNOWN=2200000]
import { readFileSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openCrawlDb, fold } from '../crawl.mjs';
import { reindexAll, RULESETS } from '../hs-index.mjs';
import { computeScores, refreshPending } from '../hs-stats.mjs';
import { popRows, popApply } from '../pop-lib.mjs';
import { dayOf } from '../crawl-lib.mjs';

const [src, out, READ = '217000', KNOWN = '2200000'] = process.argv.slice(2);
if (!src || !out) { console.error('usage : make-test-db.mjs <export.gz> <sortie.db> [READ] [KNOWN]'); process.exit(1); }
for (const f of [out, out + '-wal', out + '-shm']) rmSync(f, { force: true });
let seed = 42; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pickOf = a => a[Math.floor(rnd() * a.length)];
const t0 = Date.now(), log = m => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${m}`);

const players = JSON.parse(gunzipSync(readFileSync(src))).players;
log(`${players.length} fiches dans l'export`);
const db = openCrawlDb(out);
db.exec('PRAGMA synchronous = OFF');
const today = dayOf(), dayNum = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 864e5);
const insChar = db.prepare(`INSERT OR IGNORE INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, fails, guild, nf, sf, total, data,
    name, surname, cls, race, faction, gname, seen_at) VALUES (?, ?, ?, 'site', 3, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const insHist = db.prepare('INSERT OR IGNORE INTO hist (key, d, t, s, hk, r, ll) VALUES (?, ?, ?, ?, ?, ?, ?)');
const insGuild = db.prepare('INSERT OR IGNORE INTO guilds (key, region, slug, name, src, members, roster_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
const guildKeys = { eu: [], us: [] };
function putRead(p0, key) {
  const p = { ...p0, key }; const hist = p.history ?? [], fetched = Number.isFinite(p.fetched) ? p.fetched : today - Math.floor(rnd() * 20);
  delete p.history; delete p.fetched; delete p.score; delete p.fromSite;
  p.slug = key.split('/')[1];
  const gkey = p.guild?.slug ? `${p.region}/${String(p.guild.slug).toLowerCase()}` : null;
  if (gkey) { insGuild.run(gkey, p.region, String(p.guild.slug).toLowerCase(), p.guild.name ?? null, 'char', 20 + Math.floor(rnd() * 200), today - 2); guildKeys[p.region]?.push([gkey, p.guild.name]); }
  const active = hist.length > 1 ? dayNum(hist[hist.length - 1].d) : null;
  insChar.run(key, p.region, p.slug, p.level ?? 0, fetched - 3, fetched, fetched + 7, active, gkey, fold(p.name), fold(p.surname), p.total ?? null, JSON.stringify(p),
    p.name ?? null, p.surname ?? null, p.classId ?? null, p.raceId ?? null, p.faction ?? null, p.guild?.name ?? null, today - 1);
  for (const h of hist) insHist.run(key, dayNum(h.d), h.t ?? null, JSON.stringify(h.s ?? {}), h.hk ?? null, h.r ?? null, h.ll ?? null);
}
db.exec('BEGIN');
for (const p of players) putRead(p, p.key);
// copies renommées (autre nom, même fiche) jusqu'au volume voulu ; même ordre d'arrivée que le relevé (à la suite)
for (let i = 0; players.length + i < +READ; i++) { const p = players[i % players.length]; putRead(p, `${p.key}x${Math.floor(i / players.length) + 1}`); }
db.exec('COMMIT');
log(`fiches lues : ${db.prepare('SELECT COUNT(*) AS n FROM chars WHERE data IS NOT NULL').get().n}`);

// connus non lus : niveaux surtout bas (comme les listes de guilde), une guilde sur deux, type de la guilde (prs) rempli plus bas
const RACES = { Alliance: [1, 3, 4, 7], Horde: [2, 5, 6, 8] }, CLS = [1, 2, 3, 4, 5, 7, 8, 9, 11];
const insKnown = db.prepare(`INSERT OR IGNORE INTO chars (key, region, slug, src, prio, level, found, next_at, name, surname, cls, race, faction, gname, nf, sf, guild, seen_at, gone)
  VALUES (?, ?, ?, 'roster', 5, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const have = db.prepare('SELECT COUNT(*) AS n FROM chars').get().n;
db.exec('BEGIN');
for (let i = 0; have + i < +KNOWN; i++) {
  const region = rnd() < 0.78 ? 'eu' : 'us', faction = rnd() < 0.5 ? 'ALLIANCE' : 'HORDE';
  const r = rnd(), level = r < 0.08 ? 60 : r < 0.55 ? 1 + Math.floor(rnd() * 15) : 1 + Math.floor(rnd() * 59);
  const name = 'n' + i.toString(36), surname = 's' + (i % 5000).toString(36), slug = `${name}-${surname}`;
  const g = rnd() < 0.5 && guildKeys[region].length ? pickOf(guildKeys[region]) : null;
  insKnown.run(`${region}/${slug}`, region, slug, level, today - Math.floor(rnd() * 60), today + Math.floor(rnd() * 30), name, surname, pickOf(CLS),
    pickOf(RACES[faction === 'ALLIANCE' ? 'Alliance' : 'Horde']), faction, g?.[1] ?? null, name, surname, g?.[0] ?? null, today - Math.floor(rnd() * 10), rnd() < 0.03 ? 1 : 0);
  if (i % 200000 === 199999) { db.exec('COMMIT; BEGIN'); }
}
db.exec('COMMIT');
log(`connus : ${db.prepare('SELECT COUNT(*) AS n FROM chars').get().n}`);
// fiches d'inscrits (ov) : quelques milliers, avec avatar
db.exec('BEGIN');
const insOv = db.prepare('INSERT OR IGNORE INTO ov (key, data, at) VALUES (?, ?, ?)');
for (let i = 0; i < players.length; i += 40) { const p = players[i]; insOv.run(p.key, JSON.stringify({ key: p.key, avatar: p.avatar ?? `https://example.invalid/${i}.jpg`, preview: false }), Date.now()); }
db.exec('COMMIT');
await reindexAll(db, { yieldFn: () => null });
log(`classements : ${db.prepare('SELECT COUNT(*) AS n FROM sk').get().n} lignes sk`);
computeScores(db); log('Score global');
try { refreshPending(db, true); log('types des non-lus (prs)'); } catch (err) { log('prs : ' + err.message); }
try { popApply(db, today, popRows(db, today)); log('population du jour'); } catch (err) { log('pop : ' + err.message); }
db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();
log('fini');
void RULESETS;
