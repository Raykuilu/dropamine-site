// Relevé continu de tout le serveur WoW Forever, en tâche de fond dans le service api.dropamine.app.
//
// - Découverte en boule de neige : Scout, guildes suivies, inscrits et joueurs du site → leurs guildes → les membres
//   de ces guildes → leurs guildes… (une liste de guilde = 1 appel, elle donne des dizaines de personnages).
// - Chaque personnage est lu en version légère (5 appels) et rangé dans une base SQLite (server/.state/crawl.db) :
//   niveau total, compétences, guilde, et un point d'historique par jour.
// - Débit réglé (appels par seconde) pour rester sous la limite Blizzard (36 000 / h, partagée avec la mise à jour GitHub).
// - Conditions Blizzard : rien de plus vieux que 30 jours ; un personnage introuvable est effacé.
//
// Le site publie ensuite ceux qui sont actifs (export /hs/active) et peut chercher dans tout le serveur (/hs/search, /hs/char).
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { openStats, recordCaps, backfillCaps, purgeCaps, wall, weekSkill, quantiles, compare, computeScores, scoreParts, openPending, refreshPending, pendingList } from './hs-stats.mjs';
import { openIndex, indexChar, indexStale, reindexAll, loadOverlay, refreshGuilds, rulesetCounts, pickRs, rankList, guildList, guildSkillList, guildFull, movers, meDash, merged, ranksOf } from './hs-index.mjs';
import { CRAWL, SRC_PRIO, dayOf, isoDay, charKey, validCharKey, nextVisit, rosterMembers, crawlPlayer, histPoint, moved, discoverOrder, crawlEta, lookupSlug, HOUR_CAP, HOUR_MAX, slowDown, speedUp, regMode, makeBreaker, unchangedSince, refreshFromProfile, makeBackoff, backoffDelay, retryAfterMs, pauseStart, pauseNextProbe, pauseProbed, pauseRate, pauseTick, pauseRefused } from './crawl-lib.mjs';

const LOCALE = { eu: 'fr_FR', us: 'en_US', tw: 'zh_TW' };
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function openCrawlDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -65536;
    CREATE TABLE IF NOT EXISTS chars (
      key TEXT PRIMARY KEY, region TEXT NOT NULL, slug TEXT NOT NULL, src TEXT, prio INTEGER DEFAULT 9, level INTEGER DEFAULT 0,
      found INTEGER, fetched INTEGER, next_at INTEGER, active_at INTEGER, gone INTEGER DEFAULT 0, fails INTEGER DEFAULT 0,
      guild TEXT, nf TEXT, sf TEXT, total INTEGER, data TEXT);
    CREATE INDEX IF NOT EXISTS chars_new ON chars (fetched, gone, prio, level);
    CREATE INDEX IF NOT EXISTS chars_due ON chars (gone, next_at);
    CREATE INDEX IF NOT EXISTS chars_active ON chars (active_at);
    CREATE INDEX IF NOT EXISTS chars_rank ON chars (region, total);
    CREATE INDEX IF NOT EXISTS chars_nf ON chars (nf);
    CREATE INDEX IF NOT EXISTS chars_sf ON chars (sf);
    CREATE TABLE IF NOT EXISTS hist (key TEXT NOT NULL, d INTEGER NOT NULL, t INTEGER, s TEXT, hk INTEGER, PRIMARY KEY (key, d));
    CREATE TABLE IF NOT EXISTS guilds (key TEXT PRIMARY KEY, region TEXT NOT NULL, slug TEXT NOT NULL, name TEXT, members INTEGER, roster_at INTEGER, src TEXT);
    CREATE INDEX IF NOT EXISTS guilds_due ON guilds (roster_at);
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
  `);
  for (const col of ['name TEXT', 'surname TEXT', 'cls INTEGER', 'race INTEGER', 'faction TEXT', 'gname TEXT']) {
    try { db.exec(`ALTER TABLE chars ADD COLUMN ${col}`); } catch { /* déjà là */ }
  }
  db.exec('CREATE INDEX IF NOT EXISTS chars_known ON chars (region, cls)');
  db.exec('CREATE INDEX IF NOT EXISTS chars_new_lv ON chars (fetched, gone, level DESC, prio)');   // découverte par niveau
  openIndex(db);   // classements, guildes et gains servis au site (hs-index.mjs)
  openStats(db);   // caps atteints (page Stats, hs-stats.mjs)
  openPending(db); // catégorie « en attente d'armurerie »
  return db;
}

// ajoute des personnages à découvrir (une meilleure source fait passer devant)
export function addChars(db, items, src, today = dayOf()) {
  const ins = db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, next_at, name, surname, cls, race, faction, gname, nf, sf, guild)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET prio = MIN(prio, excluded.prio), src = CASE WHEN excluded.prio < prio THEN excluded.src ELSE src END,
      level = MAX(level, excluded.level), name = COALESCE(excluded.name, name), surname = COALESCE(excluded.surname, surname),
      cls = COALESCE(excluded.cls, cls), race = COALESCE(excluded.race, race), faction = COALESCE(excluded.faction, faction),
      gname = COALESCE(excluded.gname, gname), nf = COALESCE(nf, excluded.nf), sf = COALESCE(sf, excluded.sf), guild = COALESCE(excluded.guild, guild)`);
  let n = 0;
  db.exec('BEGIN');
  try {
    for (const it of items) {
      if (!validCharKey(it.key)) continue;
      const [region, slug] = it.key.split('/');
      ins.run(it.key, region, slug, src, SRC_PRIO[src] ?? 9, it.level ?? 0, today, today, it.name ?? null, it.surname ?? null, it.cls ?? null,
        it.race ?? null, it.faction ?? null, it.gname ?? null, it.name ? fold(it.name) : null, it.surname ? fold(it.surname) : null, it.gkey ?? null);
      n++;
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return n;
}
export function addGuild(db, region, slug, name, src) {
  if (!slug) return;
  db.prepare(`INSERT INTO guilds (key, region, slug, name, src) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET name = COALESCE(excluded.name, name)`)
    .run(`${region}/${String(slug).toLowerCase()}`, region, String(slug).toLowerCase(), name ?? null, src);
}

// historique et fiches du site (hiscores.json, tiré chaque jour par la mise à jour du site, data/history pour l'historique).
// - historique : les jours que le relevé n'a pas lui-même entrent dans hist, jamais à la place d'un point du relevé ;
// - fiches : un joueur lu par le site mais pas encore par le relevé reçoit la fiche du site, avec SA date de lecture
//   (p.fetched) : la règle des 30 jours de Blizzard s'applique à cette date (purgeOld), et une fiche de plus de 30 jours
//   n'est pas reprise. Une fiche déjà lue par le relevé n'est jamais remplacée.
// Puis les gains (g1, g7) des fiches concernées sont recalculés. Le relevé n'a démarré que le 28/11 et ne lit pas les mêmes
// joueurs que le site : sans cela, les +1 gardés par le site depuis le 26/11 n'apparaissaient nulle part sur le serveur.
export async function importHistory(db, players, { today = dayOf(), batch = 2000, yieldFn = () => new Promise(r => setImmediate(r)) } = {}) {
  const ins = db.prepare('INSERT INTO hist (key, d, t, s, hk) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key, d) DO NOTHING');
  const fiche = db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, fails, guild, nf, sf, total, data, name, surname, cls, race, faction, gname)
      VALUES (?, ?, ?, 'site', 3, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET level = excluded.level, fetched = excluded.fetched, next_at = excluded.next_at, active_at = excluded.active_at,
      gone = 0, fails = 0, guild = excluded.guild, nf = excluded.nf, sf = excluded.sf, total = excluded.total, data = excluded.data,
      name = excluded.name, surname = excluded.surname, cls = excluded.cls, race = excluded.race, faction = excluded.faction, gname = excluded.gname
    WHERE chars.data IS NULL`);
  const touched = new Set(); let points = 0, fiches = 0;
  db.exec('BEGIN');
  try {
    for (const p of players ?? []) {
      if (!validCharKey(p?.key) || !Array.isArray(p.history)) continue;
      let lastMove = null, prev = null;
      for (const h of p.history) {
        const t = Date.parse(h?.d); if (!Number.isFinite(t) || h.t == null || !h.s) continue;
        const d = dayOf(t), cur = { t: h.t, s: h.s, ...(h.hk != null ? { hk: h.hk } : {}) };
        if (prev && moved(prev, cur)) lastMove = d; prev = cur;
        if (ins.run(p.key, d, h.t, JSON.stringify(h.s), h.hk ?? null).changes) { points++; touched.add(p.key); }
      }
      // fiche du site, seulement si le relevé ne l'a pas et si elle a moins de 30 jours
      const f = Number(p.fetched);
      if (Number.isInteger(f) && today - f <= CRAWL.KEEP_DAYS && p.total != null) {
        const { history, ...data } = p;
        const gkey = p.guild?.slug ? `${p.region}/${String(p.guild.slug).toLowerCase()}` : null;
        if (fiche.run(p.key, p.region || 'eu', p.slug ?? p.key.split('/')[1], p.level ?? 0, f, f, nextVisit(today, lastMove, false), lastMove, gkey,
          fold(p.name), fold(p.surname), p.total, JSON.stringify({ ...data, via: data.via ?? 'site', fromSite: true }),
          p.name ?? null, p.surname ?? null, p.classId ?? null, p.raceId ?? null, p.faction ?? null, p.guild?.name ?? null).changes) { fiches++; touched.add(p.key); }
      }
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  // index et gains des fiches concernées : par lots, le fil reste disponible entre deux lots
  const read = [...touched].filter(k => db.prepare('SELECT 1 FROM chars WHERE key = ? AND data IS NOT NULL').get(k));
  for (let i = 0; i < read.length; i += batch) {
    db.exec('BEGIN');
    try { for (const k of read.slice(i, i + batch)) indexChar(db, k); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
    await yieldFn();
  }
  return { points, fiches, chars: touched.size, reindexed: read.length };
}

// enregistre une fiche lue : point d'historique du jour, « actif » s'il a progressé, prochain passage
export function saveChar(db, player, today = dayOf()) {
  const pt = histPoint(player);
  const prev = db.prepare('SELECT t, s, hk FROM hist WHERE key = ? AND d < ? ORDER BY d DESC LIMIT 1').get(player.key, today);
  const prevPt = prev ? { t: prev.t, s: JSON.parse(prev.s), ...(prev.hk != null ? { hk: prev.hk } : {}) } : null;
  const old = db.prepare('SELECT active_at FROM chars WHERE key = ?').get(player.key);
  const active = moved(prevPt, pt) ? today : (old?.active_at ?? null);
  db.prepare('INSERT INTO hist (key, d, t, s, hk) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key, d) DO UPDATE SET t = excluded.t, s = excluded.s, hk = excluded.hk')
    .run(player.key, today, pt.t, JSON.stringify(pt.s), pt.hk ?? null);
  const gkey = player.guild?.slug ? `${player.region}/${player.guild.slug.toLowerCase()}` : null;
  db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, fails, guild, nf, sf, total, data)
      VALUES (?, ?, ?, 'site', 3, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET level = excluded.level, fetched = excluded.fetched, next_at = excluded.next_at, active_at = excluded.active_at,
      gone = 0, fails = 0, guild = excluded.guild, nf = excluded.nf, sf = excluded.sf, total = excluded.total, data = excluded.data`)
    .run(player.key, player.region, player.slug, player.level, today, today, nextVisit(today, active, !prevPt), active, gkey,
      fold(player.name), fold(player.surname), player.total, JSON.stringify(player));
  db.prepare('UPDATE chars SET name = ?, surname = ?, cls = ?, race = ?, faction = ?, gname = ? WHERE key = ?')
    .run(player.name ?? null, player.surname ?? null, player.classId ?? null, player.raceId ?? null, player.faction ?? null, player.guild?.name ?? null, player.key);
  if (gkey) addGuild(db, player.region, player.guild.slug, player.guild.name, 'char');
  indexChar(db, player.key);
  recordCaps(db, player, prevPt, pt, today);
  return { active: active != null && today - active <= CRAWL.ACTIVE_DAYS };
}
// introuvable (supprimé, renommé, sous le niveau 10) : conditions Blizzard, on efface tout ce qu'on savait
export function setMedia(db, key, media, today = dayOf()) {
  const row = db.prepare('SELECT data FROM chars WHERE key = ? AND data IS NOT NULL').get(key); if (!row) return;
  const p = JSON.parse(row.data), asset = k => media?.assets?.find(a => a.key === k)?.value ?? null;
  Object.assign(p, { avatar: asset('avatar'), inset: asset('inset'), render: asset('main-raw'), mediaAt: today });
  db.prepare('UPDATE chars SET data = ? WHERE key = ?').run(JSON.stringify(p), key);
}
export const needsMedia = (p, today = dayOf()) => !p.mediaAt || today - p.mediaAt >= 7;
export function goneChar(db, key, today = dayOf()) {
  db.prepare('UPDATE chars SET gone = ?, data = NULL, total = NULL, fetched = NULL, next_at = ?, nf = NULL, sf = NULL, name = NULL, surname = NULL, cls = NULL, race = NULL, faction = NULL, gname = NULL WHERE key = ?').run(today, today + CRAWL.GONE_RETRY, key);
  db.prepare('DELETE FROM hist WHERE key = ?').run(key);
  indexChar(db, key);
}
// ménage quotidien : rien de plus vieux que 30 jours
export function purgeOld(db, today = dayOf()) {
  const cut = today - CRAWL.KEEP_DAYS;
  db.prepare('DELETE FROM hist WHERE d < ?').run(cut);
  purgeCaps(db, cut);
  db.prepare('UPDATE chars SET data = NULL, total = NULL, fetched = NULL, nf = NULL, sf = NULL, name = NULL, surname = NULL, cls = NULL, race = NULL, faction = NULL, gname = NULL, next_at = ? WHERE fetched IS NOT NULL AND fetched < ?').run(today, cut);
  db.prepare('UPDATE chars SET gone = 0 WHERE gone > 0 AND next_at <= ?').run(today);   // introuvables : retentés après 30 jours
  db.prepare('DELETE FROM sk WHERE key IN (SELECT key FROM chars WHERE data IS NULL)').run();
  db.prepare('UPDATE chars SET rs = NULL, g1 = NULL, g7 = NULL, hk = NULL, prof = NULL WHERE data IS NULL AND rs IS NOT NULL').run();
}

// prochains travaux : d'abord la découverte, puis les relectures dues
// Ordre de lecture (28/11) : d'abord les relectures dues de ceux qui comptent (inscrits, Scout, guildes suivies, recherchés
// sur le site : prio ≤ 3, ou actifs ces 14 jours) — ce sont elles qui font les gains ; puis, à tour de rôle, la découverte de
// nouveaux personnages (sources sûres et niveaux hauts d'abord) et les autres relectures dues. Avant, la découverte passait
// toujours devant : avec des centaines de milliers d'inconnus, plus aucune relecture ne passait.
let pickTurn = 0;
export function pickWork(db, n, skip, today = dayOf()) {
  const out = [];
  const take = rows => { for (const r of rows) if (out.length < n && !skip.has(r.key)) out.push(r); };
  const lim = n + skip.size;
  take(db.prepare('SELECT key, region, slug FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ? AND (prio <= 3 OR active_at >= ?) ORDER BY prio, next_at LIMIT ?').all(today, today - CRAWL.ACTIVE_DAYS, lim));
  // découverte : inscrits et Scout d'abord, puis les plus hauts niveaux quelle que soit la source (28/11 : 1 370 niveaux 60
  // attendaient derrière 276 000 personnages de moins de 40 venus des guildes suivies)
  const fresh = () => {
    take(db.prepare('SELECT key, region, slug FROM chars WHERE fetched IS NULL AND gone = 0 AND prio <= 1 ORDER BY prio, level DESC LIMIT ?').all(lim));
    if (out.length < n) take(db.prepare('SELECT key, region, slug FROM chars WHERE fetched IS NULL AND gone = 0 ORDER BY level DESC, prio LIMIT ?').all(lim));
  };
  const due = () => take(db.prepare('SELECT key, region, slug FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ? ORDER BY next_at LIMIT ?').all(today, lim));
  for (const f of (pickTurn++ % 2 ? [due, fresh] : [fresh, due])) if (out.length < n) f();
  return out;
}
export function dueGuild(db, today = dayOf()) {
  return db.prepare('SELECT key, region, slug, src FROM guilds WHERE roster_at IS NULL OR roster_at <= ? ORDER BY roster_at IS NOT NULL, roster_at LIMIT 1').get(today - CRAWL.ROSTER_DAYS) ?? null;
}

// lectures pour le site
const hydrate = (db, row) => {
  const p = merged(db, row.key, JSON.parse(row.data));
  p.history = db.prepare('SELECT d, t, s, hk FROM hist WHERE key = ? ORDER BY d').all(row.key)
    .map(h => ({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), ...(h.hk != null ? { hk: h.hk } : {}) }));
  p.fetched = row.fetched;
  return p;
};
export function allPlayers(db) {
  const hist = new Map();
  for (const h of db.prepare('SELECT key, d, t, s, hk FROM hist ORDER BY key, d').iterate())
    (hist.get(h.key) ?? hist.set(h.key, []).get(h.key)).push({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), ...(h.hk != null ? { hk: h.hk } : {}) });
  const out = [];
  for (const r of db.prepare('SELECT key, data, fetched FROM chars WHERE data IS NOT NULL').iterate()) {
    const p = JSON.parse(r.data); p.history = hist.get(r.key) ?? []; p.fetched = r.fetched; out.push(p);
  }
  return out;
}
export function activePlayers(db, days = CRAWL.ACTIVE_DAYS, today = dayOf()) {
  return db.prepare('SELECT key, data, fetched FROM chars WHERE active_at >= ? AND data IS NOT NULL').all(today - days).map(r => hydrate(db, r));
}
export function charByKey(db, key) {
  const r = db.prepare('SELECT key, data, fetched FROM chars WHERE key = ? AND data IS NOT NULL').get(key);
  return r ? hydrate(db, r) : null;
}
// rs : le type de royaume choisi passe d'abord (un personnage pas encore lu prend le type de sa guilde)
export function searchChars(db, q, limit = 20, rs = 0) {
  const words = fold(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length || words[0].length < 2) return [];
  const [a, b] = words, hi = s => s + '\u{10FFFF}';
  const cols = 'c.key, c.region, c.slug, c.name, c.surname, c.level, c.cls, c.total, c.gname, c.data IS NOT NULL AS isread, COALESCE(c.rs, g.rs) AS rsx';
  const from = 'FROM chars c LEFT JOIN (SELECT key, MAX(rs) AS rs FROM gagg GROUP BY key) g ON g.key = c.guild', rsN = Number(rs) || 0;
  const rows = b
    ? db.prepare(`SELECT ${cols} ${from} WHERE c.nf = ? AND c.sf >= ? AND c.sf < ? AND c.gone = 0 ORDER BY (rsx = ?) DESC, isread DESC, c.total DESC, c.level DESC LIMIT ?`).all(a, b, hi(b), rsN, limit)
    : db.prepare(`SELECT ${cols} ${from} WHERE c.gone = 0 AND ((c.nf >= ? AND c.nf < ?) OR (c.sf >= ? AND c.sf < ?)) ORDER BY (rsx = ?) DESC, isread DESC, c.total DESC, c.level DESC LIMIT ?`).all(a, hi(a), a, hi(a), rsN, limit);
  return rows.map(r => ({ key: r.key, region: r.region, slug: r.slug, name: r.name, surname: r.surname, level: r.level, classId: r.cls, total: r.total, guild: r.gname, read: !!r.isread, rs: r.rsx ?? null }));
}
export function knownCounts(db, region) {
  const q = sql => db.prepare(sql).all(region);
  const base = "FROM chars WHERE region = ? AND gone = 0 AND cls IS NOT NULL";
  const n = db.prepare(`SELECT COUNT(*) AS n, SUM(level >= 60) AS l60 ${base}`).get(region);
  return {
    n: n.n ?? 0, lvl60: n.l60 ?? 0,
    classes: Object.fromEntries(q(`SELECT cls AS k, COUNT(*) AS n ${base} GROUP BY cls`).map(r => [r.k, r.n])),
    classes60: Object.fromEntries(q(`SELECT cls AS k, COUNT(*) AS n ${base} AND level >= 60 GROUP BY cls`).map(r => [r.k, r.n])),
    races: Object.fromEntries(q(`SELECT race AS k, COUNT(*) AS n ${base} AND race IS NOT NULL GROUP BY race`).map(r => [r.k, r.n])),
    factions: Object.fromEntries(q(`SELECT faction AS k, COUNT(*) AS n ${base} AND faction IS NOT NULL GROUP BY faction`).map(r => [r.k, r.n])),
    levels: q(`SELECT CASE WHEN level >= 60 THEN 60 ELSE (level / 10) * 10 END AS k, COUNT(*) AS n ${base} GROUP BY k`).map(r => ({ a: r.k, b: r.k === 60 ? 60 : r.k + 9, n: r.n })),
    guilds: db.prepare("SELECT COUNT(DISTINCT gname) AS n FROM chars WHERE region = ? AND gone = 0 AND gname IS NOT NULL").get(region).n,
  };
}
export function guildMembers(db, gkey) {
  const g = db.prepare('SELECT key, name, members, roster_at FROM guilds WHERE key = ?').get(gkey);
  const agg = db.prepare('SELECT rs, faction FROM gagg WHERE key = ? ORDER BY n DESC LIMIT 1').get(gkey);
  const region = gkey.split('/')[0];
  const rows = db.prepare(`SELECT key, name, surname, level, cls, race, faction, total, data IS NOT NULL AS isread FROM chars
    WHERE gone = 0 AND region = ? AND (guild = ? OR (guild IS NULL AND gname = ?)) ORDER BY total DESC, level DESC LIMIT 2000`).all(region, gkey, g?.name ?? '');
  return { key: gkey, name: g?.name ?? null, roster: g?.members ?? null, rosterAt: g?.roster_at ?? null, rs: agg?.rs ?? null, faction: agg?.faction ?? null,
    members: rows.map(r => ({ key: r.key, name: r.name, surname: r.surname, level: r.level, classId: r.cls, raceId: r.race, faction: r.faction, total: r.total, read: !!r.isread })) };
}
export function rankPage(db, region, page = 1, per = 50) {
  const n = db.prepare('SELECT COUNT(*) AS n FROM chars WHERE region = ? AND data IS NOT NULL').get(region).n;
  const rows = db.prepare('SELECT data FROM chars WHERE region = ? AND data IS NOT NULL ORDER BY total DESC, key LIMIT ? OFFSET ?').all(region, per, (page - 1) * per);
  return { total: n, page, per, rows: rows.map((r, i) => { const p = JSON.parse(r.data); return { r: (page - 1) * per + i + 1, key: p.key, name: p.name, surname: p.surname, level: p.level, classId: p.classId, total: p.total, guild: p.guild?.name ?? null }; }) };
}
export function crawlCounts(db, today = dayOf()) {
  const one = sql => db.prepare(sql).get(today - CRAWL.ACTIVE_DAYS)?.n ?? 0;
  return {
    known: db.prepare('SELECT COUNT(*) AS n FROM chars').get().n,
    read: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE data IS NOT NULL').get().n,
    waiting: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE fetched IS NULL AND gone = 0').get().n,
    due: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ?').get(today).n,
    gone: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE gone > 0').get().n,
    active: one('SELECT COUNT(*) AS n FROM chars WHERE active_at >= ?'),
    lvl60: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE data IS NOT NULL AND level >= 60').get().n,
    guilds: db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n,
    guildsDue: db.prepare('SELECT COUNT(*) AS n FROM guilds WHERE roster_at IS NULL OR roster_at <= ?').get(today - CRAWL.ROSTER_DAYS).n,
  };
}

// ---------------------------------------------------------------------------------------------- moteur
export function startCrawl({ stateDir, clientId, clientSecret, readRaw, log = console }) {
  mkdirSync(stateDir, { recursive: true });
  // démarrage chronométré, étape par étape (status().boot) : pour savoir ce qui retient le relevé après un redémarrage
  const boot = { startedAt: new Date().toISOString(), readyAt: null, ms: {} };
  const timed = async (k, fn) => { const t = Date.now(); try { return await fn(); } finally { boot.ms[k] = Date.now() - t; } };
  let t0 = Date.now();
  const db = openCrawlDb(join(stateDir, 'crawl.db'));
  boot.ms.open = Date.now() - t0;
  let target = CRAWL.RATE, rate = CRAWL.RATE, last429 = 0, bucket = 0, lastFill = Date.now(), tok = null, tokExp = 0, stopped = false, busy = 0, errors = 0, lastErr = null, refused = 0, manualWaiting = 0;
  const manualMin = new Array(60).fill(0);   // appels faits pour des visiteurs, par minute
  const minutes = new Array(60).fill(0), minuteOf = () => Math.floor(Date.now() / 60e3);
  let curMin = minuteOf();
  const count = (n, manual) => { if (n) tally('calls', n); const m = minuteOf(); while (curMin < m) { curMin++; minutes[curMin % 60] = 0; manualMin[curMin % 60] = 0; } minutes[m % 60] += n; if (manual) manualMin[m % 60] += n; };
  const manualLastMin = () => { count(0); return manualMin[curMin % 60] + manualMin[(curMin + 59) % 60]; };
  const callsLastHour = () => { count(0); return minutes.reduce((a, b) => a + b, 0); };
  const callsLast10 = () => { count(0); let n = 0; for (let i = 1; i <= 10; i++) n += minutes[(curMin - i + 60) % 60]; return n; };
  const inflight = new Set();
  const feed = []; let feedId = 0;
  const note = ev => { feed.push({ id: ++feedId, t: Date.now(), ...ev }); if (feed.length > 200) feed.shift(); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // seau de jetons : `rate` appels par seconde au plus. Un visiteur (recherche, fiche demandée) passe avant le relevé de fond,
  // qui lui cède la place tant qu'un appel de visiteur attend ; au-delà de HOUR_CAP sur l'heure, le fond s'arrête.
  async function take(n, manual = false) {
    if (manual) manualWaiting++;
    try {
      for (;;) {
        if (stopped) throw new Error('arrêté');
        if (!manual && (manualWaiting > 0 || callsLastHour() >= HOUR_CAP)) { await sleep(manualWaiting > 0 ? 100 : 5000); continue; }
        if (manual && callsLastHour() >= HOUR_MAX) throw new Error('limite Blizzard de l\'heure atteinte');
        const now = Date.now(); bucket = Math.min(rate * 2, bucket + (now - lastFill) / 1000 * rate); lastFill = now;
        if (rate > 0 && bucket >= n) { bucket -= n; count(n, manual); return; }
        await sleep(rate > 0 ? Math.max(50, (n - bucket) / rate * 1000) : 5000);
      }
    } finally { if (manual) manualWaiting--; }
  }
  // jeton refusé (Blizzard bloque, panne…) : pause qui double à chaque refus (30 s → 30 min), sans redemander entre-temps ;
  // les ouvriers attendent la fin de la pause au lieu de frapper à la porte en boucle
  let tokFails = 0, tokWait = 0;
  let light = 0;   // relectures légères (profil seul) depuis le démarrage
  let lastReadAt = null;   // dernière fiche lue (santé du relevé)
  const tokenPause = msg => Object.assign(new Error(msg), { tokenPause: true });
  // disjoncteur des appels Blizzard (crawl-lib.makeBreaker) et sonde de déblocage (toutes les 15 min)
  const brk = makeBreaker();
  // début du blocage gardé d'un redémarrage à l'autre (bandeau « relevé en pause » du site, alerte admin)
  const BLOCK_FILE = join(stateDir, 'blizzard.json');
  try { const b = JSON.parse(readFileSync(BLOCK_FILE, 'utf8')); if (b?.since) { brk.blocked = true; brk.blockedSince = b.since; } } catch { /* pas de blocage noté */ }
  const saveBlock = () => { try { if (brk.blocked && brk.blockedSince) writeFileSync(BLOCK_FILE, JSON.stringify({ since: brk.blockedSince })); else rmSync(BLOCK_FILE, { force: true }); } catch { /* disque */ } };
  const probe = { at: null, status: null, unblockedAt: null };
  const probeB = makeBackoff();   // sonde : 5 min, 10, 20… jusqu'à 6 h tant que Blizzard refuse ; 15 min quand tout va bien
  // pause décidée dans l'admin (crawlRate = 0) : tout est arrêté sauf une sonde 6 h après, puis toutes les 12 h.
  // Si elle passe : « accès rouvert » ; avec la reprise automatique (settings.autoResume, active sauf 0), le relevé repart
  // à 25 % du rythme d'avant (settings.resumeRate, sinon le dernier rythme non nul), +25 % par heure sans refus ;
  // au premier refus, retour en pause. États purs dans crawl-lib (pauseStart…), gardés d'un redémarrage à l'autre.
  const PAUSE_FILE = join(stateDir, 'pause.json');
  let pause = null;
  try { const p = JSON.parse(readFileSync(PAUSE_FILE, 'utf8')); if (Number.isFinite(p?.since)) pause = { phase: 'paused', ...p }; } catch { /* pas de pause notée */ }
  const savePause = () => { try { if (pause) writeFileSync(PAUSE_FILE, JSON.stringify(pause)); else rmSync(PAUSE_FILE, { force: true }); } catch { /* disque */ } };
  let adminRate = CRAWL.RATE, lastAdminRate = null, autoResume = true, resumeRate = null;
  const fullRate = () => resumeRate || pause?.full || lastAdminRate || CRAWL.RATE;
  // refus de Blizzard pendant la reprise automatique : retour immédiat en pause (sonde 6 h plus tard)
  function refusal(status) {
    if (pause?.phase !== 'resuming' && pause?.phase !== 'running') return;
    pause = pauseRefused(pause, { now: Date.now(), status }); savePause(); applyTarget();
    log.warn(`Blizzard refuse (${status}) pendant la reprise automatique : relevé remis en pause, sonde le ${new Date(pauseNextProbe(pause)).toISOString()}`);
    note({ type: 'blizzard', state: 'repaused', status });
    scheduleProbe(pauseNextProbe(pause) - Date.now());
  }
  // compteurs du jour (UTC) : appels, refus 429, échecs (403, 5xx, réseau, jeton), sondes — pour voir l'effet de l'attente
  const daily = { day: dayOf(), calls: 0, refused: 0, fails: 0, probes: 0 };
  const tally = (k, n = 1) => { const d = dayOf(); if (d !== daily.day) Object.assign(daily, { day: d, calls: 0, refused: 0, fails: 0, probes: 0 }); daily[k] += n; };
  const pauseUntil = () => Math.max(tokWait, brk.until);
  const UA = 'Dropamine/1.0 (+https://dropamine.app)';   // le relevé se nomme auprès de Blizzard
  const TOKEN_URLS = ['https://oauth.battle.net/token', 'https://eu.battle.net/oauth/token', 'https://us.battle.net/oauth/token'];
  async function tokenFetch() {
    let res = null;
    for (const u of TOKEN_URLS) {
      try { res = await fetch(u, { method: 'POST', signal: AbortSignal.timeout(20e3), headers: { 'User-Agent': UA, Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64') },
        body: new URLSearchParams({ grant_type: 'client_credentials' }) }); }
      catch { continue; }
      if (res.status !== 403) return res;   // adresse refusée : la suivante
    }
    return res ?? { ok: false, status: 0 };
  }
  async function token() {
    if (tok && Date.now() < tokExp) return tok;
    if (Date.now() < tokWait) throw tokenPause('jeton Blizzard en pause');
    const res = await tokenFetch();
    if (!res.ok) {
      tokFails++; tally('fails');
      const ra = retryAfterMs(res.headers?.get?.('retry-after'));
      tokWait = Date.now() + Math.max(backoffDelay(tokFails), ra);
      brk.fail(res.status, Date.now(), ra); refusal(`jeton ${res.status}`);
      log.warn(`jeton Blizzard refusé (${res.status}), nouvel essai dans ${Math.round((tokWait - Date.now()) / 1000)} s`);
      throw tokenPause(`jeton Blizzard refusé (${res.status})`);
    }
    tokFails = 0;
    const j = await res.json(); tok = j.access_token; tokExp = Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000;
    return tok;
  }
  async function get(region, path, manual = false) {
    if (!brk.allow()) throw tokenPause('Blizzard en pause (disjoncteur)');
    await take(1, manual);
    const sep = path.includes('?') ? '&' : '?';
    const url = `https://${region}.api.blizzard.com${path}${sep}namespace=profile-forever-${region}&locale=${LOCALE[region] || 'en_US'}`;
    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try { res = await fetch(url, { headers: { Authorization: `Bearer ${await token()}`, 'User-Agent': UA }, signal: AbortSignal.timeout(20e3) }); }
      catch (err) { if (!err.tokenPause) { brk.fail(0); tally('fails'); refusal('réseau'); } throw err; }   // réseau, délai dépassé (le jeton compte déjà de son côté)
      if (res.status === 404) { brk.ok(); return null; }
      if (res.status === 401) { tok = null; continue; }
      if (res.status === 429) {
        refused++; tally('refused'); last429 = Date.now(); refusal(429); note({ type: 'refused', rate: slowDown(rate) }); rate = slowDown(rate);   // Blizzard freine : débit divisé par deux
        const ra = retryAfterMs(res.headers.get('retry-after'));
        if (ra > 10e3) { brk.fail(429, Date.now(), ra); throw tokenPause(`${region}${path} → 429, Retry-After ${Math.round(ra / 1000)} s`); }   // longue attente demandée : pause de tout le relevé
        await sleep(Math.max(ra, 2000 * (attempt + 1))); continue;
      }   // Blizzard freine : débit divisé par deux
      if (!res.ok) {
        if (res.status === 403 || res.status >= 500) {
          tally('fails'); refusal(res.status);
          if (brk.fail(res.status, Date.now(), retryAfterMs(res.headers.get('retry-after')))) { log.warn(`Blizzard : ${brk.fails} échecs d'affilée (${res.status}), pause jusqu'à ${new Date(brk.until).toISOString()}`); note({ type: 'blizzard', state: 'pause', status: res.status }); }
          throw tokenPause(`${region}${path} → ${res.status}`);
        }
        throw new Error(`${region}${path} → ${res.status}`);
      }
      brk.ok();
      return res.json();
    }
    throw new Error(`${region}${path} → trop de requêtes`);
  }
  async function readChar(w, manual = false) {
    const base = `/profile/wow/character/${encodeURIComponent(w.slug)}`;
    const profile = await get(w.region, base, manual);
    if (!profile) { goneChar(db, w.key); note({ type: 'gone', key: w.key, manual }); return; }
    const old = db.prepare('SELECT data FROM chars WHERE key = ? AND data IS NOT NULL').get(w.key);
    const prev = old ? JSON.parse(old.data) : null;
    if (!manual && unchangedSince(prev, profile)) {   // pas connecté depuis : 1 appel au lieu de 5
      const same = refreshFromProfile(prev, profile);
      saveChar(db, same); light++; lastReadAt = new Date().toISOString();
      note({ type: 'char', key: same.key, name: same.name, surname: same.surname, cls: same.classId, level: same.level, total: same.total,
        guild: same.guild?.name ?? null, faction: same.faction ?? null, rs: same.rulesetId ?? null, active: false, manual, first: false, light: true });
      return;
    }
    const [professions, equipment, statistics, achStats] = await Promise.all([
      get(w.region, `${base}/professions`, manual), get(w.region, `${base}/equipment`, manual), get(w.region, `${base}/statistics`, manual), get(w.region, `${base}/achievements/statistics`, manual)]);
    const player = crawlPlayer(w.region, w.slug, { profile, professions, equipment, statistics, achStats });
    if (prev?.mediaAt) Object.assign(player, { avatar: prev.avatar, inset: prev.inset, render: prev.render, mediaAt: prev.mediaAt });
    const { active } = saveChar(db, player); lastReadAt = new Date().toISOString();
    note({ type: 'char', key: player.key, name: player.name, surname: player.surname, cls: player.classId, level: player.level, total: player.total,
      guild: player.guild?.name ?? null, faction: player.faction ?? null, rs: player.rulesetId ?? null, active, manual, first: !prev });
    if (active && needsMedia(player)) setMedia(db, w.key, await get(w.region, `${base}/character-media`).catch(() => null));
  }
  async function readGuild(g) {
    const roster = await get(g.region, `/data/wow/guild/${encodeURIComponent(g.slug)}/roster`);
    const members = rosterMembers(g.region, roster);
    addChars(db, members.map(m => ({ ...m, gkey: g.key })), g.src === 'follow' ? 'follow' : 'guild');
    db.prepare('UPDATE guilds SET roster_at = ?, members = ? WHERE key = ?').run(dayOf(), roster ? (roster.members ?? []).length : 0, g.key);
    note({ type: 'guild', key: g.key, name: roster?.guild?.name ?? g.slug, faction: roster?.guild?.faction?.type ?? null, members: members.length });
  }
  // une tâche à la fois par « ouvrier » ; une liste de guilde toutes les 4 tâches, pour que la boule de neige grossisse
  let turn = 0;
  async function worker() {
    while (!stopped) {
      if (rate <= 0) { await sleep(10e3); continue; }
      try {
        const g = turn++ % 2 === 0 ? dueGuild(db) : null;
        if (g && !inflight.has(g.key)) { inflight.add(g.key); busy++; try { await readGuild(g); } finally { inflight.delete(g.key); busy--; } continue; }
        const [w] = pickWork(db, 1, inflight);
        if (!w) { const g2 = dueGuild(db); if (g2 && !inflight.has(g2.key)) { inflight.add(g2.key); busy++; try { await readGuild(g2); } finally { inflight.delete(g2.key); busy--; } } else await sleep(30e3); continue; }
        inflight.add(w.key); busy++;
        try { await readChar(w); }
        catch (err) {
          if (err.tokenPause) { await sleep(Math.max(5e3, Math.min(15 * 60e3, pauseUntil() - Date.now()))); continue; }   // pas la faute du personnage : on attend
          errors++; lastErr = `${new Date().toISOString()} ${err.message}`; log.warn('relevé : lecture en échec :', err.message);
          db.prepare('UPDATE chars SET fails = fails + 1, next_at = ? WHERE key = ?').run(dayOf() + 1, w.key);   // réessayé demain
        } finally { inflight.delete(w.key); busy--; }
      } catch (err) {
        if (stopped) return;
        if (err.tokenPause) { lastErr = `${new Date().toISOString()} ${err.message}`; await sleep(Math.max(5e3, Math.min(15 * 60e3, pauseUntil() - Date.now()))); continue; }
        errors++; lastErr = `${new Date().toISOString()} ${err.message}`; await sleep(5e3);
      }
    }
  }
  // graines : ce que le site connaît déjà (inscrits, Scout, guildes suivies, file d'attente, joueurs publiés)
  async function seed() {
    try {
      const [registry, scouted, follow, queue] = await Promise.all([readRaw('data/registry.json', {}), readRaw('data/scouted.json', {}), readRaw('data/guilds.json', {}), readRaw('data/queue.json', {})]);
      const regKeys = (registry.characters ?? []).map(k => String(k).includes('/') ? String(k).toLowerCase() : 'eu/' + String(k).toLowerCase());
      addChars(db, regKeys.map(key => ({ key })), 'reg');
      addChars(db, Object.entries(scouted.players ?? {}).filter(([, v]) => (v.l ?? 0) >= CRAWL.MIN_LEVEL).map(([key, v]) => ({ key, level: v.l })), 'scout');
      db.exec('BEGIN');   // des dizaines de milliers de guildes : une seule transaction
      try { for (const g of follow.guilds ?? []) { const [r, s] = String(g).toLowerCase().split('/'); addGuild(db, r, s, null, 'follow'); } db.exec('COMMIT'); }
      catch (err) { db.exec('ROLLBACK'); throw err; }
      addChars(db, Object.entries(queue.players ?? {}).map(([key, v]) => ({ key, level: v.l })), 'site');
      const site = await fetch('https://dropamine.app/data/hiscores.json').then(r => r.ok ? r.json() : null).catch(() => null);
      if (site?.players) {
        addChars(db, site.players.map(p => ({ key: p.key, level: p.level })), 'site');
        // une seule transaction : hors transaction, chaque guilde était validée une par une sur le disque réseau
        // (28/11 : 421 s de démarrage, le relevé ne répondait pas pendant ce temps)
        db.exec('BEGIN');
        try { for (const p of site.players) if (p.guild?.slug) addGuild(db, p.region || 'eu', p.guild.slug, p.guild.name, 'site'); db.exec('COMMIT'); }
        catch (err) { db.exec('ROLLBACK'); throw err; }
        const stamp = String(site.updated ?? '');
        if (!stamp || db.prepare("SELECT v FROM meta WHERE k = 'siteImport'").get()?.v !== stamp) try {
          const r = await importHistory(db, site.players);
          log.info?.(`site : ${r.points} points d'historique, ${r.fiches} fiches, ${r.reindexed} recalculées`);
          if (stamp) db.prepare("INSERT INTO meta (k, v) VALUES ('siteImport', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(stamp);
        }
        catch (err) { log.warn('historique du site :', err.message); }
      }
      db.prepare("INSERT INTO meta (k, v) VALUES ('seeded', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(new Date().toISOString());
      if (!db.prepare("SELECT v FROM meta WHERE k = 'since'").get()) db.prepare("INSERT INTO meta (k, v) VALUES ('since', ?)").run(String(dayOf()));
    } catch (err) { log.warn('relevé serveur, graines :', err.message); }
  }
  // réglages (page admin, data/settings.json) : crawlRate = appels par seconde, 0 = arrêté
  async function settings() {
    try { const s = await readRaw('data/settings.json', {}); forum.id = Number.isInteger(s.blizzardThread) ? s.blizzardThread : null; 
      autoResume = s.autoResume !== 0; resumeRate = Number.isInteger(s.resumeRate) && s.resumeRate > 0 ? Math.min(CRAWL.RATE_MAX, s.resumeRate) : null;
      if (Number.isFinite(s.crawlRate)) { adminRate = Math.max(0, Math.min(CRAWL.RATE_MAX, s.crawlRate)); if (adminRate > 0) lastAdminRate = adminRate; syncPause(); applyTarget(); } }
    catch { /* on garde le réglage courant */ }
  }
  const timers = [];
  // inscrits (données riches publiées chaque jour par la mise à jour du site) : réindexés quand ils changent
  async function overlay() {
    try {
      const reg = await fetch('https://dropamine.app/data/reg.json', { signal: AbortSignal.timeout(60e3) }).then(r => r.ok ? r.json() : null);
      if (!reg) return;
      const keys = loadOverlay(db, reg);
      db.exec('BEGIN'); try { for (const k of keys) indexChar(db, k); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; }
    } catch (err) { log.warn('inscrits (reg.json) :', err.message); }
  }
  // Score global : refait pour tout le monde toutes les 30 min (quelques secondes ; seul le relevé attend, jamais le site)
  let pendingFull = true;   // premier passage complet, puis seulement les nouveaux
  function scores() { try { const n = refreshPending(db, pendingFull); if (pendingFull) log.info?.(`en attente d'armurerie : ${n} rangés par type`); pendingFull = false; } catch (err) { log.warn('en attente :', err.message); }
    try { const t = Date.now(), n = computeScores(db); log.info?.(`score global : ${n} personnages, ${Date.now() - t} ms`); } catch (err) { log.warn('score global :', err.message); } }
  // Sonde (toutes les 15 min, une seule requête) : la passerelle d'API répond-elle au serveur ? Sans clé, elle renvoie
  // 404 quand elle est joignable et 403 quand elle refuse l'adresse ; si elle répond, on reprend un jeton.
  // reprise en douceur (28/11) : pendant les 2 h qui suivent le retour de l'accès Blizzard, 2 appels / s au plus
  const softTarget = () => (probe.unblockedAt && Date.now() - Date.parse(probe.unblockedAt) < 2 * 3600e3) ? Math.min(target, CRAWL.SOFT_RATE) : target;
  // Suivi du fil ouvert sur le forum API de Blizzard (data/settings.json → blizzardThread) : toutes les 30 min, réponses,
  // dernière date, et si le staff Blizzard a répondu. Le forum n'est pas derrière la passerelle bloquée.
  const forum = { id: null, url: null, posts: null, lastAt: null, lastBy: null, staff: false, excerpt: null, checkedAt: null };
  async function watchForum() {
    if (!forum.id) return;
    try {
      const res = await fetch(`https://us.forums.blizzard.com/en/blizzard/t/${forum.id}.json`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20e3) });
      if (!res.ok) return;
      const j = await res.json(), posts = j.post_stream?.posts ?? [], last = posts[posts.length - 1];
      const before = forum.posts;
      Object.assign(forum, { url: `https://us.forums.blizzard.com/en/blizzard/t/${j.slug}/${forum.id}`, posts: j.posts_count ?? posts.length, lastAt: j.last_posted_at ?? null,
        lastBy: last?.username ?? null, staff: posts.some(p => p.staff || p.moderator || p.admin), checkedAt: new Date().toISOString(),
        excerpt: last && (j.posts_count ?? 1) > 1 ? String(last.cooked ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240) : null });
      if (before != null && forum.posts > before) note({ type: 'blizzard', state: 'forum', posts: forum.posts, staff: forum.staff });
    } catch { /* forum injoignable : on garde la dernière lecture */ }
  }
  let probing = false;
  async function probeBlizzard(force = false) {
    if (probing) return;   // jamais deux sondes en même temps
    if (!force && !(brk.blocked || tokFails > 0 || rate <= 0 || brk.fails > 0)) { probeB.ok(); return; }
    const was = brk.blocked || tokFails > 0;
    probing = true; probe.at = new Date().toISOString(); tally('probes');
    try {
      const gw = await fetch('https://eu.api.blizzard.com/data/wow/token/index', { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20e3) });
      probe.status = gw.status;
      if (gw.status === 429 || gw.status >= 500) { tally('fails'); probeB.fail(gw.status, Date.now(), retryAfterMs(gw.headers.get('retry-after'))); return; }
      if (gw.status === 403) {
        tally('fails'); probeB.fail(403, Date.now(), retryAfterMs(gw.headers.get('retry-after')));
        if (!brk.blocked) { brk.blocked = true; brk.blockedSince = Date.now(); note({ type: 'blizzard', state: 'blocked', status: 403 }); }
        saveBlock();
        log.warn('Blizzard : la passerelle refuse toujours le serveur (403)');
        return;
      }
      const res = await tokenFetch();
      if (!res.ok) { probe.status = 'jeton ' + res.status; tally('fails'); probeB.fail(res.status, Date.now(), retryAfterMs(res.headers?.get?.('retry-after'))); return; }
      const j = await res.json(); tok = j.access_token; tokExp = Date.now() + Math.max(60, (j.expires_in ?? 3600) - 300) * 1000;
      tokFails = 0; tokWait = 0; brk.ok(); probeB.ok(); saveBlock();
      if (was) { probe.unblockedAt = new Date().toISOString(); rate = Math.min(rate, softTarget()); log.info?.('Blizzard : accès rétabli (reprise à 2 / s pendant 2 h)'); note({ type: 'blizzard', state: 'ok' }); }
      return true;
    } catch (err) { probe.status = 'réseau'; tally('fails'); probeB.fail(0); }
    finally { probing = false; }
  }
  // prochaine sonde : en pause, à l'heure fixée (6 h puis 12 h) ; sinon à la fin de l'attente progressive si Blizzard refuse,
  // ou dans 15 min. Un seul minuteur, recalculé quand la pause commence ou finit.
  let probeTimer = null, probeStarted = false;
  const nextPausedProbe = () => pauseNextProbe(pause);
  const paused = () => pause?.phase === 'paused';
  function scheduleProbe(wait) {
    if (!probeStarted) return;
    if (probeTimer) clearTimeout(probeTimer);
    probeTimer = setTimeout(probeLoop, Math.max(0, wait)); probeTimer.unref?.();
  }
  function probeLoop() {
    probeTimer = null; probeStarted = true;
    if (paused()) {
      const at = nextPausedProbe();
      if (Date.now() < at) return scheduleProbe(at - Date.now());
      let ok = false;
      return probeBlizzard(true).then(r => { ok = r === true; }, () => {}).finally(() => {
        if (!paused()) return scheduleProbe(0);   // pause levée pendant la sonde
        pause = pauseProbed({ ...pause, full: fullRate() }, { ok, status: probe.status, now: Date.now(), auto: autoResume });
        if (ok) {
          note({ type: 'blizzard', state: 'reopened' });
          if (pause.phase === 'resuming') { applyTarget(); log.warn(`Blizzard : accès rouvert, reprise automatique à ${pauseRate(pause)} / s (palier 1, rythme visé ${pause.full} / s)`); note({ type: 'blizzard', state: 'resumed', rate: pauseRate(pause) }); }
          else log.warn('Blizzard : accès rouvert pendant la pause ; reprise automatique coupée, le relevé attend l\'admin');
        } else log.warn(`Blizzard : sonde de la pause refusée (${probe.status}), prochaine le ${new Date(nextPausedProbe()).toISOString()}`);
        savePause();
        scheduleProbe(paused() ? nextPausedProbe() - Date.now() : 15 * 60e3);
      });
    }
    probeBlizzard().catch(() => {}).finally(() => {
      if (paused()) return scheduleProbe(nextPausedProbe() - Date.now());
      scheduleProbe(probeB.fails ? Math.max(60e3, probeB.until - Date.now()) : 15 * 60e3);
    });
  }
  // rythme visé : celui de l'admin, ou celui de la pause / reprise automatique tant que l'admin laisse 0
  function applyTarget() {
    target = pause ? pauseRate(pause) : adminRate;
    rate = Date.now() - last429 > 10 * 60e3 ? softTarget() : Math.min(rate, softTarget());
    if (target <= 0) rate = 0;
  }
  // réglage lu (démarrage, puis toutes les 10 min) : début ou fin de la pause, reprise automatique coupée
  function syncPause() {
    const now = Date.now();
    if (adminRate <= 0 && !pause) { pause = pauseStart(now, fullRate()); savePause(); log.warn(`relevé en pause (admin) : sonde le ${new Date(nextPausedProbe()).toISOString()}`); scheduleProbe(nextPausedProbe() - now); }
    else if (adminRate > 0 && pause) { pause = null; savePause(); log.warn('relevé repris par l\'admin (fin de la pause)'); scheduleProbe(0); }
    else if (pause && !paused() && !autoResume) { pause = pauseStart(now, pause.full, pause); savePause(); log.warn('reprise automatique coupée dans l\'admin : relevé remis en pause'); scheduleProbe(nextPausedProbe() - now); }
  }
  // palier de la reprise : +25 % par heure sans refus
  function resumeTick() {
    if (pause?.phase !== 'resuming') return;
    const step = pause.step; pause = pauseTick(pause, Date.now());
    if (pause.step !== step) { savePause(); applyTarget(); log.warn(`reprise automatique : palier ${pause.step}, ${pauseRate(pause)} / s${pause.phase === 'running' ? ' (rythme d\'avant atteint)' : ''}`); }
  }
  function guildsAgg() { try { refreshGuilds(db); } catch (err) { log.warn('guildes agrégées :', err.message); } }
  (async () => {
    await timed('settings', settings); await timed('seed', seed); await timed('purge', () => purgeOld(db));
    // index des classements : refait en entier si sa version a changé (par lots, le fil reste disponible)
    if (indexStale(db)) await timed('reindex', async () => { try { const n = await reindexAll(db); log.info?.(`index des classements : ${n} personnages`); } catch (err) { log.warn('index des classements :', err.message); } });
    await timed('caps', () => { try { const n = backfillCaps(db); if (n) log.info?.(`caps (page Stats) : ${n} amorcés depuis l'historique`); } catch (err) { log.warn('caps :', err.message); } });
    probeLoop(); watchForum();
    await timed('overlay', overlay); await timed('guilds', guildsAgg);
    boot.readyAt = new Date().toISOString();
    log.info?.(`relevé prêt : ${JSON.stringify(boot.ms)}`);
    // score global et « en attente » : 2 min après le démarrage, pas avant (le relevé et /hs/status répondent tout de suite)
    timers.push(setTimeout(scores, 120e3));
    timers.push(setInterval(overlay, 3600e3), setInterval(() => watchForum(), 30 * 60e3), setInterval(guildsAgg, 10 * 60e3), setInterval(scores, 30 * 60e3));
    timers.push(setInterval(() => { resumeTick(); rate = speedUp(rate, softTarget(), Date.now() - last429); }, 60e3), setInterval(settings, 10 * 60e3), setInterval(seed, 6 * 3600e3), setInterval(() => purgeOld(db), 6 * 3600e3));
    timers.forEach(t => t.unref?.());
    for (let i = 0; i < CRAWL.WORKERS; i++) worker();   // 28/11 : 4 au lieu de 12, trafic régulier
  })();
  return {
    db,
    status() {
      const c = crawlCounts(db), calls = callsLastHour();
      const manual = manualLastMin();
      const perMin = Array.from({ length: 30 }, (_, i) => minutes[(curMin - 29 + i + 60) % 60]);
      return { ...c, rate, target, perHour: Math.round(rate * 3600), callsLastHour: calls, refused, busy, errors, lastErr,
        tokenPausedUntil: tokWait > Date.now() ? new Date(tokWait).toISOString() : null, lightReads: light, lastReadAt,
        blizzard: { forum: forum.id ? { ...forum } : null, ...brk.state(), tokenPaused: tokWait > Date.now(), probeAt: probe.at, probeStatus: probe.status, unblockedAt: probe.unblockedAt,
          probeBackoff: probeB.state(), tokenBackoff: { fails: tokFails, nextAt: tokWait > Date.now() ? new Date(tokWait).toISOString() : null },
          pause: pause ? { phase: pause.phase, since: new Date(pause.since).toISOString(), nextProbeAt: paused() ? new Date(nextPausedProbe()).toISOString() : null,
            lastProbeAt: pause.lastProbe ? new Date(pause.lastProbe).toISOString() : null, lastStatus: pause.lastStatus, reopenedAt: pause.reopenedAt,
            resumedAt: pause.resumedAt, step: pause.step, rate: pauseRate(pause), full: pause.full, nextStepAt: pause.nextStepAt ? new Date(pause.nextStepAt).toISOString() : null,
            refusedAt: pause.refusedAt, refusedStatus: pause.refusedStatus, cycles: pause.cycles ?? 0, autoResume } : null },
        today: { ...daily, day: isoDay(daily.day) },
        mode: regMode({ rate, target, hourCalls: calls, manualLastMin: manual }), manualLastMin: manual, perMin, last429: last429 ? new Date(last429).toISOString() : null,
        boot, etaHours: crawlEta(c.waiting, callsLast10() * 6), since: Number(db.prepare("SELECT v FROM meta WHERE k = 'since'").get()?.v ?? 0) || null,
        seeded: db.prepare("SELECT v FROM meta WHERE k = 'seeded'").get()?.v ?? null };
    },
    active: days => activePlayers(db, days),
    all: () => allPlayers(db),
    char: key => charByKey(db, key),
    search: (q, limit, rs) => searchChars(db, q, limit, rs),
    rsinfo: region => ({ region, ...rulesetCounts(db, region) }),
    rankList: o => rankList(db, o),
    guilds: o => guildList(db, o),
    guildSkills: o => guildSkillList(db, o),
    wall: o => wall(db, { ...o, today: dayOf() }),
    weekSkill: o => weekSkill(db, { ...o, today: dayOf() }),
    quantiles: o => quantiles(db, o),
    compare: o => compare(db, o),
    scoreParts: k => scoreParts(db, k),
    pending: o => pendingList(db, o),
    movers: o => movers(db, { ...o, today: dayOf() }),
    meDash: keys => meDash(db, keys, k => charByKey(db, k)),
    ranksOf: (key, skills) => ranksOf(db, key, skills),
    guildFull: gkey => guildFull(db, gkey),
    pickRs: (region, rs) => pickRs(db, region, rs),
    rank: (region, page, per) => rankPage(db, region, page, per),
    add: (items, src) => addChars(db, items, src),
    async readNow(key) {
      const known = charByKey(db, key); if (known) return known;
      const row = db.prepare('SELECT region, slug FROM chars WHERE key = ? AND gone = 0').get(key);
      if (!row || rate <= 0 || inflight.has(key)) return null;
      inflight.add(key);
      try { await readChar({ key, region: row.region, slug: row.slug }, true); } finally { inflight.delete(key); }
      return charByKey(db, key);
    },
    known: region => knownCounts(db, region),
    guild: gkey => guildMembers(db, gkey),
    feed: since => feed.filter(x => x.id > (since || 0)),
    // recherche directe : un joueur que le relevé ne connaît pas encore est lu tout de suite chez Blizzard (5 appels)
    async lookup(region, name) {
      const slug = lookupSlug(name); if (!slug || rate <= 0) return null;   // relevé coupé dans l'admin : pas d'appel Blizzard
      const key = charKey(region, slug);
      const known = charByKey(db, key); if (known) return known;
      if (inflight.has(key)) { for (let i = 0; i < 40 && inflight.has(key); i++) await sleep(500); return charByKey(db, key); }
      addChars(db, [{ key }], 'scout');
      inflight.add(key);
      try { await readChar({ key, region, slug }, true); } finally { inflight.delete(key); }
      return charByKey(db, key);
    },
    stop() { stopped = true; timers.forEach(clearInterval); },
  };
}
