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
import { createHash } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';
import { heapInfo } from './mem-watch.mjs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { openStats, recordCaps, backfillCaps, purgeCaps, wall, weekSkill, quantiles, compare, computeScores, scoreParts, openPending, refreshPending, pendingList , scoreApply, pendingApply, scoreComputeSliced, pendingComputeSliced, skTypes, skSkills } from './hs-stats.mjs';
import { makeSlicer, txSliced, setAutoCheckpoint } from './slices.mjs';
import { rowsSliced, groupSliced, countTree, cmpSql } from './read-slices.mjs';
import { hcState, addonDeath, profileSignals, makeHcWatch, normRulesetList } from './hardcore.mjs';
import { openPop, popApply } from './pop-lib.mjs';
import { rankMarks } from './hs-index.mjs';
import { skFor, dropScorePointer } from './score-db.mjs';
import { makeScheduler } from './scheduler.mjs';
import { RULESETS, setRulesets, openIndex, indexChar, setWriteDiff, writeDiffOn, indexStale, reindexAll, loadOverlay, refreshGuilds, rulesetCounts, ovKeys, pickRs, rankList, guildList, guildSkillList, guildFull, guildTop, movers, meDash, merged, ranksOf , guildsApply , guildsComputeSliced, guildsApplySliced, AT_NONE } from './hs-index.mjs';
import { AUTO, makeGuildPhotos } from './guild-photo.mjs';
import { schedGap, SCHED_429_MS, SCHED_MAX, BLIZZARD_LIMIT, SLOTS, onSlots, nextSlot as slotAfter, makeTaskTimes, TIER, tierTick, tierNextAt, netRecoverDecision, FALLBACK, fallbackDecision, makeCounter24, callKind, HOT, hotNext, progressed, sanitizeHk, CRAWL, SRC_PRIO, dayOf, isoDay, charKey, validCharKey, nextVisit, rosterMembers, crawlPlayer, histPoint, moved, discoverOrder, crawlEta, lookupSlug, HOUR_CAP, HOUR_MAX, GUARD, paceGap, budgetAllows, lookupAllowed, tokenDecision, tokenLife, TOKEN_BAD, REFRESH, refreshAllowed, bossStats, RAID_OPEN, RAID_WATCH, PAUSE_PROBE, RESUME, slowDown, speedUp, regMode, makeBreaker, unchangedSince, refreshFromProfile, makeBackoff, backoffDelay, retryAfterMs, pauseStart, pauseNextProbe, pauseProbed, pauseRate, pauseTick, pauseRefused, laneRates, brakeStep, dayCapOf, BRAKE, recoveryStart, recoveryTick, egressDecision, makeAutoLog, isIPv4, BLOCKED_EGRESS, localRetryDelay, isRefusal, gatewayUp } from './crawl-lib.mjs';
import { makeBnet, relayRetry, pauseAfter429 } from './lib.mjs';
import { packData, parseData, withUnz, setDataZ } from './zdata.mjs';

const LOCALE = { eu: 'fr_FR', us: 'en_US', tw: 'zh_TW' };
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const WARM_MS = 180e3, WARM_STEP_MS = 15e3;   // 16/12 (E4) : montée en douceur après un démarrage
// 16/12 (E3, DEV PERF) : busy_timeout posé en tête, avant les migrations (elles tournaient à busy_timeout 0)
export function openCrawlDb(file) {
  const db = withUnz(new DatabaseSync(file));   // unz(data) : fiches compressées (zdata.mjs)
  db.exec(`
    PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -16384;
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
  for (const col of ['name TEXT', 'surname TEXT', 'cls INTEGER', 'race INTEGER', 'faction TEXT', 'gname TEXT', 'hot_at INTEGER', 'hot_n INTEGER DEFAULT 0',
    'hc INTEGER DEFAULT 0', 'hc_mode TEXT', 'hc_state TEXT', 'alive_at INTEGER', 'dead_at INTEGER']) {   // Hardcore (préparation, 30/11)
    try { db.exec(`ALTER TABLE chars ADD COLUMN ${col}`); } catch { /* déjà là */ }
  }
  db.exec('CREATE INDEX IF NOT EXISTS chars_known ON chars (region, cls)');
  // 03/12 (allègement, audit EXPLAIN QUERY PLAN de toutes les requêtes : server/bench/index-drop.mjs) : chars_hot (hot_at, 2,2 M
  // d'entrées) ne servait plus qu'à COUNT(*) ; les relectures rapprochées passent par chars_pick_hot (partiel, INDEXED BY). Supprimé.
  db.exec('DROP INDEX IF EXISTS chars_hot');
  // 30/11 (gains suspects) : r = 1 si le point vient d'une lecture complète (sinon : lecture légère, recopie de la fiche, ou import) ;
  // ll = dernière connexion (ms) vue à cette lecture : un gain ne vaut « un jour » que si les connexions des deux points sont proches
  { const hc = db.prepare("SELECT name FROM pragma_table_info('hist')").all().map(r => r.name); if (!hc.includes('r')) db.exec('ALTER TABLE hist ADD COLUMN r INTEGER'); if (!hc.includes('ll')) db.exec('ALTER TABLE hist ADD COLUMN ll INTEGER'); }
  // Hardcore (préparation, 30/11) : morts vues par l'API (source api) ou remontées par l'addon (source addon), rien de public
  db.exec(`CREATE TABLE IF NOT EXISTS hc_deaths (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT, region TEXT, name TEXT, level INTEGER, cls INTEGER,
      race INTEGER, guild TEXT, mode TEXT, alive_at INTEGER, dead_at INTEGER, logout_at INTEGER, signal TEXT, confirmed INTEGER DEFAULT 0,
      zone TEXT, cause TEXT, at INTEGER, source TEXT NOT NULL DEFAULT 'api', created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS hc_deaths_key ON hc_deaths (key);
    -- relectures selon l'intérêt (30/11) : fiches ouvertes sur le site (seen) et top de chaque classement (keen)
    CREATE TABLE IF NOT EXISTS seen (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS keen (key TEXT PRIMARY KEY) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS hc_deaths_at ON hc_deaths (dead_at);
    CREATE INDEX IF NOT EXISTS chars_hc ON chars (hc, hc_state);`);   // relectures rapprochées des joueurs qui progressent
  db.exec('CREATE INDEX IF NOT EXISTS chars_new_lv ON chars (fetched, gone, level DESC, prio)');   // découverte par niveau
  db.exec('DROP INDEX IF EXISTS chars_fresh_rg');   // 08/12 : remplacé par chars_fresh_lv (plus bas)
  // 30/11 (pickWork mesuré à ≈ 470 ms par choix sur 1,1 M de lignes) : index partiels sur les seules fiches lues (≈ 90 000),
  // dans l'ordre exact des requêtes de pickWork ; plus aucun parcours des inconnus ni tri temporaire
  // 08/12 (prod, 7 jours : 15 011 gels du fil du relevé dans pickWork, 3,6 s en moyenne, jusqu'à 36 s) : chaque requête rendait
  // jusqu'à n + taille de la file (≈ 500) lignes, et chacune était lue dans la table (clé, région, slug) avant d'être écartée parce
  // qu'elle était déjà en file : ≈ 500 lectures au hasard (≈ 1,5 s) par requête. Ces index portent tout (lus seuls, pages voisines).
  // Même ordre (prio, next_at…) ; à égalité (même jour), par slug au lieu de l'ordre d'insertion. Les anciens chars_pick_* sont retirés.
  db.exec(`CREATE INDEX IF NOT EXISTS chars_pk_prio ON chars (prio, next_at, slug, region, key, fetched, gone) WHERE fetched IS NOT NULL AND gone = 0;
    CREATE INDEX IF NOT EXISTS chars_pk_hot ON chars (hot_at, prio, slug, region, key, fetched, gone) WHERE hot_at IS NOT NULL AND fetched IS NOT NULL AND gone = 0;
    CREATE INDEX IF NOT EXISTS chars_pk_due ON chars (next_at, slug, region, key, fetched, gone) WHERE fetched IS NOT NULL AND gone = 0;
    CREATE INDEX IF NOT EXISTS chars_pk_act ON chars (prio, next_at, slug, region, key, active_at, fetched, gone) WHERE fetched IS NOT NULL AND gone = 0 AND active_at IS NOT NULL;
    DROP INDEX IF EXISTS chars_pick_prio; DROP INDEX IF EXISTS chars_pick_hot; DROP INDEX IF EXISTS chars_pick_due; DROP INDEX IF EXISTS chars_pick_act;`);
  // découverte par niveau (pickWork fresh, pickFresh) : même chose sur les jamais lus, toutes régions (une région : filtrée dans
  // l'index, sans lire la table) ; remplace chars_fresh_rg (30/11 nuit, par région, mais lisait la table pour clé et slug)
  db.exec('CREATE INDEX IF NOT EXISTS chars_fresh_lv ON chars (level DESC, prio, slug, region, key, fetched, gone) WHERE fetched IS NULL AND gone = 0');
  openIndex(db);   // classements, guildes et gains servis au site (hs-index.mjs)
  openStats(db);   // caps atteints (page Stats, hs-stats.mjs)
  openPending(db); // catégorie « en attente d'armurerie »
  // 03/12 (/hs/search à froid en prod : « li » 15,7 s, « mo » 20 s, « da » 503 après 30 s) : chaque recherche lisait la ligne de
  // chaque fiche dont le nom commence par le préfixe (≈ 5 000 lectures au hasard pour 2 lettres, ≈ 3 ms chacune sur le disque
  // réseau). Ces deux index portent tout ce qu'il faut pour choisir les 20 réponses (lu dans l'index seul, pages voisines) ;
  // seules ces 20 lignes sont lues ensuite. chars_nf / chars_sf gardés ; après openIndex (colonne rs) (pop-lib.mjs force chars_sf).
  db.exec(`CREATE INDEX IF NOT EXISTS chars_nfs ON chars (nf, gone, (data IS NOT NULL), rs, guild, total, level, key);
    CREATE INDEX IF NOT EXISTS chars_sfs ON chars (sf, gone, (data IS NOT NULL), rs, guild, total, level, key);`);
  // 08/12 (gels du fil du relevé dans pickFresh) : la sonde de guilde cherchait le meilleur membre jamais lu de chaque guilde en lisant
  // la ligne de CHAQUE membre (index chars_guild, puis la fiche pour fetched / gone / level) : ≈ 5 000 lectures au hasard par lot de
  // 200 guildes (≈ 15 s sur le disque réseau). Cet index porte la réponse : une seule entrée lue par guilde (fetched, gone : toujours NULL, 0, pour que la fiche ne soit pas lue). Mêmes choix qu'avant.
  db.exec('CREATE INDEX IF NOT EXISTS chars_probe ON chars (guild, level DESC, key, fetched, gone) WHERE fetched IS NULL AND gone = 0 AND guild IS NOT NULL');
  // 08/12 (comptes du fil des statistiques : 33 s toutes les 5 min sur la copie de prod, la recopie du WAL bloquée pendant ce temps) :
  // « data IS NOT NULL » obligeait à ouvrir chaque fiche (3,7 M lectures). Index partiel des fiches lues : lues, niveau 60 et
  // guildes distinctes comptés dans l'index seul (≈ 280 000 entrées) ; l'expression (data IS NOT NULL) dans l'index le rend couvrant
  db.exec('CREATE INDEX IF NOT EXISTS chars_read ON chars (level, gone, region, gname, (data IS NOT NULL)) WHERE data IS NOT NULL');
  openPop(db);     // 01/12 : Codex, couche population (pop_day, seen_at, guilds.n60)
  db.exec('CREATE TABLE IF NOT EXISTS refresh_log (key TEXT PRIMARY KEY, at INTEGER NOT NULL, found INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID');   // 02/12 : bouton « Rafraîchir »
  // 02/12 (raids) : chaque horodatage de boss vu à une lecture complète (dernier kill selon l'armurerie), gardé pour vérifier les kills
  // déclarés plus anciens ; une ligne par (personnage, boss, horodatage)
  db.exec(`CREATE TABLE IF NOT EXISTS boss_log (key TEXT NOT NULL, id INTEGER NOT NULL, at INTEGER NOT NULL, q INTEGER NOT NULL, name TEXT, seen INTEGER NOT NULL,
      PRIMARY KEY (key, id, at)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS boss_log_first ON boss_log (id, at);`);
  // 02/12 : If-Modified-Since (validé par le user) : Last-Modified du profil (chars.plm) et de la liste de guilde (guilds.rlm),
  // gardés à part, jamais dans la fiche publiée
  for (const sql of ['ALTER TABLE chars ADD COLUMN plm TEXT', 'ALTER TABLE guilds ADD COLUMN rlm TEXT']) { try { db.exec(sql); } catch { /* déjà là */ } }
  return db;
}

// ajoute des personnages à découvrir (une meilleure source fait passer devant)
// 09/12 (prod : « addChars(guilde) », 184 alertes de gel) : l'upsert assignait une quinzaine de colonnes à chaque membre déjà connu ;
// SQLite réécrit alors les entrées de chaque index qui contient une colonne assignée (≈ 17 pages écrites par membre, même quand
// seul seen_at change). Réglage writeDiff à 1 (défaut) : la ligne est lue, seules les colonnes qui changent sont écrites, avec les
// mêmes règles que l'upsert (MIN / MAX de SQLite : NULL si un des deux l'est ; COALESCE) ; une liste par point de sauvegarde.
const CUR_COLS = 'prio, src, level, name, surname, cls, race, faction, gname, nf, sf, guild, seen_at, fetched, next_at, active_at, hc, gone';
const sqlMin = (a, b) => (a == null || b == null ? null : Math.min(a, b)), sqlMax = (a, b) => (a == null || b == null ? null : Math.max(a, b));
export function addChars(db, items, src, today = dayOf()) {
  return writeDiffOn() ? addCharsDiff(db, items, src, today).n : addCharsFull(db, items, src, today);
}
// 09/12 : lot borné pour les listes de guilde (readGuild) : s'arrête quand le lot coûte environ maxPages pages écrites (≈ 20 par
// nouveau membre, toutes ses entrées d'index ; 1 par membre qui change ; ¼ pour un inchangé) ou après budgetMs ; au moins un
// membre. Rend { n, used } (used : membres consommés, la suite au prochain appel). writeDiff à 0 : tout le lot d'un coup, comme avant.
export const ROSTER_PAGES = 300, ROSTER_MS = 50;
export function addCharsTimed(db, items, src, today = dayOf(), { maxPages = ROSTER_PAGES, budgetMs = ROSTER_MS } = {}) {
  if (!writeDiffOn()) return { n: addCharsFull(db, items, src, today), used: items.length };
  return addCharsDiff(db, items, src, today, { maxPages, budgetMs });
}
function addCharsDiff(db, items, src, today, { maxPages = Infinity, budgetMs = Infinity } = {}) {
  const ins = db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, next_at, name, surname, cls, race, faction, gname, nf, sf, guild, seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const curQ = db.prepare(`SELECT ${CUR_COLS} FROM chars WHERE key = ?`);
  const soon = db.prepare('UPDATE chars SET next_at = MIN(next_at, ?) WHERE key = ?'), later = db.prepare('UPDATE chars SET next_at = ? WHERE key = ?');
  const prio = SRC_PRIO[src] ?? 9;
  let n = 0, used = 0, pages = 0; const sig = { up: 0, idle: 0 }, t0 = performance.now();
  db.exec('SAVEPOINT add_chars');
  try {
    for (const it of items) {
      if (used > 0 && (pages >= maxPages || performance.now() - t0 >= budgetMs)) break;
      used++;
      if (!validCharKey(it.key)) continue;
      const cur = curQ.get(it.key);
      const k = Number.isInteger(it.level) && cur && cur.fetched != null && cur.gone === 0 ? cur : null;
      if (k) {   // signal d'activité des listes de guilde : comme addCharsFull
        if (it.level > (k.level ?? 0)) { soon.run(today + CRAWL.REFRESH_KEEN, it.key); sig.up++; }
        else if (it.level === k.level && it.level < 60 && !(k.active_at != null && today - k.active_at <= 7)
          && !isKeen(db, it.key, { prio: k.prio, hc: k.hc === 1 }, today) && k.next_at < k.fetched + CRAWL.ROSTER_IDLE) { later.run(k.fetched + CRAWL.ROSTER_IDLE, it.key); sig.idle++; }
      }
      const nf = it.name ? fold(it.name) : null, sf = it.surname ? fold(it.surname) : null, level = it.level ?? 0;
      if (!cur) {
        const [region, slug] = it.key.split('/');
        ins.run(it.key, region, slug, src, prio, level, today, today, it.name ?? null, it.surname ?? null, it.cls ?? null,
          it.race ?? null, it.faction ?? null, it.gname ?? null, nf, sf, it.gkey ?? null, today);
        pages += 20;
      } else {
        // colonnes de droite = valeurs d'avant, comme dans le SET de l'upsert
        const want = { prio: sqlMin(cur.prio, prio), src: prio < cur.prio ? src : cur.src, level: sqlMax(cur.level, level),
          name: it.name ?? cur.name, surname: it.surname ?? cur.surname, cls: it.cls ?? cur.cls, race: it.race ?? cur.race, faction: it.faction ?? cur.faction,
          gname: it.gname ?? cur.gname, nf: cur.nf ?? nf, sf: cur.sf ?? sf, guild: it.gkey ?? cur.guild, seen_at: Math.max(cur.seen_at ?? 0, today) };
        const ch = Object.keys(want).filter(c => !sameVal(cur[c], want[c]));
        if (ch.length) db.prepare(`UPDATE chars SET ${ch.map(c => `${c} = ?`).join(', ')} WHERE key = ?`).run(...ch.map(c => want[c]), it.key);
        pages += ch.length ? 1 : 0.25;
      }
      n++;
    }
    db.exec('RELEASE add_chars');
  } catch (err) { try { db.exec('ROLLBACK TO add_chars'); db.exec('RELEASE add_chars'); } catch { /* déjà annulée */ } throw err; }
  rosterSignal.up += sig.up; rosterSignal.idle += sig.idle;
  return { n, used };
}
// chemin d'avant (writeDiff = 0) : upsert complet
function addCharsFull(db, items, src, today = dayOf()) {
  // seen_at (01/12) : dernier jour où une liste de guilde le montre (Codex, couche population)
  const ins = db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, next_at, name, surname, cls, race, faction, gname, nf, sf, guild, seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET prio = MIN(prio, excluded.prio), src = CASE WHEN excluded.prio < prio THEN excluded.src ELSE src END,
      level = MAX(level, excluded.level), name = COALESCE(excluded.name, name), surname = COALESCE(excluded.surname, surname),
      cls = COALESCE(excluded.cls, cls), race = COALESCE(excluded.race, race), faction = COALESCE(excluded.faction, faction),
      gname = COALESCE(excluded.gname, gname), nf = COALESCE(nf, excluded.nf), sf = COALESCE(sf, excluded.sf), guild = COALESCE(excluded.guild, guild),
      seen_at = MAX(IFNULL(seen_at, 0), excluded.seen_at)`);
  // signal d'activité des listes de guilde (30/11, validé par le user) : pour un personnage déjà lu, niveau de la liste comparé au
  // niveau connu. Monté → relu dès demain. Inchangé, sous 60, sans intérêt particulier ni progression ces 7 jours → relu à
  // fetched + ROSTER_IDLE (28 jours, sous les 30 jours de Blizzard). Rien d'autre ne change.
  const known = db.prepare('SELECT level, fetched, next_at, prio, active_at, hc FROM chars WHERE key = ? AND fetched IS NOT NULL AND gone = 0');
  const soon = db.prepare('UPDATE chars SET next_at = MIN(next_at, ?) WHERE key = ?'), later = db.prepare('UPDATE chars SET next_at = ? WHERE key = ?');
  let n = 0; const sig = { up: 0, idle: 0 };
  db.exec('BEGIN');
  try {
    for (const it of items) {
      if (!validCharKey(it.key)) continue;
      const k = Number.isInteger(it.level) ? known.get(it.key) : null;
      if (k) {
        if (it.level > (k.level ?? 0)) { soon.run(today + CRAWL.REFRESH_KEEN, it.key); sig.up++; }
        else if (it.level === k.level && it.level < 60 && !(k.active_at != null && today - k.active_at <= 7)
          && !isKeen(db, it.key, { prio: k.prio, hc: k.hc === 1 }, today) && k.next_at < k.fetched + CRAWL.ROSTER_IDLE) { later.run(k.fetched + CRAWL.ROSTER_IDLE, it.key); sig.idle++; }
      }
      const [region, slug] = it.key.split('/');
      ins.run(it.key, region, slug, src, SRC_PRIO[src] ?? 9, it.level ?? 0, today, today, it.name ?? null, it.surname ?? null, it.cls ?? null,
        it.race ?? null, it.faction ?? null, it.gname ?? null, it.name ? fold(it.name) : null, it.surname ? fold(it.surname) : null, it.gkey ?? null, today);
      n++;
    }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  rosterSignal.up += sig.up; rosterSignal.idle += sig.idle;
  return n;
}
export const rosterSignal = { up: 0, idle: 0 };   // depuis le démarrage : relus le lendemain (niveau monté), repoussés à 28 jours
// 10/12 (gels de 5,9 s à 17:12 et 8,2 s à 20:09 : la graine, au démarrage puis toutes les 6 h, d'un bloc et sans marque) : graines
// par tranches de SEED_CHUNK lignes, une transaction par tranche, le fil rendu entre deux (pause) ; contenu identique à la dernière
// graine (empreinte gardée dans meta seedHash) : rien d'écrit. mark : nom de l'étape pour le détecteur de gel.
export const SEED_CHUNK = 500;
// 10/12 : échecs passagers d'une tâche de la file (verrou SQLite, délai d'un appel dépassé) : ni erreur ni échec compté
export const transientErr = err => !!err?.transient || /database is locked|SQLITE_BUSY|aborted due to timeout|operation was aborted|TimeoutError/i.test(String(err?.name ?? '') + ' ' + String(err?.message ?? err ?? ''));
export async function seedSliced(db, { regKeys = [], scouted = [], guilds = [], queue = [] }, { chunk = SEED_CHUNK, pause = () => new Promise(r => setImmediate(r)), mark = () => {}, force = false } = {}) {
  const hash = createHash('sha256').update(JSON.stringify([regKeys, scouted, guilds, queue])).digest('hex').slice(0, 32);
  const prev = db.prepare("SELECT v FROM meta WHERE k = 'seedHash'").get()?.v;
  if (!force && prev === hash) return { skipped: true, hash };
  let n = 0;
  const run = async (label, list, fn, tx = false) => {   // addChars a sa propre transaction ; les guildes : une par tranche
    for (let i = 0; i < list.length; i += chunk) {
      mark('graine : ' + label);
      const part = list.slice(i, i + chunk);
      if (tx) { db.exec('BEGIN'); try { fn(part); db.exec('COMMIT'); } catch (err) { db.exec('ROLLBACK'); throw err; } } else fn(part);
      n += part.length; mark('graine (pause)'); await pause();
    }
  };
  await run('inscrits', regKeys, p => addChars(db, p.map(key => ({ key })), 'reg'));
  await run('scout', scouted, p => addChars(db, p, 'scout'));
  await run('guildes suivies', guilds, p => { for (const g of p) { const [r, sl] = String(g).toLowerCase().split('/'); addGuild(db, r, sl, null, 'follow'); } }, true);
  await run('file du site', queue, p => addChars(db, p, 'site'));
  db.prepare("INSERT INTO meta (k, v) VALUES ('seedHash', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(hash);
  return { skipped: false, n, hash };
}
export function addGuild(db, region, slug, name, src) {
  if (!slug) return;
  if (writeDiffOn()) {   // 08/12 : déjà là avec ce nom (ou sans nom donné) : rien à écrire
    const g = db.prepare('SELECT name FROM guilds WHERE key = ?').get(`${region}/${String(slug).toLowerCase()}`);
    if (g && (name == null || g.name === name)) return;
  }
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
          fold(p.name), fold(p.surname), p.total, packData({ ...data, via: data.via ?? 'site', fromSite: true }),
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
// Hardcore (préparation, 30/11) : styles Hardcore (réglage hcRulesets) ; vide tant qu'aucun n'est connu → rien ne se passe
export const HC_CONF = { rulesets: [] };
const hcOf = (row, data) => ({ hc: row?.hc === 1, mode: row?.hc_mode ?? null, state: row?.hc_state ?? null, signal: null,
  rulesetId: data?.rulesetId ?? null, isGhost: data?.isGhost, isSelfFound: data?.isSelfFound, deaths: data?.stats?.deaths });
// 30/11 (status.tasks : ≈ 300 ms par fiche, 27 % du temps du fil) : toutes les écritures d'une fiche (historique, fiche, index des
// classements, caps, Hardcore) dans une seule transaction. Erreur au milieu : tout est annulé, jamais de fiche à moitié écrite.
// SAVEPOINT : marche aussi à l'intérieur d'une transaction déjà ouverte.
export function saveChar(db, player, today = dayOf(), now = Date.now(), { full = true } = {}) {
  db.exec('SAVEPOINT save_char');
  try { const r = saveCharTx(db, player, today, now, full); db.exec('RELEASE save_char'); return r; }
  catch (err) { try { db.exec('ROLLBACK TO save_char'); db.exec('RELEASE save_char'); } catch { /* déjà annulée */ } throw err; }
}
// 08/12 (gels du fil du relevé) : réglage writeDiff (hs-index.mjs) à 1 : la ligne du personnage, son point du jour et sa guilde ne
// sont réécrits que si quelque chose change, et seulement les colonnes qui changent (chaque colonne écrite déplace aussi ses index :
// chars en a une vingtaine). Une relecture sans changement n'écrit plus que fetched et next_at. Contenu final identique (testé).
const CHAR_COLS = 'data, hot_at, hot_n, hc, hc_mode, hc_state, alive_at, active_at, prio, level, fetched, next_at, gone, fails, guild, nf, sf, total, name, surname, cls, race, faction, gname';
const sameBytes = (a, b) => {
  if (a === b || (a == null && b == null)) return true;
  if (typeof a === 'string' || typeof b === 'string' || a == null || b == null) return false;
  return Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
};
function saveCharTx(db, player, today, now, full = true) {
  if (!writeDiffOn()) return saveCharTxFull(db, player, today, now, full);
  const cur = db.prepare(`SELECT ${CHAR_COLS} FROM chars WHERE key = ?`).get(player.key);
  // mêmes objets qu'avant : before (fiche lue, colonnes Hardcore et relecture rapprochée) ; old (toute ligne)
  const before = cur?.data != null ? { data: cur.data, hot_at: cur.hot_at, hot_n: cur.hot_n, hc: cur.hc, hc_mode: cur.hc_mode, hc_state: cur.hc_state, alive_at: cur.alive_at } : undefined;
  const old = cur ? { active_at: cur.active_at, prio: cur.prio } : undefined;
  const keen = isKeen(db, player.key, { prio: old?.prio, hc: before?.hc === 1 || HC_CONF.rulesets.includes(player.rulesetId) }, today);
  const hot = keen ? hotNext(progressed(before ? parseData(before.data) : null, player), { at: before?.hot_at ?? null, n: before?.hot_n ?? 0 }, now) : { at: null, n: 0 };
  const pt = histPoint(player);
  const prev = db.prepare('SELECT t, s, hk FROM hist WHERE key = ? AND d < ? ORDER BY d DESC LIMIT 1').get(player.key, today);
  const prevPt = prev ? { t: prev.t, s: JSON.parse(prev.s), ...(prev.hk != null ? { hk: prev.hk } : {}) } : null;
  const active = moved(prevPt, pt) ? today : (old?.active_at ?? null);
  // point du jour : r = MAX(r, lecture complète) comme l'upsert ; rien d'écrit s'il est déjà là, identique
  const h = { t: pt.t, s: JSON.stringify(pt.s), hk: pt.hk ?? null, ll: Number(player.lastLogin) || null }, r = full ? 1 : 0;
  const was = db.prepare('SELECT t, s, hk, r, ll FROM hist WHERE key = ? AND d = ?').get(player.key, today);
  if (!was || !sameVal(was.t, h.t) || was.s !== h.s || !sameVal(was.hk, h.hk) || !sameVal(was.ll, h.ll) || was.r !== Math.max(was.r ?? 0, r))
    db.prepare('INSERT INTO hist (key, d, t, s, hk, r, ll) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key, d) DO UPDATE SET t = excluded.t, s = excluded.s, hk = excluded.hk, r = MAX(IFNULL(hist.r, 0), excluded.r), ll = excluded.ll')
      .run(player.key, today, h.t, h.s, h.hk, r, h.ll);
  const gkey = player.guild?.slug ? `${player.region}/${player.guild.slug.toLowerCase()}` : null;
  const next = nextVisit(today, active, !prevPt, { keen, level: player.level });
  if (!cur) {   // nouvelle ligne : comme avant
    db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, fails, guild, nf, sf, total, data)
        VALUES (?, ?, ?, 'site', 3, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)`)
      .run(player.key, player.region, player.slug, player.level, today, today, next, active, gkey, fold(player.name), fold(player.surname), player.total, packData(player));
    db.prepare('UPDATE chars SET name = ?, surname = ?, cls = ?, race = ?, faction = ?, gname = ?, hot_at = ?, hot_n = ? WHERE key = ?')
      .run(player.name ?? null, player.surname ?? null, player.classId ?? null, player.raceId ?? null, player.faction ?? null, player.guild?.name ?? null, hot.at, hot.n, player.key);
  } else {
    const want = { level: player.level, fetched: today, next_at: next, active_at: active, gone: 0, fails: 0, guild: gkey, nf: fold(player.name), sf: fold(player.surname),
      total: player.total, data: packData(player), name: player.name ?? null, surname: player.surname ?? null, cls: player.classId ?? null, race: player.raceId ?? null,
      faction: player.faction ?? null, gname: player.guild?.name ?? null, hot_at: hot.at, hot_n: hot.n };
    const ch = Object.keys(want).filter(c => (c === 'data' ? !sameBytes(cur.data, want.data) : !sameVal(cur[c], want[c])));
    if (ch.length) db.prepare(`UPDATE chars SET ${ch.map(c => `${c} = ?`).join(', ')} WHERE key = ?`).run(...ch.map(c => want[c]), player.key);
  }
  if (gkey) addGuild(db, player.region, player.guild.slug, player.guild.name, 'char');
  indexChar(db, player.key);
  recordCaps(db, player, prevPt, pt, today);
  const hc = saveHc(db, player, before, now);
  return { hc, active: active != null && today - active <= CRAWL.ACTIVE_DAYS, hot: hot.at != null };
}
const sameVal = (a, b) => a === b || (a == null && b == null);
// chemin d'avant (writeDiff = 0) : tout réécrire
function saveCharTxFull(db, player, today, now, full = true) {
  const before = db.prepare('SELECT data, hot_at, hot_n, hc, hc_mode, hc_state, alive_at FROM chars WHERE key = ? AND data IS NOT NULL').get(player.key);
  const old = db.prepare('SELECT active_at, prio FROM chars WHERE key = ?').get(player.key);
  const keen = isKeen(db, player.key, { prio: old?.prio, hc: before?.hc === 1 || HC_CONF.rulesets.includes(player.rulesetId) }, today);
  // relectures rapprochées (2, 4, 8, 16 h) : personnages d'intérêt seulement (30/11, validé par le user) ; les autres gardent leur rythme
  const hot = keen ? hotNext(progressed(before ? parseData(before.data) : null, player), { at: before?.hot_at ?? null, n: before?.hot_n ?? 0 }, now) : { at: null, n: 0 };
  const pt = histPoint(player);
  const prev = db.prepare('SELECT t, s, hk FROM hist WHERE key = ? AND d < ? ORDER BY d DESC LIMIT 1').get(player.key, today);
  const prevPt = prev ? { t: prev.t, s: JSON.parse(prev.s), ...(prev.hk != null ? { hk: prev.hk } : {}) } : null;
  const active = moved(prevPt, pt) ? today : (old?.active_at ?? null);
  // r : une lecture complète ce jour-là reste marquée, même si une lecture légère (même valeurs, recopiées) passe ensuite
  db.prepare('INSERT INTO hist (key, d, t, s, hk, r, ll) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key, d) DO UPDATE SET t = excluded.t, s = excluded.s, hk = excluded.hk, r = MAX(IFNULL(hist.r, 0), excluded.r), ll = excluded.ll')
    .run(player.key, today, pt.t, JSON.stringify(pt.s), pt.hk ?? null, full ? 1 : 0, Number(player.lastLogin) || null);
  const gkey = player.guild?.slug ? `${player.region}/${player.guild.slug.toLowerCase()}` : null;
  db.prepare(`INSERT INTO chars (key, region, slug, src, prio, level, found, fetched, next_at, active_at, gone, fails, guild, nf, sf, total, data)
      VALUES (?, ?, ?, 'site', 3, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET level = excluded.level, fetched = excluded.fetched, next_at = excluded.next_at, active_at = excluded.active_at,
      gone = 0, fails = 0, guild = excluded.guild, nf = excluded.nf, sf = excluded.sf, total = excluded.total, data = excluded.data`)
    .run(player.key, player.region, player.slug, player.level, today, today, nextVisit(today, active, !prevPt, { keen, level: player.level }), active, gkey,
      fold(player.name), fold(player.surname), player.total, packData(player));
  db.prepare('UPDATE chars SET name = ?, surname = ?, cls = ?, race = ?, faction = ?, gname = ?, hot_at = ?, hot_n = ? WHERE key = ?')
    .run(player.name ?? null, player.surname ?? null, player.classId ?? null, player.raceId ?? null, player.faction ?? null, player.guild?.name ?? null, hot.at, hot.n, player.key);
  if (gkey) addGuild(db, player.region, player.guild.slug, player.guild.name, 'char');
  indexChar(db, player.key);
  recordCaps(db, player, prevPt, pt, today);
  const hc = saveHc(db, player, before, now);
  return { hc, active: active != null && today - active <= CRAWL.ACTIVE_DAYS, hot: hot.at != null };
}
// export /hs/all.gz (30/11) : { at, status, players } compressé ; construit par le fil des statistiques (stats-worker.mjs),
// gardé EXPORT_TTL. Même contenu qu'avant (l'ancien chemin du fil du relevé, crawl-worker allGz, reste en repli).
export const EXPORT_TTL = 10 * 60e3, EXPORT_CHUNK = 8 * 2 ** 20;   // 01/12 : blocs de 8 Mo de texte avant compression
// 30/11 (soir, mémoire) : construit fiche par fiche (historique lu par personnage), sans garder tous les objets en mémoire ;
// même texte JSON qu'avant (mêmes clés, même ordre)
// Score global de chaque personnage classé : { v (sur 100), r (rang), of (classés) } dans sa région et son type de royaume (30/11)
export function scoreRanks(db) {
  const out = new Map();
  for (const { region, rs } of db.prepare("SELECT DISTINCT region, rs FROM sk WHERE skill = 'total'").all()) {
    const rows = db.prepare(`SELECT key, v FROM ${skFor(db, 'score')} WHERE region = ? AND rs = ? AND skill = 'score' ORDER BY v DESC, key`).all(region, rs);   // 03/12 : fichier à part s'il est attaché
    rows.forEach((x, i) => out.set(x.key, { v: Math.round(x.v * 100) / 100, r: i + 1, of: rows.length }));
  }
  return out;
}
// 11/12 (P1, demande du CHEF) : temps de chaque phase, pour choisir entre l'export allégé et un P2 avancé ; prof (objet) rempli en ms :
// score (rangs du Score), rows (lecture des fiches), parse (parseData), hist (requête d'historique), assemble (historique mis en forme),
// json (JSON.stringify), gzip (compression des blocs) ; plus n (fiches) et bytes (taille compressée). Sans prof : rien de mesuré.
export function exportPhases() { return { score: 0, rows: 0, parse: 0, hist: 0, assemble: 0, json: 0, gzip: 0, n: 0, bytes: 0, raw: 0 }; }
// 11/12 (rg17) : histDb, connexion à part pour l'historique (son propre cache) : sur la même connexion que chars, la lecture des fiches
// (≈ 1,4 Go en rowid) chassait les pages de hist du cache, relues sur le disque à chaque fiche (export.phases : hist 555 s sur 660 s).
// prof.raw : taille du texte avant compression (alerte de croissance : plafond V8 d'une chaîne)
// 15/12 (mémoire : export ≈ +650 Mo de rss) : sink(buffer), membres gzip écrits au fil de l'eau (fichier) au lieu d'être gardés ; avec sink,
// la fonction rend le nombre d'octets écrits (sans sink : le Buffer entier, comme avant)
export function buildExportGz(db, status, now = Date.now(), prof = null, histDb = db, nd = null, sink = null) {   // nd (12/12, rg19) : écriture de l'export allégé en même temps (export-ndjson.mjs)
  const clock = prof ? () => performance.now() : () => 0;
  let t0 = clock();
  const sc = scoreRanks(db);   // 30/11 : rang officiel = Score global (aperçus de liens du site)
  if (prof) prof.score += clock() - t0;
  // 01/12 (plantage de 13:22 UTC, vidage mémoire de tout le processus) : le texte entier (≈ 144 000 fiches et leur historique)
  // dépassait la taille maximale d'une chaîne V8, erreur fatale même dans un fil. Compressé par blocs de EXPORT_CHUNK octets :
  // membres gzip mis bout à bout (format gzip valide, lu tel quel par gunzipSync et par curl), jamais de chaîne géante.
  const out = [], header = '{"at":' + JSON.stringify(new Date(now).toISOString()) + ',"status":' + JSON.stringify(status) + ',"players":[';
  let buf = [header], size = header.length;
  let written = 0;
  const flush = () => { if (buf.length) { const a = clock(), g = gzipSync(buf.join(''), { level: 6 }); if (prof) prof.gzip += clock() - a; buf = []; size = 0; if (sink) { sink(g); written += g.length; } else out.push(g); } };
  const hq = histDb.prepare('SELECT d, t, s, hk, r, ll FROM hist WHERE key = ? ORDER BY d');
  let first = true;
  // 08/12 : par tranches de rowid (read-slices.mjs) : une seule lecture de toutes les fiches bloquait la recopie du WAL (26 s sur la
  // copie de prod, minutes à froid) ; fiches dans l'ordre des rowid
  t0 = clock();
  for (const r of rowsSliced(db, 'SELECT key, data, fetched, prio FROM chars NOT INDEXED WHERE {R} AND data IS NOT NULL')) {
    let t = clock(); if (prof) prof.rows += t - t0;   // temps passé dans l'itérateur depuis la fin de la fiche précédente
    const p = parseData(r.data);
    let u = clock(); if (prof) prof.parse += u - t; t = u;
    const rows = hq.all(r.key);
    u = clock(); if (prof) prof.hist += u - t; t = u;
    p.history = sanitizeHk(rows.map(h => ({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), ...(h.hk != null ? { hk: h.hk } : {}), ...(h.r != null ? { r: h.r } : {}), ...(h.ll ? { ll: h.ll } : {}) })));
    p.fetched = r.fetched;
    if (sc.has(r.key)) p.score = sc.get(r.key);
    u = clock(); if (prof) prof.assemble += u - t; t = u;
    const txt = (first ? '' : ',') + JSON.stringify(p); first = false;
    u = clock(); if (prof) { prof.json += u - t; prof.n++; }
    buf.push(txt); size += txt.length;
    if (prof) prof.raw += txt.length;
    if (size >= EXPORT_CHUNK) flush();
    nd?.add(p, r.prio);
    t0 = clock();
  }
  if (prof) prof.raw += header.length + 2;
  buf.push(']}'); flush();
  const gz = sink ? null : Buffer.concat(out);
  if (prof) { prof.bytes = sink ? written : gz.length; for (const k of ['score', 'rows', 'parse', 'hist', 'assemble', 'json', 'gzip']) prof[k] = Math.round(prof[k]); }
  return sink ? written : gz;
}
// histogramme perf_hooks (nanosecondes) → millisecondes arrondies au dixième
export const loopSnapshot = h => { const ms = v => (Number.isFinite(v) ? Math.round(v / 1e5) / 10 : null); return { p50: ms(h.percentile(50)), p99: ms(h.percentile(99)), max: ms(h.max), mean: ms(h.mean) }; };
// relectures selon l'intérêt (30/11, validé par le user) : tous les jours pour un inscrit (prio 0), un Hardcore, un personnage
// du top CRAWL.TOP d'un classement (table keen, refaite chaque heure) ou dont la fiche a été ouverte sur le site ces SEEN_DAYS jours
export function isKeen(db, key, { prio = null, hc = false } = {}, today = dayOf()) {
  if (prio === 0 || hc) return true;
  if (db.prepare('SELECT 1 FROM keen WHERE key = ?').get(key)) return true;
  const s = db.prepare('SELECT at FROM seen WHERE key = ?').get(key);
  return !!s && today - s.at <= CRAWL.SEEN_DAYS;
}
// fiche ouverte sur le site : relue dès demain (au plus SEEN_DAY_MAX nouveaux par jour) ; renvoie true si noté
const seenDay = { d: null, n: 0 };
export function markSeen(db, key, today = dayOf()) {
  if (!validCharKey(key)) return false;
  const was = db.prepare('SELECT at FROM seen WHERE key = ?').get(key);
  if (was?.at === today) return false;
  if (seenDay.d !== today) { seenDay.d = today; seenDay.n = 0; }
  if (seenDay.n >= CRAWL.SEEN_DAY_MAX) return false;
  seenDay.n++;
  db.prepare('INSERT INTO seen (key, at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at').run(key, today);
  db.prepare('UPDATE chars SET next_at = MIN(next_at, ?) WHERE key = ? AND fetched IS NOT NULL').run(today + CRAWL.REFRESH_KEEN, key);
  return true;
}
export const _resetSeenDay = () => { seenDay.d = null; seenDay.n = 0; };
// top de chaque classement (région, type, compétence ; estimés exclus) : table keen refaite ; les nouveaux entrants sont relus dès demain
export function refreshKeen(db, top = CRAWL.TOP, today = dayOf()) {
  const lists = db.prepare("SELECT DISTINCT region, rs, skill FROM sk WHERE skill NOT LIKE '~%' AND skill != 'score'").all();
  const q = db.prepare('SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v DESC LIMIT ?');
  const keys = new Set();
  for (const l of lists) for (const r of q.iterate(l.region, l.rs, l.skill, top)) keys.add(r.key);
  const before = new Set(db.prepare('SELECT key FROM keen').all().map(r => r.key));
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM keen');
    const ins = db.prepare('INSERT OR IGNORE INTO keen (key) VALUES (?)'), due = db.prepare('UPDATE chars SET next_at = MIN(next_at, ?) WHERE key = ? AND fetched IS NOT NULL');
    for (const k of keys) { ins.run(k); if (!before.has(k)) due.run(today + CRAWL.REFRESH_KEEN, k); }
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return keys.size;
}
// 02/12 : même résultat que refreshKeen, par tranches (repli du fil du relevé) : classements trouvés par sauts dans l'index,
// un classement lu à la fois, la main rendue entre deux ; l'écriture (une transaction) reste courte (quelques milliers de clés)
export async function refreshKeenSliced(db, { top = CRAWL.TOP, today = dayOf(), slicer } = {}) {
  const keys = new Set(), q = db.prepare('SELECT key FROM sk WHERE region = ? AND rs = ? AND skill = ? ORDER BY v DESC LIMIT ?');
  for (const { region, rs } of skTypes(db)) {
    for (const skill of skSkills(db, region, rs)) {
      if (skill.startsWith('~') || skill === 'score') continue;
      for (const r of q.all(region, rs, skill, top)) keys.add(r.key);
      await slicer.tick('top : ' + skill);
    }
  }
  // écriture par différence (seules les clés qui entrent ou sortent), par lots courts : le résultat final est celui de refreshKeen
  const before = new Set(db.prepare('SELECT key FROM keen').all().map(r => r.key));
  const ins = db.prepare('INSERT OR IGNORE INTO keen (key) VALUES (?)'), del = db.prepare('DELETE FROM keen WHERE key = ?');
  const due = db.prepare('UPDATE chars SET next_at = MIN(next_at, ?) WHERE key = ? AND fetched IS NOT NULL');
  await txSliced(db, [...before].filter(k => !keys.has(k)), k => del.run(k), { slicer, label: 'top : sortants' });
  await txSliced(db, [...keys].filter(k => !before.has(k)), k => { ins.run(k); due.run(today + CRAWL.REFRESH_KEEN, k); }, { slicer, label: 'top : entrants' });
  return keys.size;
}
// état Hardcore après une lecture : colonnes hc*, et une ligne hc_deaths à la première détection d'une mort
function saveHc(db, player, before, now) {
  const prevS = before ? hcOf(before, parseData(before.data)) : null;
  const r = hcState(prevS, hcOf(null, player), HC_CONF.rulesets);
  if (!r) return null;
  db.prepare('UPDATE chars SET hc = 1, hc_mode = ?, hc_state = ?, alive_at = CASE WHEN ? = \'alive\' THEN ? ELSE alive_at END, dead_at = CASE WHEN ? THEN ? ELSE dead_at END WHERE key = ?')
    .run(r.mode, r.state, r.state, now, r.death ? 1 : 0, now, player.key);
  if (r.death) db.prepare(`INSERT INTO hc_deaths (key, region, name, level, cls, race, guild, mode, alive_at, dead_at, logout_at, signal, confirmed, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'api', ?)`)
    .run(player.key, player.region, player.name ?? null, player.level ?? null, player.classId ?? null, player.raceId ?? null, player.guild?.name ?? null,
      r.mode, before?.alive_at ?? null, now, Number(player.lastLogin) || null, r.signal, r.signal === 'ghost' ? 1 : 0, now);
  return r;
}
// mort remontée par l'addon (préparé : l'addon ne l'envoie pas encore) ; rien de public
export function addAddonDeath(db, key, region, raw, now = Date.now()) {
  const x = addonDeath(raw); if (!x) return false;
  db.prepare(`INSERT INTO hc_deaths (key, region, name, level, mode, zone, cause, at, dead_at, signal, confirmed, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'addon', 0, 'addon', ?)`).run(key ?? null, region ?? null, x.name, x.level, x.mode, x.zone, x.cause, x.at, x.at, now);
  return true;
}
// introuvable (supprimé, renommé, sous le niveau 10) : conditions Blizzard, on efface tout ce qu'on savait
export function setMedia(db, key, media, today = dayOf()) {
  const row = db.prepare('SELECT data FROM chars WHERE key = ? AND data IS NOT NULL').get(key); if (!row) return;
  const p = parseData(row.data), asset = k => media?.assets?.find(a => a.key === k)?.value ?? null;
  Object.assign(p, { avatar: asset('avatar'), inset: asset('inset'), render: asset('main-raw'), mediaAt: today });
  db.prepare('UPDATE chars SET data = ? WHERE key = ?').run(packData(p), key);
}
export const needsMedia = (p, today = dayOf()) => !p.mediaAt || today - p.mediaAt >= 7;
export function goneChar(db, key, today = dayOf()) {
  // Hardcore : un vivant introuvable devient « disparu » (jamais « mort » sur un 404)
  db.prepare("UPDATE chars SET hc_state = 'gone' WHERE key = ? AND hc = 1 AND (hc_state IS NULL OR hc_state != 'dead')").run(key);
  db.prepare('UPDATE chars SET gone = ?, data = NULL, total = NULL, fetched = NULL, next_at = ?, nf = NULL, sf = NULL, name = NULL, surname = NULL, cls = NULL, race = NULL, faction = NULL, gname = NULL WHERE key = ?').run(today, today + CRAWL.GONE_RETRY, key);
  db.prepare('DELETE FROM hist WHERE key = ?').run(key);
  indexChar(db, key);
}
// ménage quotidien : rien de plus vieux que 30 jours
// 14/12 : un « gain sur 7 jours » n'est recalculé qu'à la relecture ; une fiche plus lue depuis plus de 7 jours gardait le sien (1 164 fiches
// le 9/12). Remis à 0 au ménage (la relecture le recalcule). Choix dans deux index seuls (chars_new, chars_g7), sans ouvrir les fiches
const OLD_GAINS = 'SELECT rowid AS id FROM chars INDEXED BY chars_new WHERE fetched < ? AND +rowid IN (SELECT rowid FROM chars INDEXED BY chars_g7 WHERE region = ? AND rs = ? AND g7 > 0)';
const oldGains = (db, today) => ['eu', 'us', 'tw'].flatMap(r => [0, ...RULESETS].flatMap(rs => db.prepare(OLD_GAINS).all(today - 7, r, rs).map(x => x.id)));
const clearGains = db => { const key = db.prepare('UPDATE chars SET g1 = 0, g7 = 0 WHERE rowid = ? RETURNING key'), sk = db.prepare('UPDATE sk SET g1 = 0, g7 = 0 WHERE key = ?'); return id => sk.run(key.get(id).key); };
export function purgeOld(db, today = dayOf()) {
  const cut = today - CRAWL.KEEP_DAYS;
  db.prepare('DELETE FROM hist WHERE d < ?').run(cut);
  purgeCaps(db, cut);
  db.prepare('UPDATE chars SET data = NULL, total = NULL, fetched = NULL, nf = NULL, sf = NULL, name = NULL, surname = NULL, cls = NULL, race = NULL, faction = NULL, gname = NULL, next_at = ? WHERE fetched IS NOT NULL AND fetched < ?').run(today, cut);
  db.prepare('UPDATE chars SET gone = 0 WHERE gone > 0 AND next_at <= ?').run(today);   // introuvables : retentés après 30 jours
  db.prepare('DELETE FROM sk WHERE key IN (SELECT key FROM chars WHERE data IS NULL)').run();
  db.prepare('UPDATE chars SET rs = NULL, g1 = NULL, g7 = NULL, hk = NULL, prof = NULL WHERE data IS NULL AND rs IS NOT NULL').run();
  oldGains(db, today).forEach(clearGains(db));
}

// 02/12 (soir) : même ménage que purgeOld, par tranches (le fil rend la main toutes les SLICE_MS). purgeOld d'un bloc figeait le fil
// 18 à 26 s au démarrage puis toutes les 6 h (DELETE FROM sk ... IN (SELECT key FROM chars WHERE data IS NULL) : toute la table).
// Les lectures se font par pages sur une clé ou un index (jamais de curseur ouvert quand le fil rend la main) ; les écritures par
// lots courts (txSliced). Les « + » empêchent SQLite de prendre un index qui relirait toute la table.
// 03/12 : heure du dernier classement (meta ranksAt / guildsAt, ISO) : âge en ms, null si jamais écrit ; /hs/status l'affiche
export const metaAge = (db, k, now = Date.now()) => { try { const t = Date.parse(db.prepare('SELECT v FROM meta WHERE k = ?').get(k)?.v); return Number.isFinite(t) ? now - t : null; } catch { return null; } };
export const metaStamp = (db, k, t = Date.now()) => db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, new Date(t).toISOString());
// 09/12 : orphans = false saute l'étape 5 (filet), faite une fois par jour seulement (gels « purge : orphelins » p95 4 s, 69 en 8 h en prod)
export async function purgeOldSliced(db, today = dayOf(), { slicer, page = 500, orphans = true } = {}) {
  const cut = today - CRAWL.KEEP_DAYS, n = { hist: 0, ms: 0, expired: 0, retry: 0, orphans: 0 };
  const tx = (list, fn, label) => txSliced(db, list, fn, { batch: 500, slicer, label });
  // 1. historique de plus de 30 jours : parcours de hist par sa clé primaire (key, d)
  { const pg = db.prepare('SELECT key, d FROM hist WHERE (key, d) > (?, ?) ORDER BY key, d LIMIT ?'), del = db.prepare('DELETE FROM hist WHERE key = ? AND d = ?');
    for (let k = '', d = -1;;) { const rows = pg.all(k, d, page); const old = rows.filter(r => r.d < cut);
      if (old.length) { await tx(old, r => del.run(r.key, r.d), 'purge : historique'); n.hist += old.length; }
      await slicer.tick('purge : historique (lecture)'); if (rows.length < page) break; ({ key: k, d } = rows.at(-1)); } }
  // 2. marques de la page Stats (ms) : même parcours par (key, what)
  { const pg = db.prepare('SELECT key, what, d FROM ms WHERE (key, what) > (?, ?) ORDER BY key, what LIMIT ?'), del = db.prepare('DELETE FROM ms WHERE key = ? AND what = ?');
    for (let k = '', w = '';;) { const rows = pg.all(k, w, page); const old = rows.filter(r => r.d < cut);
      if (old.length) { await tx(old, r => del.run(r.key, r.what), 'purge : marques'); n.ms += old.length; }
      await slicer.tick('purge : marques (lecture)'); if (rows.length < page) break; ({ key: k, what: w } = rows.at(-1)); } }
  // 3. fiches de plus de 30 jours sans relecture : effacées (chars_new), leurs lignes de classement retirées
  { const pg = db.prepare('SELECT key FROM chars WHERE fetched IS NOT NULL AND fetched < ? LIMIT ?');
    const up = db.prepare('UPDATE chars SET data = NULL, total = NULL, fetched = NULL, nf = NULL, sf = NULL, name = NULL, surname = NULL, cls = NULL, race = NULL, faction = NULL, gname = NULL, next_at = ?, rs = NULL, g1 = NULL, g7 = NULL, hk = NULL, prof = NULL WHERE key = ?');
    const delSk = db.prepare('DELETE FROM sk WHERE key = ?');
    for (;;) { const keys = pg.all(cut, page).map(r => r.key); if (!keys.length) break;
      await tx(keys, k => { up.run(today, k); delSk.run(k); }, 'purge : fiches'); n.expired += keys.length; await slicer.tick('purge : fiches (lecture)'); } }
  // 3 bis. gains de plus de 7 jours
  { const ids = oldGains(db, today); await slicer.tick('purge : vieux gains (lecture)'); if (ids.length) await tx(ids, clearGains(db), 'purge : vieux gains'); n.gains = ids.length; }
  // 4. introuvables : retentés après 30 jours (chars_due)
  { const pg = db.prepare('SELECT key FROM chars WHERE gone > 0 AND next_at <= ? LIMIT ?'), up = db.prepare('UPDATE chars SET gone = 0 WHERE key = ?');
    for (;;) { const keys = pg.all(today, page).map(r => r.key); if (!keys.length) break;
      await tx(keys, k => up.run(k), 'purge : introuvables'); n.retry += keys.length; await slicer.tick('purge : introuvables (lecture)'); } }
  // 5. filet : lignes de classement d'une fiche effacée ailleurs (parcours des clés de sk par sk_key, fiche lue par sa clé)
  if (orphans) { const pg = db.prepare('SELECT DISTINCT key FROM sk WHERE key > ? ORDER BY key LIMIT ?'), gone = db.prepare('SELECT 1 FROM chars WHERE key = ? AND +data IS NOT NULL');
    const delSk = db.prepare('DELETE FROM sk WHERE key = ?'), clr = db.prepare('UPDATE chars SET rs = NULL, g1 = NULL, g7 = NULL, hk = NULL, prof = NULL WHERE key = ? AND +data IS NULL AND +rs IS NOT NULL');
    // 03/12 : une fiche lue à la fois, avec une pause possible toutes les 8 (en prod, 500 lectures d'affilée = gels de 1 à 2 s)
    for (let k = '';;) { const keys = pg.all(k, page).map(r => r.key), orphan = [];
      for (let i = 0; i < keys.length; i++) { if (!gone.get(keys[i])) orphan.push(keys[i]); if ((i & 7) === 7) await slicer.tick('purge : orphelins (lecture)'); }
      if (orphan.length) { await tx(orphan, x => { delSk.run(x); clr.run(x); }, 'purge : orphelins'); n.orphans += orphan.length; }
      await slicer.tick('purge : orphelins (lecture)'); if (keys.length < page) break; k = keys.at(-1); } }
  return n;
}
// prochains travaux : d'abord la découverte, puis les relectures dues
// Ordre de lecture (28/11) : d'abord les relectures dues de ceux qui comptent (inscrits, Scout, guildes suivies, recherchés
// sur le site : prio ≤ 3, ou actifs ces 14 jours) — ce sont elles qui font les gains ; puis, à tour de rôle, la découverte de
// nouveaux personnages (sources sûres et niveaux hauts d'abord) et les autres relectures dues. Avant, la découverte passait
// toujours devant : avec des centaines de milliers d'inconnus, plus aucune relecture ne passait.
let pickTurn = 0;
// régions ouvertes (pause région par région) : fragment SQL construit sur la liste fermée eu / us
export const regionSql = regions => (regions ? `AND region IN (${regions.filter(r => r === 'eu' || r === 'us').map(r => `'${r}'`).join(',') || "''"})` : '');
export function pickWork(db, n, skip, today = dayOf(), regions = null, now = Date.now()) {
  const out = [], R = regionSql(regions);
  // why (30/11) : raison de la lecture, pour les compteurs sur 24 h (reg, hot, prio, fresh, due)
  const take = (rows, why) => { for (const r of rows) if (out.length < n && !skip.has(r.key) && !out.some(o => o.key === r.key)) out.push({ ...r, why }); };
  const lim = n + skip.size, full = () => out.length >= n;
  // 29/11 : inscrits d'abord, puis les joueurs qui progressent (relecture rapprochée due), puis le reste comme avant.
  // 30/11 : on s'arrête dès que n personnages sont trouvés (avant : toutes les requêtes à chaque choix) ; index partiels imposés
  take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_pk_prio WHERE fetched IS NOT NULL AND gone = 0 AND prio = 0 AND next_at <= ? ${R} ORDER BY prio, next_at LIMIT ?`).all(today, lim), 'reg');
  if (full()) return out;
  // 09/12 (« file : remplissage ») : « ORDER BY prio = 0 DESC, hot_at » triait toute la plage due (46 000 lignes sur la copie de prod,
  // 5 à 8 ms à chaque appel). Même ordre en deux lectures sans tri : les inscrits (prio 0, quelques dizaines, par chars_pk_prio), puis
  // les autres dans l'ordre de chars_pk_hot (prio n'est jamais NULL : DEFAULT 9 et MIN avec une valeur connue)
  take(db.prepare(`SELECT key, region, slug, hot_at FROM chars INDEXED BY chars_pk_prio WHERE fetched IS NOT NULL AND gone = 0 AND prio = 0 ${R}`).all()
    .filter(r => r.hot_at != null && r.hot_at <= now).sort((a, b) => a.hot_at - b.hot_at || cmpSql(a.slug, b.slug)).slice(0, lim).map(({ key, region, slug }) => ({ key, region, slug })), 'hot');
  if (full()) return out;
  take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_pk_hot WHERE hot_at IS NOT NULL AND fetched IS NOT NULL AND gone = 0 AND hot_at <= ? AND prio != 0 ${R} ORDER BY hot_at LIMIT ?`).all(now, lim), 'hot');
  if (full()) return out;
  // sources sûres (prio ≤ 3) puis actifs ces 14 jours : même ordre qu'avant (prio, puis next_at), en deux requêtes indexées
  take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_pk_prio WHERE fetched IS NOT NULL AND gone = 0 AND prio <= 3 AND next_at <= ? ${R} ORDER BY prio, next_at LIMIT ?`).all(today, lim), 'prio');
  if (full()) return out;
  take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_pk_act WHERE fetched IS NOT NULL AND gone = 0 AND active_at IS NOT NULL AND prio > 3 AND next_at <= ? AND active_at >= ? ${R} ORDER BY prio, next_at LIMIT ?`).all(today, today - CRAWL.ACTIVE_DAYS, lim), 'prio');
  if (full()) return out;
  // découverte : inscrits et Scout d'abord, puis les plus hauts niveaux quelle que soit la source (28/11 : 1 370 niveaux 60
  // attendaient derrière 276 000 personnages de moins de 40 venus des guildes suivies)
  const fresh = () => {
    take(db.prepare(`SELECT key, region, slug FROM chars WHERE fetched IS NULL AND gone = 0 AND prio <= 1 ${R} ORDER BY prio, level DESC LIMIT ?`).all(lim), 'fresh');
    if (out.length < n) take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_fresh_lv WHERE fetched IS NULL AND gone = 0 ${R} ORDER BY level DESC, prio LIMIT ?`).all(lim), 'fresh');
  };
  const due = () => take(db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_pk_due WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ? ${R} ORDER BY next_at LIMIT ?`).all(today, lim), 'due');
  for (const f of (pickTurn++ % 2 ? [due, fresh] : [fresh, due])) if (out.length < n) f();
  return out;
}
// voie découverte (30/11) : seulement les inconnus, dans l'ordre de fresh() ; rien à lire → la voie reste inactive
// 30/11 (nuit, validé par le user : « fournir US aussi ») : dans la région choisie, d'abord les inscrits et le scout (prio <= 1),
// puis la sonde de guilde (probe : un membre de plus haut niveau d'une guilde dont aucun membre n'est lu ; une lecture donne
// le type de royaume de toute la guilde), puis le reste par niveau
export function pickFresh(db, skip, regions = null, probe = null) {
  const R = regionSql(regions), lim = 1 + skip.size;
  for (const r of db.prepare(`SELECT key, region, slug FROM chars WHERE fetched IS NULL AND gone = 0 AND prio <= 1 ${R} ORDER BY prio, level DESC LIMIT ?`).all(lim)) if (!skip.has(r.key)) return r;
  if (probe) { const p = probe(skip); if (p) return p; }
  // 01/12 (Codex en deux couches, go du user) : fin de la course aux non-lus ; les listes de guilde les comptent (pop_day).
  // Après les inscrits, le scout et la sonde : seulement les niveaux 60 jamais lus (FRESH_MIN_LEVEL)
  const rest = regions?.length === 1 && (regions[0] === 'eu' || regions[0] === 'us')
    ? db.prepare('SELECT key, region, slug FROM chars INDEXED BY chars_fresh_lv WHERE fetched IS NULL AND gone = 0 AND region = ? AND level >= ? ORDER BY level DESC, prio LIMIT ?').all(regions[0], CRAWL.FRESH_MIN_LEVEL, lim)
    : db.prepare(`SELECT key, region, slug FROM chars INDEXED BY chars_fresh_lv WHERE fetched IS NULL AND gone = 0 AND level >= ? ${R} ORDER BY level DESC, prio LIMIT ?`).all(CRAWL.FRESH_MIN_LEVEL, lim);
  for (const r of rest) if (!skip.has(r.key)) return r;
  return null;
}
// part de chaque région dans la découverte : prorata des non-lus, plancher floor (25 %) par région ; sans comptes, parts égales
export function regionShares(waitingBy, regions = ['eu', 'us'], floor = 0.25) {
  const w = regions.map(r => Math.max(0, Number(waitingBy?.[r]) || 0)), sum = w.reduce((a, b) => a + b, 0);
  let s = sum > 0 ? w.map(x => x / sum) : regions.map(() => 1 / regions.length);
  for (let k = 0; k < 3; k++) {   // plancher : les régions sous floor le reçoivent, les autres se partagent le reste au prorata
    const low = s.map(x => x < floor), lowN = low.filter(Boolean).length;
    if (!lowN || lowN * floor >= 1) break;
    const hi = s.reduce((a, x, i) => a + (low[i] ? 0 : x), 0), rest = 1 - lowN * floor;
    s = s.map((x, i) => (low[i] ? floor : hi > 0 ? (x / hi) * rest : rest / (regions.length - lowN)));
  }
  return Object.fromEntries(regions.map((r, i) => [r, s[i]]));
}
// ordre des régions pour le prochain choix : la plus en retard sur sa part d'abord (compte des choix depuis le démarrage)
export function makeRegionPicker() {
  const picked = {};
  return {
    order(shares, open) {
      const total = open.reduce((a, r) => a + (picked[r] ?? 0), 0) + 1;
      return [...open].sort((a, b) => ((shares[b] ?? 0) * total - (picked[b] ?? 0)) - ((shares[a] ?? 0) * total - (picked[a] ?? 0)));
    },
    took(r) { picked[r] = (picked[r] ?? 0) + 1; },
    counts: () => ({ ...picked }),
  };
}
// 16/12 (E2, DEV PERF : lot de 200 ≈ 987 lectures, ≈ 3 s à froid en prod, suspect n° 1 des gels « remplissage ») : lots de 25.
// sonde de guilde : file par région, remplie par lots de 25 guildes sans aucun membre lu (absentes de gagg), dans l'ordre des clés ;
// chaque guilde n'est sondée qu'une fois par tour (le temps que gagg la prenne) ; tour fini : on repart du début
export function makeGuildProbe(db, region, batch = 25, { now = Date.now, rest = 10 * 60e3 } = {}) {
  const start = `${region}/`, end = `${region}0`;   // clés « région/… » : seulement celles de la région ('0' suit '/')
  let cursor = start, queue = [], probed = new Set(), done = 0, idleUntil = 0;   // tour fini : pause de rest (10 min) avant le suivant
  const q = db.prepare(`SELECT g.key AS gk, (SELECT c.key FROM chars c INDEXED BY chars_probe WHERE c.guild = g.key AND c.fetched IS NULL AND c.gone = 0 AND c.guild IS NOT NULL ORDER BY c.level DESC, c.key LIMIT 1) AS ck
    FROM guilds g WHERE g.key > ? AND g.key < ? AND g.region = ? AND NOT EXISTS (SELECT 1 FROM gagg a WHERE a.key = g.key) ORDER BY g.key LIMIT ?`);
  const row = db.prepare('SELECT key, region, slug FROM chars WHERE key = ? AND fetched IS NULL AND gone = 0');
  const refill = () => {
    if (now() < idleUntil) return false;
    const rows = q.all(cursor, end, region, batch);
    if (!rows.length) { cursor = start; probed = new Set(); idleUntil = now() + rest; return false; }
    cursor = rows.at(-1).gk;
    for (const r of rows) if (r.ck && !probed.has(r.gk)) queue.push({ gk: r.gk, ck: r.ck });
    return true;
  };
  return {
    next(skip = new Set()) {
      for (let pass = 0; pass < 3; pass++) {
        while (queue.length) {
          const { gk, ck } = queue.shift();
          if (probed.has(gk) || skip.has(ck)) continue;
          const c = row.get(ck); if (!c) continue;
          probed.add(gk); done++;
          return { ...c, why: 'probe' };
        }
        if (!refill()) return null;
      }
      return null;
    },
    info: () => ({ queued: queue.length, done, cursor, idleUntil: idleUntil > now() ? new Date(idleUntil).toISOString() : null }),
  };
}
// 02/12 (raids) : horodatages de boss d'une lecture complète ; seules les nouvelles valeurs sont écrites
export function saveBossLog(db, key, list, now = Date.now()) {
  if (!list?.length) return 0;
  const ins = db.prepare('INSERT OR IGNORE INTO boss_log (key, id, at, q, name, seen) VALUES (?, ?, ?, ?, ?, ?)');
  // 08/12 (prod : « boss (historique) » 196 ms en moyenne par lecture, jusqu'à 3,5 s) : chaque ligne était sa propre transaction
  // (une écriture dans le WAL par boss) ; une seule transaction par fiche, mêmes lignes
  let n = 0;
  // name ?? null : Node 24 (prod, CI) refuse de lier undefined
  db.exec('SAVEPOINT boss_log');
  try { for (const b of list) if (b.at) n += ins.run(key, b.id, b.at, b.q, b.name ?? null, now).changes; db.exec('RELEASE boss_log'); }
  catch (err) { try { db.exec('ROLLBACK TO boss_log'); db.exec('RELEASE boss_log'); } catch { /* déjà annulée */ } throw err; }
  return n;
}
// 02/12 (soir) : raideurs à relire, guilde par guilde (curseur sur la clé de guilde, index chars_guild), 20 au plus par appel.
// La requête d'origine (chars JOIN guilds ... ORDER BY fetched) prenait chars_due (gone=?) : toute la table relue à chaque remplissage,
// le même gel que « en attente : lecture ». Les « + » interdisent ces index ; un tour fini, on repart du début.
// 16/12 (E2, DEV PERF : 8 guildes ≈ 454 lectures, ≈ 1,4 s, suspect n° 2) : 2 guildes au plus et budgetMs (40 ms) ; au moins une guilde traitée
// (sinon le curseur n'avancerait jamais)
export function raidWatchPick(db, cursor, day, { regions = null, minN60 = RAID_WATCH.MIN_N60, limit = 20, maxGuilds = 2, budgetMs = 40, clock = () => performance.now() } = {}) {
  const t0 = clock();
  const guilds = db.prepare('SELECT key FROM guilds WHERE key > ? AND +n60 >= ? ORDER BY key LIMIT ?');
  const members = db.prepare('SELECT key, region, slug FROM chars WHERE guild = ? AND +level >= 60 AND +gone = 0 AND +fetched IS NOT NULL AND +fetched < ?');
  const rows = []; let cur = cursor ?? '';
  for (const g of guilds.all(cur, minN60, maxGuilds)) {
    for (const r of members.all(g.key, day)) if (!regions || regions.includes(r.region)) rows.push({ key: r.key, region: r.region, slug: r.slug });
    cur = g.key;
    if (rows.length >= limit || clock() - t0 >= budgetMs) break;
  }
  if (cur === (cursor ?? '') && !rows.length) cur = '';   // tour fini (ou aucune guilde) : retour au début
  else if (guilds.all(cur, minN60, 1).length === 0) cur = '';
  return { rows, cursor: cur };
}
// 09/12 (CHEF : gels « dates d'arrivée (rattrapage) ») : un passage du rattrapage. Avant : curseur sur la clé, « data IS NOT NULL »
// testé ligne à ligne dans la table (≈ 560 pages au hasard pour 100 fiches lues, 9 lignes sur 10 n'étant pas lues), toutes les 10 s,
// et tout recommencé à chaque redémarrage (≈ 7,8 h) alors qu'aucune fiche n'en a besoin (copie de prod : 0 sur 8 800 ; chaque écriture
// de fiche appelle indexChar). Désormais : curseur sur le rowid (ordre de la table, ≈ 46 pages), position gardée dans meta
// (atBackfill : « r:<rowid> » en cours, « d:<jour> » fini) ; un tour fini, le suivant attend AT_REST jours (filet de sécurité).
export const AT_REST = 7;
export function atBackfillStep(db, { today = dayOf(), n = 100, budgetMs = 40 } = {}) {
  const st = db.prepare("SELECT v FROM meta WHERE k = 'atBackfill'").get()?.v ?? 'r:0';
  const save = v => db.prepare("INSERT INTO meta (k, v) VALUES ('atBackfill', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(v);
  let from = 0;
  if (st.startsWith('d:')) { if (today - Number(st.slice(2)) < AT_REST) return { idle: true }; }
  else from = Number(st.slice(2)) || 0;
  const rows = db.prepare('SELECT rowid AS r, key FROM chars WHERE rowid > ? AND data IS NOT NULL ORDER BY rowid LIMIT ?').all(from, n);
  if (!rows.length) { save('d:' + today); return { finished: true }; }
  const done = db.prepare(`SELECT 1 FROM sk WHERE key = ? AND at != ${AT_NONE} LIMIT 1`);
  // 02/12 (soir) : 40 ms au plus par passage ; le curseur suit le dernier fait
  let last = from, fixed = 0; const a = performance.now();
  db.exec('SAVEPOINT at_backfill');
  try {
    for (const { r, key } of rows) { if (!done.get(key)) { indexChar(db, key); fixed++; } last = r; if (performance.now() - a > budgetMs) break; }
    save('r:' + last);
    db.exec('RELEASE at_backfill');
  } catch (err) { try { db.exec('ROLLBACK TO at_backfill'); db.exec('RELEASE at_backfill'); } catch { /* déjà annulée */ } throw err; }
  return { last, fixed };
}
export const NOT_MODIFIED = Object.freeze({ notModified: true });   // 02/12 : réponse 304 de Blizzard (If-Modified-Since)
export function dueGuild(db, today = dayOf(), regions = null) {
  return dueGuilds(db, today, regions, 1)[0] ?? null;
}
// 09/12 (« file : remplissage ») : listes de guilde dues, jamais lues d'abord puis les plus anciennes. Avant : « ORDER BY roster_at IS
// NOT NULL, roster_at » triait toutes les guildes dues à chaque appel (presque toutes en prod : 32 000) ; ici deux lectures dans
// l'ordre de l'index guilds_due, arrêtées à limit
export function dueGuilds(db, today = dayOf(), regions = null, limit = 20) {
  const cols = 'key, region, slug, src, rlm', R = regionSql(regions);
  const out = db.prepare(`SELECT ${cols} FROM guilds INDEXED BY guilds_due WHERE roster_at IS NULL ${R} LIMIT ?`).all(limit);
  if (out.length < limit) out.push(...db.prepare(`SELECT ${cols} FROM guilds INDEXED BY guilds_due WHERE roster_at <= ? ${R} ORDER BY roster_at LIMIT ?`).all(today - CRAWL.ROSTER_DAYS, limit - out.length));
  return out;
}

// lectures pour le site
const hydrate = (db, row) => {
  const p = merged(db, row.key, parseData(row.data));
  p.history = sanitizeHk(db.prepare('SELECT d, t, s, hk, r, ll FROM hist WHERE key = ? ORDER BY d').all(row.key)
    .map(h => ({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), ...(h.hk != null ? { hk: h.hk } : {}), ...(h.r != null ? { r: h.r } : {}), ...(h.ll ? { ll: h.ll } : {}) })));   // sauts de victoires honorables impossibles retirés
  p.fetched = row.fetched;
  return p;
};
// history: false (30/11, statistiques) : sans charger la table des historiques (des millions de points, ≈ 1 Go au total)
// trim (30/11, soir) : sans les champs que les statistiques n'utilisent pas (armes, réputations, addon, images, loots…)
export const STATS_DROP = ['weaponList', 'weapons', 'weaponsSource', 'reps', 'dropamine', 'dropamineAt', 'loots', 'render', 'inset', 'mediaAt', 'pvpArmory', 'played', 'playedAt', 'via', 'preview', 'complete', 'max', 'equippedItems'];
export function allPlayers(db, { history = true, trim = false, region = null } = {}) {
  const hist = new Map();
  if (history) for (const h of db.prepare('SELECT key, d, t, s, hk, r, ll FROM hist ORDER BY key, d').iterate())
    (hist.get(h.key) ?? hist.set(h.key, []).get(h.key)).push({ d: isoDay(h.d), t: h.t, s: JSON.parse(h.s), ...(h.hk != null ? { hk: h.hk } : {}), ...(h.r != null ? { r: h.r } : {}), ...(h.ll ? { ll: h.ll } : {}) });
  const out = [];
  // region (30/11) : une seule région à la fois (fil des statistiques : pic de mémoire divisé), même filtre que p.region || 'eu'
  const rows = region ? db.prepare("SELECT key, data, fetched FROM chars WHERE data IS NOT NULL AND COALESCE(json_extract(unz(data), '$.region'), 'eu') = ?").iterate(region) : db.prepare('SELECT key, data, fetched FROM chars WHERE data IS NOT NULL').iterate();
  for (const r of rows) {
    const p = parseData(r.data); if (history) p.history = sanitizeHk(hist.get(r.key) ?? []); p.fetched = r.fetched;
    if (trim) for (const k of STATS_DROP) delete p[k];
    out.push(p);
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
// 03/12 (/hs/search à 5 s même pour 77 réponses, 13–30 s en prod) : sans ANALYZE, SQLite prenait l'index chars_due (gone = 0) et
// relisait les 2,2 M fiches ; « +c.gone » le lui interdit. c.key en dernier critère : ordre des ex æquo fixe.
// 03/12 (soir, encore 15–30 s à froid en prod) : un mot = deux temps. 1) les 20 réponses choisies dans les index chars_nfs /
// chars_sfs seuls (type de royaume de la guilde : clé primaire de gagg, au lieu d'agréger tout gagg à chaque recherche) ; 2) la
// ligne de ces 20 fiches seulement. Mêmes réponses, même ordre qu'avant (test search-plan.test.mjs).
const SEARCH_PICK = c => `SELECT c.key, COALESCE(c.rs, (SELECT MAX(g.rs) FROM gagg g WHERE g.key = c.guild)) AS rsx, c.data IS NOT NULL AS isread,
    c.total, c.level FROM chars c WHERE c.${c} >= ? AND c.${c} < ? AND +c.gone = 0`;
export const SEARCH_ONE = `SELECT * FROM (${SEARCH_PICK('nf')} UNION ${SEARCH_PICK('sf')}) ORDER BY (rsx = ?) DESC, isread DESC, total DESC, level DESC, key LIMIT ?`;
export function searchChars(db, q, limit = 20, rs = 0) {
  const words = fold(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length || words[0].length < 2) return [];
  const [a, b] = words, hi = s => s + '\u{10FFFF}', rsN = Number(rs) || 0;
  const out = r => ({ key: r.key, region: r.region, slug: r.slug, name: r.name, surname: r.surname, level: r.level, classId: r.cls, total: r.total, guild: r.gname, read: !!r.isread, rs: r.rsx ?? null });
  if (b) {
    const cols = 'c.key, c.region, c.slug, c.name, c.surname, c.level, c.cls, c.total, c.gname, c.data IS NOT NULL AS isread, COALESCE(c.rs, (SELECT MAX(g.rs) FROM gagg g WHERE g.key = c.guild)) AS rsx';
    return db.prepare(`SELECT ${cols} FROM chars c WHERE c.nf = ? AND c.sf >= ? AND c.sf < ? AND +c.gone = 0 ORDER BY (rsx = ?) DESC, isread DESC, c.total DESC, c.level DESC, c.key LIMIT ?`).all(a, b, hi(b), rsN, limit).map(out);
  }
  const row = db.prepare('SELECT key, region, slug, name, surname, level, cls, total, gname FROM chars WHERE key = ?');
  return db.prepare(SEARCH_ONE).all(a, hi(a), a, hi(a), rsN, limit).map(k => { const r = row.get(k.key); return r && out({ ...r, isread: k.isread, rsx: k.rsx }); }).filter(Boolean);
}
export function knownCounts(db, region) {
  // 09/12 (prod : walWorker = 1 bloqué) : quatre comptages de toute la région (≈ 3 s chacun sur la copie de prod) retenaient la recopie
  // du WAL. Par tranches de rowid (groupSliced : mêmes groupes, même ordre) ; total, 60, classes et tranches toujours d'un même comptage.
  const q = (sql, group) => groupSliced(db, sql, [region], { group, sum: ['n'] });
  const base = "FROM chars NOT INDEXED WHERE {R} AND region = ? AND gone = 0 AND cls IS NOT NULL";
  // 04/12 (COMMUNICATION : trois totaux de niveau 60 différents, 180 475 / 180 507 / 180 536) : total, niveau 60, classes et tranches
  // tirés d'un seul comptage (classe × tranche). Avant : une requête chacun, et le relevé (autre connexion) écrivait entre deux.
  const cl = q(`SELECT cls, CASE WHEN level >= 60 THEN 60 ELSE (level / 10) * 10 END AS k, COUNT(*) AS n ${base} GROUP BY cls, k`, ['cls', 'k']);
  const sumBy = (rows, key) => { const o = {}; for (const r of rows) o[r[key]] = (o[r[key]] ?? 0) + r.n; return o; };
  const at60 = cl.filter(r => r.k === 60), byLevel = sumBy(cl.filter(r => r.k != null), 'k');
  return {
    n: cl.reduce((t, r) => t + r.n, 0), lvl60: at60.reduce((t, r) => t + r.n, 0),
    classes: sumBy(cl, 'cls'),
    classes60: sumBy(at60, 'cls'),
    races: Object.fromEntries(q(`SELECT race AS k, COUNT(*) AS n ${base} AND race IS NOT NULL GROUP BY race`, ['k']).map(r => [r.k, r.n])),
    factions: Object.fromEntries(q(`SELECT faction AS k, COUNT(*) AS n ${base} AND faction IS NOT NULL GROUP BY faction`, ['k']).map(r => [r.k, r.n])),
    levels: Object.entries(byLevel).map(([k, n]) => ({ a: +k, b: +k === 60 ? 60 : +k + 9, n })).sort((x, y) => x.a - y.a),
    guilds: groupSliced(db, "SELECT DISTINCT gname FROM chars NOT INDEXED WHERE {R} AND region = ? AND gone = 0 AND gname IS NOT NULL", [region], { group: ['gname'] }).length,
  };
}
// 09/12 (lien streamer → guilde) : état connu de quelques clés, sans charger les fiches (clé primaire seulement, 400 clés au plus).
// gname vient de l'armurerie (profil ou liste de membres de la guilde) ; fetched = dernière lecture du profil (ms) ou null.
export function charsBriefDb(db, keys) {
  const ks = [...new Set((keys ?? []).filter(validCharKey))].slice(0, 400), out = [];
  const q = db.prepare('SELECT key, region, name, surname, gname, guild, cls, level, fetched, gone, rs FROM chars WHERE key = ?');
  for (const k of ks) { const r = q.get(k); if (r) out.push(r); }
  return out;
}
// personnages par prénom et nom repliés (sans accents ni casse), [[nf, sf], …] (200 paires au plus, 20 personnages par paire).
// Index du prénom (chars_nf ou chars_nfs, comme la recherche du site) ; nom filtré sur ces lignes. Personnage disparu : nf effacé, donc jamais trouvé ici.
// 09/12 (CHEF : gels « api:charsByNames ») : avant, l'index du prénom puis la table ligne à ligne pour le nom (un prénom courant :
// des milliers de lignes ; copie de prod, 200 paires : 28 000 pages lues, 150 ms à chaud). Ici les deux index couvrants se croisent
// (chars_sfs ∩ chars_nfs, clés seulement) : 2 100 pages, 55 ms, mêmes clés. Seule différence : au-delà de 20 homonymes, les 20 gardés
// sont les premiers par clé (avant : par ordre de la table).
const NAMES_SQL = 'SELECT key FROM chars INDEXED BY chars_sfs WHERE sf = ? INTERSECT SELECT key FROM chars INDEXED BY chars_nfs WHERE nf = ? LIMIT 20';
export function charsByNamesDb(db, pairs) {
  const ids = new Set(), q = db.prepare(NAMES_SQL);
  for (const [nf, sf] of (pairs ?? []).slice(0, 200)) { if (typeof nf !== 'string' || typeof sf !== 'string' || !nf || !sf) continue; for (const r of q.all(fold(sf), fold(nf))) ids.add(r.key); }
  return charsBriefDb(db, [...ids]);
}
// 09/12 (CHEF : gels « api:charsByNames » de 3 à 6 s après le redémarrage, jusqu'à 200 paires d'un bloc) : mêmes réponses que
// charsByNamesDb, mais le fil rend la main dès que budgetMs est dépassé (entre deux paires)
export async function charsByNamesSliced(db, pairs, budgetMs = 30) {
  const ids = new Set(), q = db.prepare(NAMES_SQL);
  let a = performance.now();
  for (const [nf, sf] of (pairs ?? []).slice(0, 200)) {
    if (typeof nf !== 'string' || typeof sf !== 'string' || !nf || !sf) continue;
    for (const r of q.all(fold(sf), fold(nf))) ids.add(r.key);
    if (performance.now() - a > budgetMs) { await new Promise(r => setImmediate(r)); a = performance.now(); }
  }
  return charsBriefDb(db, [...ids]);
}
// membres connus de la guilde du titre (« <Echo> »), 3 noms au plus, 1 000 membres par guilde ; guilde cherchée par sa clé
// (slug Blizzard : minuscules, espaces → tirets ; apostrophe gardée, retirée ou en tiret), en eu et en us : clé primaire et index chars_guild seulement
export function guildRosterDb(db, names) {
  const out = [], g = db.prepare('SELECT key, region, name FROM guilds WHERE key = ?');
  const m = db.prepare('SELECT key, region, name, surname, gname, guild, cls, level, fetched, gone, rs FROM chars WHERE guild = ? LIMIT 1000');
  for (const n of (names ?? []).slice(0, 3)) {
    const base = String(n ?? '').trim().toLowerCase().slice(0, 60);
    const slugs = [...new Set([base.replace(/\s+/g, '-'), base.replace(/['’]/g, '').replace(/\s+/g, '-'), base.replace(/['’\s]+/g, '-')])].filter(Boolean);
    for (const region of ['eu', 'us']) for (const sl of slugs) { const gr = g.get(region + '/' + sl); if (gr) for (const r of m.all(gr.key)) out.push({ ...r, gname: r.gname ?? gr.name }); }
  }
  return out;
}
export function guildMembers(db, gkey) {
  const g = db.prepare('SELECT key, name, members, roster_at FROM guilds WHERE key = ?').get(gkey);
  const agg = db.prepare('SELECT rs, faction FROM gagg WHERE key = ? ORDER BY n DESC LIMIT 1').get(gkey);
  const region = gkey.split('/')[0];
  // 03/12 (CHEF : /hs/guild 30 s en prod) : « guild = ? OR (guild IS NULL AND gname = ?) » empêchait l'index chars_guild et parcourait
  // toute la région (index chars_rank). Les membres connus par le seul nom de guilde n'existent plus (guild est rempli à l'ajout : 0 ligne
  // sur la copie de la base) : l'index des guildes suffit.
  const rows = db.prepare(`SELECT key, name, surname, level, cls, race, faction, total, fetched, data IS NOT NULL AS isread FROM chars INDEXED BY chars_guild
    WHERE guild = ? AND gone = 0 AND region = ? ORDER BY total DESC, level DESC LIMIT 2000`).all(gkey, region);
  return { key: gkey, name: g?.name ?? null, roster: g?.members ?? null, rosterAt: g?.roster_at ?? null, rs: agg?.rs ?? null, faction: agg?.faction ?? null,
    members: rows.map(r => ({ key: r.key, name: r.name, surname: r.surname, level: r.level, classId: r.cls, raceId: r.race, faction: r.faction, total: r.total, read: !!r.isread, fetched: r.isread ? r.fetched : null })) };   // fetched : jour de la dernière lecture
}
export function rankPage(db, region, page = 1, per = 50) {
  // 10/12 (CHEF : /hs/rank?r=eu en 503 après chaque redémarrage) : ce compte passait par chars_g7 (region) et lisait la ligne de chaque
  // personnage de la région pour tester data (≈ 1,27 M lectures : 22 s sur le PC chaud, bien plus à froid en prod, fil de lecture bloqué).
  // L'index partiel chars_read (fiches lues seulement) suffit, lu seul : 57 ms, même compte.
  const R = hasIndex(db, 'chars_read') ? ' INDEXED BY chars_read' : '';
  const n = db.prepare(`SELECT COUNT(*) AS n FROM chars${R} WHERE data IS NOT NULL AND region = ?`).get(region).n;
  const rows = db.prepare('SELECT data, fetched FROM chars WHERE region = ? AND data IS NOT NULL ORDER BY total DESC, key LIMIT ? OFFSET ?').all(region, per, (page - 1) * per);
  return { total: n, page, per, rows: rows.map((r, i) => { const p = parseData(r.data); return { r: (page - 1) * per + i + 1, key: p.key, name: p.name, surname: p.surname, level: p.level, classId: p.classId, total: p.total, guild: p.guild?.name ?? null, fetched: r.fetched }; }) };
}
// 08/12 : index chars_read et chars_pk_due quand ils existent (créés par le fil du relevé ; la connexion du fil des statistiques est en
// lecture seule) ; sinon les requêtes d'avant. Mêmes comptes (test counts.test.mjs).
const hasIndex = (db, name) => { try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?").get(name); } catch { return false; } };
// 09/12 (CHEF) : known, waiting et waitingBy, les trois lectures longues du job « counts » (11 à 14 s à froid en prod, ≈ 160 Mo
// d'index), comptés par petits groupes le long des index (countTree) : même total, plus aucune requête longue.
export function crawlCounts(db, today = dayOf()) {
  const one = sql => db.prepare(sql).get(today - CRAWL.ACTIVE_DAYS)?.n ?? 0;
  const R = hasIndex(db, 'chars_read') ? ' INDEXED BY chars_read' : '', D = hasIndex(db, 'chars_pk_due') ? ' INDEXED BY chars_pk_due' : '';
  // known et waiting d'un seul parcours de chars_new_lv (fetched, gone, level) : waiting = le groupe (fetched NULL, gone 0)
  let waiting = 0;
  const known = countTree(db, 'chars INDEXED BY chars_new_lv', '1', ['fetched', 'gone', 'level'], { split: 2,
    onGroup: (v, n) => { if (v.length === 2 && v[0] === null && v[1] === 0) waiting = n; } });
  const waitingBy = {};
  countTree(db, 'chars INDEXED BY chars_pending', 'data IS NULL AND gone = 0', ['region', 'prs', 'level'], { split: 2,
    onGroup: (v, n) => { if (v.length === 1 && n > 0) waitingBy[v[0]] = n; } });
  // 16/12 (CHEF, /admin/vigie) : lus par région (fiches non effacées), un parcours de l'index chars_read (comme « read ») ;
  // connus par région = lus + non lus (waitingBy, déjà compté) : fiches non effacées, sans nouvelle lecture de la table
  const readBy = {};
  for (const x of db.prepare(`SELECT region, COUNT(*) AS n FROM chars${R} WHERE data IS NOT NULL AND gone = 0 GROUP BY region`).all()) if (x.region != null && x.n > 0) readBy[x.region] = x.n;
  const knownBy = {};
  for (const k of new Set([...Object.keys(waitingBy), ...Object.keys(readBy)])) knownBy[k] = (waitingBy[k] ?? 0) + (readBy[k] ?? 0);
  const sorted = o => Object.fromEntries(Object.entries(o).sort((a, b) => cmpSql(a[0], b[0])));
  return {
    known,
    read: db.prepare(`SELECT COUNT(*) AS n FROM chars${R} WHERE data IS NOT NULL`).get().n,
    waiting,
    due: db.prepare(`SELECT COUNT(*) AS n FROM chars${D} WHERE fetched IS NOT NULL AND gone = 0 AND next_at <= ?`).get(today).n,
    gone: db.prepare('SELECT COUNT(*) AS n FROM chars WHERE gone > 0').get().n,
    active: one('SELECT COUNT(*) AS n FROM chars WHERE active_at >= ?'),
    lvl60: db.prepare(`SELECT COUNT(*) AS n FROM chars${R} WHERE data IS NOT NULL AND level >= 60`).get().n,
    guilds: db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n,
    guildsDue: db.prepare('SELECT COUNT(*) AS n FROM guilds WHERE roster_at IS NULL OR roster_at <= ?').get(today - CRAWL.ROSTER_DAYS).n,
    // guildes distinctes parmi les personnages lus (accueil du site), toutes régions : même nom dans deux régions = deux guildes
    guildsRead: db.prepare(`SELECT COUNT(DISTINCT region || '/' || gname) AS n FROM chars${R} WHERE data IS NOT NULL AND gone = 0 AND gname IS NOT NULL`).get().n,
    // 30/11 (nuit) : non-lus par région (index partiel chars_pending), pour la part de chaque région dans la découverte
    waitingBy: sorted(waitingBy),
    knownBy: sorted(knownBy), readBy: sorted(readBy),
  };
}

// 08/12 : fil de recopie du WAL (wal-worker.mjs) ; info() : dernière recopie ; relancé (une fois par minute au plus) s'il s'arrête.
// 08/12 (soir, 1er déploiement retiré) : un lecteur resté ouvert ailleurs empêche toute recopie (« done 0 ») ; le WAL est monté à
// 559 Mo, puis, le lecteur fermé, la recopie automatique du fil du relevé (au-delà de 40 000 pages) a tout recopié d'un coup dans ce
// fil (gel de 42,6 s). Désormais : recopie à part toutes les 5 s (elle rattrape l'arriéré dès que le lecteur se ferme, hors du fil
// du relevé) ; le fil du relevé ne recopie lui-même qu'en dernier recours (WAL_SAFETY, ≈ 1 Go) ; alerte au journal si rien ne passe.
// Réglage walWorker (0 par défaut) : 0 = comme avant le 08/12 (recopie automatique de ce fil à WAL_OLD pages, pas de fil à part),
// 1 = fil à part ; changeable sans redémarrage (premier déploiement : le gros du gain d'abord, le fil du WAL ensuite).
export const WAL_OLD = 10000, WAL_SAFETY = 250000, WAL_EVERY = 5e3, WAL_STUCK_PAGES = 25600, WAL_STUCK_MS = 60e3, WAL_WARN_EVERY = 5 * 60e3;
// alerte : plus de WAL_STUCK_PAGES pages (100 Mo) pas encore recopiées depuis plus de WAL_STUCK_MS, répétée toutes les 5 min
export function startWalWorker(file, { every = WAL_EVERY, log = console, stuckPages = WAL_STUCK_PAGES, stuckMs = WAL_STUCK_MS, warnEvery = WAL_WARN_EVERY } = {}) {
  let w = null, last = null, starts = 0, lastStart = 0, stopped = false, stuckSince = null, warnedAt = 0, stuck = null;
  const start = () => {
    if (stopped || Date.now() - lastStart < 60e3) return;
    lastStart = Date.now(); starts++;
    try {
      w = new Worker(new URL('./wal-worker.mjs', import.meta.url), { workerData: { file, every, truncateAt: stuckPages } });
      w.unref();
      w.on('message', m => {
        if (m?.type !== 'wal') return;
        last = m;
        if (m.error) { log.warn?.(`WAL (fil de recopie) : ${m.error}`); return; }
        // recopie bloquée : beaucoup de pages pas encore recopiées (un lecteur garde une vue ancienne)
        if (m.log - m.done >= stuckPages) {
          stuckSince ??= m.at;
          stuck = { since: stuckSince, log: m.log, done: m.done };
          if (m.at - stuckSince >= stuckMs && m.at - warnedAt >= warnEvery) {
            warnedAt = m.at;
            log.warn?.(`WAL : recopie bloquée depuis ${Math.round((m.at - stuckSince) / 60e3)} min (${Math.round((m.log - m.done) * 4096 / 1048576)} Mo pas encore recopiés, ${m.log} pages) : un lecteur reste ouvert`);
          }
        } else { stuckSince = null; stuck = null; }
      });
      w.on('error', err => log.warn?.(`WAL (fil de recopie) : ${err.message}`));
      w.on('exit', () => { w = null; if (!stopped) setTimeout(start, 60e3).unref?.(); });
    } catch (err) { log.warn?.(`WAL (fil de recopie) : ${err.message}`); }
  };
  start();
  return { info: () => ({ last, starts, running: !!w, stuck }), now: () => w?.postMessage('now'), stop: () => { stopped = true; w?.postMessage('stop'); } };
}

// ---------------------------------------------------------------------------------------------- moteur
// expectedEgress : sortie attendue du relais (variable EXPECTED_EGRESS de server/.env, jamais dans le dépôt public) ; à défaut, apprise
export function startCrawl({ stateDir, clientId, clientSecret, readRaw, netCheck = null, log = console, relay = null, expectedEgress = null }) {
  // adresses Blizzard : en direct ou par le relais (réglage admin relay), voir lib.makeBnet ; aucun repli vers le direct
  const bnet = makeBnet(relay), relayInfo = { egress: null, checkedAt: null, error: null };
  mkdirSync(stateDir, { recursive: true });
  // démarrage chronométré, étape par étape (status().boot) : pour savoir ce qui retient le relevé après un redémarrage
  const boot = { startedAt: new Date().toISOString(), readyAt: null, warmUntil: null, ms: {} };   // 16/12 (E4) : warmUntil = fin de la montée en douceur
  const timed = async (k, fn) => { const t = Date.now(); try { return await fn(); } finally { boot.ms[k] = Date.now() - t; } };
  let t0 = Date.now();
  const db = openCrawlDb(join(stateDir, 'crawl.db'));
  // 02/12 (prod : base de 2,35 Go, WAL de 854 Mo, cache de 16 Mo) : cache de 64 Mo pour ce fil ; le WAL est recopié par le fil des
  // statistiques (checkpoint toutes les 5 min, stats-worker.mjs) et ramené à 64 Mo au plus ; le checkpoint automatique de ce fil
  // (recopie dans le fil du relevé, plusieurs secondes avec un gros WAL) ne sert plus que de secours (10 000 pages) ;
  // busy_timeout : la troncature du WAL prend un instant le verrou d'écriture
  // 08/12 : ce secours se déclenchait toutes les 10 à 80 s à 5 appels/s (gels de 1 à 5 s). La recopie est faite toutes les 30 s par
  // un fil à part (wal-worker.mjs) ; le secours de ce fil passe à WAL_SAFETY pages (≈ 1 Go), au cas où ce fil s'arrêterait.
  db.exec(`PRAGMA cache_size = -65536; PRAGMA journal_size_limit = 67108864; PRAGMA wal_autocheckpoint = ${WAL_OLD}; PRAGMA busy_timeout = 5000`);   // 10/12 : 2 s → 5 s (8 « database is locked » en 24 h pendant la recopie du WAL)
  let wal = null;   // fil de recopie (réglage walWorker), null = recopie automatique de ce fil comme avant
  const walSetting = on => {
    if (on && !wal) { wal = startWalWorker(join(stateDir, 'crawl.db'), { log }); setAutoCheckpoint(db, WAL_SAFETY); (log.info ?? log.warn)?.('WAL : recopie par un fil à part (walWorker = 1)'); }   // 10/12 : info (à chaque démarrage, voulu)
    else if (!on && wal) { wal.stop(); wal = null; setAutoCheckpoint(db, WAL_OLD); log.warn?.('WAL : recopie par le fil du relevé (walWorker = 0)'); }
  };
  boot.ms.open = Date.now() - t0;
  let target = CRAWL.RATE, rate = CRAWL.RATE, last429 = 0, bucket = 0, lastFill = Date.now(), tok = null, tokExp = 0, stopped = false, busy = 0, errors = 0, lastErr = null, refused = 0, manualWaiting = 0;
  const manualMin = new Array(60).fill(0);   // appels manuels par minute (visiteurs, connexions Battle.net, sondes, jeton)
  const laneMin = { main: new Array(60).fill(0), disc: new Array(60).fill(0) }, readMin = { main: new Array(60).fill(0), disc: new Array(60).fill(0) };
  let discAdmin = 2, dayCap = null, brake = { factor: 1, hard: false, reserve: BRAKE.RESERVE_MIN, budget: HOUR_MAX - BRAKE.RESERVE_MIN, level: 0, reason: null };
  const minutes = new Array(60).fill(0), minuteOf = () => Math.floor(Date.now() / 60e3);
  let curMin = minuteOf();
  const count = (n, manual, lane = null, reads = 0) => { if (n) tally('calls', n); const m = minuteOf(); while (curMin < m) { curMin++; const i = curMin % 60; minutes[i] = 0; manualMin[i] = 0; laneMin.main[i] = 0; laneMin.disc[i] = 0; readMin.main[i] = 0; readMin.disc[i] = 0; } minutes[m % 60] += n; if (manual) manualMin[m % 60] += n; else if (lane) laneMin[lane][m % 60] += n; if (reads && lane) readMin[lane][m % 60] += reads; };
  const sumLast = (arr, k) => { count(0); let t = 0; for (let i = 0; i < k; i++) t += arr[(curMin - i + 60) % 60]; return t; };
  const lastFullMinute = arr => { count(0); return arr[(curMin + 59) % 60]; };
  const manualLastHour = () => sumLast(manualMin, 60), manualLast15 = () => sumLast(manualMin, 15);
  const manualLastMin = () => { count(0); return manualMin[curMin % 60] + manualMin[(curMin + 59) % 60]; };
  const callsLastHour = () => { count(0); return minutes.reduce((a, b) => a + b, 0); };
  const callsLast10 = () => { count(0); let n = 0; for (let i = 1; i <= 10; i++) n += minutes[(curMin - i + 60) % 60]; return n; };
  const inflight = new Set();
  // lectures demandées par les visiteurs (recherche d'un nom inconnu, fiche à jour) : limitées (GUARD.LOOKUP_*), noms introuvables gardés 24 h
  const lookTimes = [], misses = new Map(); let lookupRefused = 0;
  const refreshTimes = []; let refreshCount = 0;   // 02/12 : bouton « Rafraîchir » (plafond global à part, REFRESH)
  let SCHED_ON = false;   // 02/12 : file unique (réglage scheduler)
  let refreshIpDay = REFRESH.IP_DAY, refreshPerCharMs = REFRESH.PER_CHAR_MS;   // 02/12 : réglables dans l'admin
  const refreshByIp = { day: 0, by: new Map() };   // rafraîchissements mis en file ou faits, par adresse et par jour UTC
  const visitorRead = () => {
    const now = Date.now(); while (lookTimes.length && now - lookTimes[0] >= 3600e3) lookTimes.shift();
    if (lookupAllowed(lookTimes, now)) { lookupRefused++; return false; }
    lookTimes.push(now); return true;
  };
  const feed = []; let feedId = 0;
  const note = ev => { feed.push({ id: ++feedId, t: Date.now(), ...ev }); if (feed.length > 200) feed.shift(); };
  // 16/12 (CHEF, gels) : « repos » marqué avant chaque attente (mark est défini plus bas : appelé seulement en marche)
  // (DEV PERF) « repos (fini) » au réveil : un gel marqué « repos » est PENDANT l'attente, « repos (fini) » = notre code juste après une attente
  const sleep = ms => { try { mark('repos'); } catch { /* avant l'initialisation */ } return new Promise(r => setTimeout(() => { try { mark('repos (fini)'); } catch { /* idem */ } r(); }, ms)); };
  // garde-fous durs (crawl-lib.GUARD, 29/11) : un appel toutes les 1/rate s avec ±20 % d'aléa (jamais de rafale, jamais plus de
  // PER_SEC), budget par heure et par jour pour les deux régions ensemble, visiteurs compris, et au plus INFLIGHT requêtes en cours.
  // Un visiteur (recherche, fiche demandée) passe avant le relevé de fond, qui lui cède la place tant qu'il attend.
  // 30/11 : deux voies (principale = crawlRate, découverte = discoveryRate), chacune régulière à son rythme, 7 / s au total ;
  // le frein adaptatif (crawl-lib.brakeStep) les ralentit ensemble quand le manuel monte ; garde dure à GUARD.HARD tout compris.
  // Le manuel passe sur la voie principale, sans frein ; au-delà de la garde dure, il attend (15 s au plus) puis est refusé.
  const nextSlot = { main: 0, disc: 0 }; let running = 0; const gateQ = [];
  const discNominal = () => { const base = pause ? fullRate() : adminRate; return target > 0 && base > 0 ? discAdmin * Math.min(1, rate / base) : 0; };
  let discovering = true;   // 30/11 : reste-t-il des inconnus ? (vu par la voie découverte) ; oui → la découverte prend 60 % du total
  const nominalRates = () => laneRates(rate, discNominal(), discovering, fallback.active ? null : tier.level);
  const laneEff = () => {
    const n = nominalRates(), f = brake.hard ? 0 : brake.factor * (recovery?.factor ?? 1);
    const cap = fallback.active && n.main + n.disc > 0 ? Math.min(1, FALLBACK.RATE / (n.main + n.disc)) : 1;   // secours direct : 3 / s au plus
    return { main: n.main * f * cap, disc: n.disc * f * cap };
  };
  const budgetNow = hard => { const h = callsLastHour(); return { hour: h, bg: h - manualLastHour(), day: daily.calls, dayCap, hard }; };
  async function take(n, manual = false, lane = 'main') {
    if (manual) manualWaiting++;
    const t0 = Date.now();
    try {
      for (;;) {
        if (stopped) throw new Error('arrêté');
        const why = budgetAllows(budgetNow(manual ? false : brake.hard), n, manual);
        if (why) {
          if (manual && (why === 'jour' || Date.now() - t0 > 15e3)) throw tokenPause(why === 'jour' ? 'garde-fou : plafond du jour atteint' : "garde-fou : garde dure de l'heure atteinte");
          await sleep(manual ? 1000 : why === 'jour' ? 10 * 60e3 : 30e3); continue;
        }
        if (!manual && manualWaiting > 0) { await sleep(100); continue; }
        if (rate <= 0) { if (manual) throw tokenPause('relevé en pause'); await sleep(5000); continue; }
        const eff = laneEff(), r = SCHED_ON ? (manual ? Math.max(eff.main + eff.disc, nominalRates().main) : eff.main + eff.disc) : manual ? Math.max(eff.main, nominalRates().main) : eff[lane];
        if (!(r > 0)) { await sleep(5000); continue; }
        const now = Date.now(), slot = SCHED_ON || manual ? 'main' : lane;   // 02/12 : file unique → un seul créneau, au débit total
        if (now < nextSlot[slot]) { await sleep(Math.min(nextSlot[slot] - now, 5000)); continue; }
        nextSlot[slot] = now + (SCHED_ON && !manual && Date.now() - last429 > SCHED_429_MS ? schedGap(r, fallback.active ? GUARD.PER_SEC : tier.level) : paceGap(r, Math.random, SCHED_ON ? GUARD.PER_SEC : slot === 'disc' ? GUARD.DISC_BOOST_MAX : GUARD.MAIN_TIER_MAX)) * n;   // 30/11 : plafonds des voies au partage 60 % et aux paliers
        count(n, manual, lane); return;
      }
    } finally { if (manual) manualWaiting--; }
  }
  // appels faits par le fil principal (connexion Battle.net, personnages du compte) : comptés ici, sous la même garde dure
  async function manualCall(n = 1) {
    const t0 = Date.now();
    if (bnet.via === 'relay' && !egress.ok) return { ok: false, why: 'sortie' };   // sortie du relais non vérifiée ou inattendue : rien ne part
    for (;;) {
      const why = budgetAllows(budgetNow(false), n, true);
      if (!why) { count(n, true); return { ok: true }; }
      if (why === 'jour' || Date.now() - t0 > 15e3) return { ok: false, why };
      await sleep(1000);
    }
  }
  // ---------------------------------------------------------------- pilote automatique (30/11)
  // Décisions prises seul et notées (autolog) : pause et reprise après panne réseau/relais (attente ≤ 30 min, /health du relais
  // vérifié avant de reprendre), reprise douce après chaque disjoncteur, arrêt net si la sortie du relais n'est pas celle attendue,
  // plafonds atteints et repris. Les vrais refus de Blizzard (403/429) gardent l'arrêt net et l'attente longue.
  const autolog = makeAutoLog(30);
  let recovery = null, apWasOpen = false, apCap = null;
  const EGRESS_FILE = join(stateDir, 'egress.json');
  // Hardcore (préparation) : veille des styles et des champs du profil, alerte admin à la première apparition
  const hcWatch = makeHcWatch(join(stateDir, 'hc-watch.json'));
  const RS_FILE = join(stateDir, 'rulesets.json');
  const egress = { expected: isIPv4(expectedEgress) && expectedEgress !== BLOCKED_EGRESS ? expectedEgress : null, learned: null, seen: null, ok: false, checkedAt: null, stopped: false, error: null };
  try { const e = JSON.parse(readFileSync(EGRESS_FILE, 'utf8')); if (isIPv4(e?.learned) && e.learned !== BLOCKED_EGRESS) egress.learned = e.learned; } catch { /* rien de noté */ }
  const egressExpected = () => egress.expected || egress.learned;
  // paliers (7 → 8 → 9 / s) et secours en sortie directe (30/11, validés par le user) : voir crawl-lib (tierTick, fallbackDecision)
  const TIER_FILE = join(stateDir, 'tier.json'), FALLBACK_FILE = join(stateDir, 'fallback.json');
  let tier = (() => { try { const t = tierTick(JSON.parse(readFileSync(TIER_FILE, 'utf8')), { now: Date.now() }); return { level: t.level, at: t.at }; } catch { return { level: TIER.MIN, at: Date.now() }; } })();
  const saveTier = () => { try { writeFileSync(TIER_FILE, JSON.stringify({ level: tier.level, at: tier.at })); } catch { /* disque */ } };
  const fallback = { active: false, since: null, offUntil: 0, last: null };
  try { const f = JSON.parse(readFileSync(FALLBACK_FILE, 'utf8')); if (Number.isFinite(f?.offUntil)) fallback.offUntil = f.offUntil; } catch { /* rien */ }
  const saveFallback = () => { try { writeFileSync(FALLBACK_FILE, JSON.stringify({ offUntil: fallback.offUntil })); } catch { /* disque */ } };
  let relayWanted = false, fallbackEnabled = true;
  function decide(action, reason, { next = null, alert = false } = {}) {
    const e = autolog.add({ action, reason, next: Number.isFinite(next) ? new Date(next).toISOString() : next, alert });
    log.warn(`pilote automatique : ${action}${reason ? ` (${reason})` : ''}${e.next ? `, prochaine étape ${e.next}` : ''}`);
    note({ type: 'autopilot', action, alert });
  }
  // contrôle de la sortie du relais (/health) : appelé au démarrage, toutes les 10 min (1 min tant qu'elle n'est pas confirmée)
  // et avant chaque reprise après une panne réseau. Renvoie true si l'on peut appeler Blizzard par le relais.
  async function checkEgress() {
    if (bnet.via !== 'relay') return true;
    const h = await bnet.health();
    relayInfo.checkedAt = new Date().toISOString(); relayInfo.egress = h?.egress ?? null; relayInfo.error = h?.error ?? null;
    egress.checkedAt = relayInfo.checkedAt; egress.seen = h?.egress ?? null; egress.error = h?.error ?? null;
    const d = egressDecision({ seen: egress.seen, expected: egressExpected() });
    if (d === 'learn') { egress.learned = egress.seen; try { writeFileSync(EGRESS_FILE, JSON.stringify({ learned: egress.learned, at: egress.checkedAt })); } catch { /* disque */ } decide('sortie notée', 'première sortie du relais vérifiée, gardée comme référence'); }
    if (d === 'ok' || d === 'learn') {
      egress.ok = true;
      if (egress.stopped) { egress.stopped = false; recovery = recoveryStart(brk.tripsLastHour(), Date.now()); decide('reprise', 'sortie du relais redevenue celle attendue ; reprise douce', { next: recovery.nextStepAt, alert: true }); }
      return true;
    }
    egress.ok = false;
    if (d === 'stop' && !egress.stopped) { egress.stopped = true; decide('arrêt sortie', "la sortie du relais n'est pas celle attendue : plus aucun appel Blizzard", { alert: true }); }
    return false;   // 'unknown' : relais muet, on attend sans appeler Blizzard
  }
  // chaque 15 s : ouverture et fermeture du disjoncteur, reprise douce, plafonds
  function autoTick() {
    const now = Date.now(), open = now < brk.until;
    if (open && brk.kind === 'net' && brk.trips !== confirmedTrip) { confirmedTrip = brk.trips; confirmNet(); }   // chaque nouvelle pause réseau
    if (open && !apWasOpen) {
      const refus = brk.kind === 'refus';
      // 02/12 (soir) : le délai d'un disjoncteur réseau est celui des échecs locaux (30 s, 1, 2 puis 5 min au plus), jamais 30 min ;
      // si la passerelle répondait hors du fil il y a moins de 5 min, c'est un échec local (nos délais), pas une panne réseau
      const local = !refus && gwRecent(now) && frozeRecently(now);   // 10/12 : local = fil du relevé figé (gel > 1 s) dans la dernière minute ; sinon les délais viennent de Blizzard (lent)
      const wait = Math.max(1, Math.round((brk.until - now) / 1000)), waitTxt = wait < 90 ? `${wait} s` : `${Math.round(wait / 60)} min`;
      const slow = !refus && !local && gwRecent(now);
      decide(refus ? 'pause refus' : local ? 'échec local' : slow ? 'Blizzard lent' : 'pause réseau', refus ? `Blizzard ou le relais refuse (arrêt net)${brk.blocked ? ', adresse bloquée' : ''}` : local ? `appels expirés chez nous (fil du relevé figé, passerelle joignable) : nouvel essai dans ${waitTxt}` : slow ? `appels sans réponse de Blizzard en 20 s (fil du relevé non figé, passerelle joignable) : nouvel essai dans ${waitTxt}` : `panne réseau ou relais injoignable : nouvel essai dans ${waitTxt} (5 min au plus), passerelle testée hors du fil`, { next: brk.until, alert: true });
    }
    if (!open && apWasOpen && brk.fails === 0) onBreakerClosed();   // refermé ailleurs (sonde réussie) : même reprise douce
    apWasOpen = open || brk.fails >= 3;
    if (recovery) { const r = recoveryTick(recovery, now); if (!r) decide('rythme plein', 'reprise douce terminée'); else if (r.factor !== recovery.factor) decide('palier', `reprise douce : ${Math.round(r.factor * 100)} %`, { next: r.nextStepAt }); recovery = r; }
    const why = rate > 0 ? budgetAllows(budgetNow(brake.hard)) : null;
    const cap = why === 'heure' || why === 'jour' ? why : null;
    if (cap && cap !== apCap) decide('plafond', cap === 'jour' ? 'plafond du jour atteint : reprise à minuit UTC' : "plafond de l'heure atteint : reprise quand la fenêtre glissante le permet");
    if (!cap && apCap) decide('reprise plafond', 'sous le plafond : le relevé repart');
    apCap = cap;
  }
  // 02/12 (soir, demande du user : « être sûr avant de bloquer tout le site ») : à l'ouverture d'une pause réseau, la passerelle est
  // testée hors de ce fil (fil principal, jamais figé par nos calculs). Si elle répond (404/401), les échecs viennent de chez nous
  // (fil figé, délais dépassés) : nouvel essai dans 30 s au lieu d'attendre. Sinon la pause est gardée (5 min au plus).
  let confirming = false, confirmedTrip = 0;
  async function confirmNet() {
    if (confirming || !netCheck) return;
    confirming = true;
    try {
      const r = await indepCheck(bnet.via === 'relay' ? 'relay' : 'direct');
      if (r && gatewayUp(r.status) && brk.kind === 'net' && Date.now() < brk.until) {
        const local = frozeRecently();   // 10/12 : sans gel du fil du relevé, les délais viennent de Blizzard, pas de chez nous
        if (local) localFails.confirmed++;
        brk.until = Math.min(brk.until, Date.now() + 30e3);
        decide(local ? 'échec local' : 'Blizzard lent', local ? `passerelle joignable hors du fil (${r.status} en ${r.ms} ms) et fil du relevé figé : nos appels ont expiré chez nous, nouvel essai dans 30 s` : `passerelle joignable hors du fil (${r.status} en ${r.ms} ms), fil du relevé non figé : Blizzard n'a pas répondu à temps, nouvel essai dans 30 s`, { next: brk.until, alert: true });
      }
    } finally { confirming = false; }
  }
  // 02/12 (soir) : ce qui arrête le relevé, en clair pour l'alerte admin
  function blockInfo(now = Date.now()) {
    const iso = t => new Date(t).toISOString();
    if (brk.kind === 'refus' && (now < brk.until || brk.fails >= 3)) return { what: 'relevé', why: brk.blocked ? 'Blizzard refuse (403) : adresse bloquée' : 'Blizzard refuse (403 / 429)', until: brk.until > now ? iso(brk.until) : null, local: false, retry: false };
    if (brk.kind === 'net' && (now < brk.until || brk.fails >= 3)) return { what: 'relevé', why: localFails.confirmed && lastCheck && gatewayUp(lastCheck.status) ? 'appels expirés chez nous (passerelle joignable)' : 'panne réseau ou relais injoignable', until: brk.until > now ? iso(brk.until) : null, local: true, retry: true };
    if (tokWait > now) return { what: 'jeton', why: tokLocal ? 'demande du jeton expirée chez nous' : 'jeton refusé par Blizzard', until: iso(tokWait), local: tokLocal, retry: tokLocal };
    return null;
  }
  // bouton « réessayer maintenant » de l'admin : lève les attentes nées d'échecs locaux (jeton, sonde, disjoncteur réseau) ;
  // jamais celles d'un refus explicite de Blizzard (403 / 429 / Retry-After), qui sont gardées
  function retryNow(who = 'admin') {
    const now = Date.now();
    if (brk.kind === 'refus' && (now < brk.until || brk.fails >= 3)) return { ok: false, error: 'refus de Blizzard : attente gardée', until: brk.state(now).until };
    if (tokWait > now && !tokLocal) return { ok: false, error: 'jeton refusé par Blizzard : attente gardée', until: new Date(tokWait).toISOString() };
    if (isRefusal(probeB.lastStatus) && probeB.until > now) return { ok: false, error: 'sonde refusée par Blizzard : attente gardée', until: new Date(probeB.until).toISOString() };
    const was = { breaker: brk.kind, token: tokWait > now, probe: probeB.fails };
    if (tokLocal) { tokWait = 0; tokFails = 0; tokLocal = false; }
    probeB.ok();
    if (brk.kind === 'net') { brk.ok(); onBreakerClosed(); }
    scheduleProbe(0);
    decide('réessai', `demandé par ${who === 'admin' ? "l'admin" : who}${was.breaker ? ' (pause réseau levée)' : ''}${was.token ? ' (jeton redemandé)' : ''}`, { alert: true });
    return { ok: true, was };
  }
  // une sonde légère (token/index, sans jeton) par le relais ou en direct : { status, refused } ; comptée comme une sonde
  async function probeVia(via) {
    if (budgetAllows({ hour: callsLastHour(), day: daily.calls }, 1, true)) return null;
    tally('probes'); count(1, true); calls24.add('probe');
    try {
      const { url, headers } = bnet.probeReq('eu', '/data/wow/token/index', via);
      const r = await fetch(url, { headers: { ...headers, 'User-Agent': UA }, signal: AbortSignal.timeout(15e3) });
      return { status: r.status, refused: via === 'relay' && r.headers.get('x-relay') === '1' };
    } catch { return { status: 'réseau', refused: false }; }
  }
  function endFallback(why, off24 = false) {
    if (!fallback.active) return;
    fallback.active = false; fallback.since = null;
    if (off24) { fallback.offUntil = Date.now() + FALLBACK.OFF_MS; saveFallback(); }
    bnet.setOn(relayWanted);
    decide('retour au relais', why, { alert: true });
    if (bnet.via === 'relay') checkEgress().catch(() => {});
  }
  // chaque minute (30/11) : paliers ; après une panne réseau, reprise dès que le relais répond ; secours direct si le relais est injoignable
  let pilotBusy = false;
  async function pilotTick() {
    if (pilotBusy || stopped) return;
    pilotBusy = true;
    try {
      const now = Date.now();
      const t = tierTick(tier, { now, last429 });
      if (t.level !== tier.level || t.at !== tier.at) { tier = { level: t.level, at: t.at }; saveTier(); }
      if (t.changed === 'up') decide('palier', tier.level + ' / s : 24 h sans 429', { next: tierNextAt(tier), alert: true });
      if (t.changed === 'down') decide('palier', '429 : retour à ' + tier.level + ' / s', { next: tierNextAt(tier), alert: true });
      if (!relayWanted || !bnet.configured) {
        // 02/12 (soir) : en sortie directe, rien ne vérifiait la panne réseau (attente jusqu'au bout) : contrôle hors du fil, reprise si la passerelle répond
        const o = now < brk.until || brk.fails >= 3;
        if (!o || brk.kind !== 'net') return;
        const r = await indepCheck('direct');
        if (r && gatewayUp(r.status) && brk.kind === 'net') {
          localFails.confirmed++; apWasOpen = true; brk.ok(); onBreakerClosed();
          decide('reprise rapide', `passerelle joignable en direct hors du fil (${r.status} en ${r.ms} ms) : reprise douce sans attendre la fin de la pause`, { alert: true });
        }
        return;
      }
      const open = now < brk.until || brk.fails >= 3;
      if (!fallback.active && !(open && brk.kind === 'net')) return;
      const h = await bnet.health();
      const d0 = h && !h.error ? egressDecision({ seen: h.egress ?? null, expected: egressExpected() }) : 'unknown';
      const healthOk = d0 === 'ok' || d0 === 'learn';
      const rp = healthOk ? await probeVia('relay') : null;
      fallback.last = { at: new Date(now).toISOString(), relayHealth: healthOk, relayProbe: rp?.status ?? null };
      if (fallback.active) {
        if (fallbackDecision({ enabled: fallbackEnabled, relayWanted, active: true, relayHealthOk: healthOk, relayProbe: rp?.refused ? 'relais' : rp?.status }) === 'back')
          endFallback(fallbackEnabled ? 'le relais répond de nouveau' : "secours coupé par l'admin");
        return;
      }
      if (netRecoverDecision({ open, kind: brk.kind, healthOk, probeStatus: rp?.status, relayRefused: rp?.refused }) === 'resume') {
        egress.ok = true; apWasOpen = true; brk.ok(); onBreakerClosed();
        decide('reprise rapide', 'le relais et la passerelle répondent : reprise douce sans attendre la fin de la pause', { alert: true });
        return;
      }
      const dp = !healthOk && fallbackEnabled && now >= fallback.offUntil ? await probeVia('direct') : null;
      if (dp) fallback.last.directProbe = dp.status;
      if (fallbackDecision({ enabled: fallbackEnabled, relayWanted, active: false, offUntil: fallback.offUntil, now, kind: brk.kind, open, relayHealthOk: healthOk, directProbe: dp?.status }) === 'switch') {
        fallback.active = true; fallback.since = new Date(now).toISOString();
        bnet.setOn(false); apWasOpen = true; brk.ok(); onBreakerClosed();
        decide('sortie directe (secours)', 'relais injoignable, passerelle joignable en direct (' + dp.status + ') : ' + FALLBACK.RATE + " / s au plus, retour au relais dès qu'il répond", { alert: true });
      }
    } catch (err) { log.warn('pilote (minute) :', err.message); } finally { pilotBusy = false; }
  }
  // disjoncteur refermé après un essai réussi : reprise douce, 50 % (25 % si ça se répète)
  function onBreakerClosed() {
    if (!apWasOpen) return;
    apWasOpen = false;
    // 10/12 (audit, CHEF) : reprise douce seulement si Blizzard a répondu par un refus ou une erreur (403 / 429 / 5xx) ; après des
    // délais dépassés seuls (rien reçu de Blizzard), reprise directe au plein rythme : il n'y a eu aucun refus à ménager
    if (!brk.blizz) { recovery = null; decide('reprise', 'essai réussi après des délais dépassés (aucun refus de Blizzard) : plein rythme, sans reprise douce'); return; }
    recovery = recoveryStart(brk.tripsLastHour(), Date.now());
    decide('reprise', `essai réussi après la pause ; reprise douce à ${Math.round(recovery.factor * 100)} %`, { next: recovery.nextStepAt, alert: true });
  }
  const apMode = () => {
    if (bnet.via === 'relay' && egress.stopped) return 'stopped-egress';
    if (Date.now() < brk.until || brk.fails >= 3) return brk.kind === 'refus' ? 'paused' : 'waiting-net';
    if (rate <= 0 || !openRegions().length) return 'paused';
    if (apCap) return 'cap';
    return recovery ? 'recovering' : 'running';
  };
  // frein : réévalué chaque minute
  function brakeTick() {
    const n = nominalRates(), was = brake;
    brake = brakeStep(brake, { manualHour: manualLastHour(), manual15: manualLast15(), total: callsLastHour(), nominal: n.main + n.disc });
    if (brake.hard !== was.hard) { log.warn(brake.hard ? `frein : ${brake.reason} ; relevé à 0, manuel en attente` : `frein : garde dure levée (${callsLastHour()} / h), reprise progressive`); note({ type: 'brake', hard: brake.hard, level: brake.level }); }
    else if (Math.floor(brake.level / 25) !== Math.floor(was.level / 25)) { log.warn(`frein : ${brake.level} %${brake.reason ? ` (${brake.reason})` : ''}`); note({ type: 'brake', hard: false, level: brake.level }); }
  }
  async function gate(fn) {
    while (running >= GUARD.INFLIGHT) await new Promise(r => gateQ.push(r));
    running++;
    try { return await fn(); } finally { running--; gateQ.shift()?.(); }
  }
  // jeton refusé (Blizzard bloque, panne…) : pause qui double à chaque refus (30 s → 30 min), sans redemander entre-temps ;
  // les ouvriers attendent la fin de la pause au lieu de frapper à la porte en boucle
  let tokFails = 0, tokWait = 0;
  let light = 0;   // relectures légères (profil seul) depuis le démarrage
  let lastReadAt = null;   // dernière fiche lue (santé du relevé)
  const tokenPause = msg => Object.assign(new Error(msg), { tokenPause: true });
  // disjoncteur des appels Blizzard (crawl-lib.makeBreaker) et sonde de déblocage (toutes les 15 min)
  const brk = makeBreaker();
  // 02/12 (soir) : échecs locaux (délai dépassé, réseau, 5xx) comptés à part des refus de Blizzard ; tokLocal : l'attente du jeton
  // vient d'un échec local (le bouton « réessayer » de l'admin peut la lever ; jamais celle d'un refus)
  const localFails = { token: 0, calls: 0, confirmed: 0 }; let tokLocal = false;
  // contrôle indépendant (fil principal, voir crawl-worker) : { status, ms } ou null ; dernier résultat gardé pour le statut
  let lastCheck = null, last5xx = null, brkLogUntil = 0;   // brkLogUntil (10/12, CHEF) : une alerte par épisode de pause Blizzard (avant : une par échec, 5 à 7 en 2 min)
    // last5xx (10/12) : personnage du dernier 5xx compté
  async function indepCheck(via) {
    if (!netCheck) return null;
    const r = await netCheck(via).catch(() => null);
    lastCheck = r ? { ...r, at: new Date().toISOString() } : { status: null, at: new Date().toISOString(), via };
    return r;
  }
  // début du blocage gardé d'un redémarrage à l'autre (bandeau « relevé en pause » du site, alerte admin)
  const BLOCK_FILE = join(stateDir, 'blizzard.json');
  try { const b = JSON.parse(readFileSync(BLOCK_FILE, 'utf8')); if (b?.since) { brk.blocked = true; brk.blockedSince = b.since; } } catch { /* pas de blocage noté */ }
  const saveBlock = () => { try { if (brk.blocked && brk.blockedSince) writeFileSync(BLOCK_FILE, JSON.stringify({ since: brk.blockedSince })); else rmSync(BLOCK_FILE, { force: true }); } catch { /* disque */ } };
  const probe = { at: null, status: null, unblockedAt: null, regions: {} };
  const probeB = makeBackoff();   // sonde : 5 min, 10, 20… jusqu'à 6 h tant que Blizzard refuse ; 15 min quand tout va bien
  // pause décidée dans l'admin (crawlRate = 0) : tout est arrêté sauf une sonde 6 h après, puis toutes les 12 h.
  // Si elle passe : « accès rouvert » ; avec la reprise automatique (settings.autoResume, active sauf 0), le relevé repart
  // à 25 % du rythme d'avant (settings.resumeRate, sinon le dernier rythme non nul), +25 % par heure sans refus ;
  // au premier refus, retour en pause. États purs dans crawl-lib (pauseStart…), un par région (eu, us) : la sonde teste
  // les deux régions l'une après l'autre et seule une région rouverte repart. Gardés d'un redémarrage à l'autre.
  const REGIONS = ['eu', 'us'];
  const PAUSE_FILE = join(stateDir, 'pause.json');
  let pause = null;   // { eu: état, us: état }
  try {
    const p = JSON.parse(readFileSync(PAUSE_FILE, 'utf8'));
    if (Number.isFinite(p?.since)) pause = Object.fromEntries(REGIONS.map(r => [r, { phase: 'paused', ...p }]));   // ancien format (une seule pause)
    else if (p && REGIONS.every(r => Number.isFinite(p[r]?.since))) pause = p;
  } catch { /* pas de pause notée */ }
  const savePause = () => { try { if (pause) writeFileSync(PAUSE_FILE, JSON.stringify(pause)); else rmSync(PAUSE_FILE, { force: true }); } catch { /* disque */ } };
  let adminRate = CRAWL.RATE, lastAdminRate = null, autoResume = true, resumeRate = null;
  const fullRate = () => Math.min(GUARD.PER_SEC, resumeRate || pause?.eu?.full || lastAdminRate || CRAWL.RATE);
  const regionOpen = r => REGIONS.includes(r) && (!pause || pause[r]?.phase !== 'paused');
  const openRegions = () => REGIONS.filter(regionOpen);
  // refus de Blizzard pendant la reprise automatique : retour immédiat en pause de la région (toutes pour le jeton), sonde 6 h plus tard
  function refusal(region, status) {
    if (!pause) return;
    const hit = (region === 'all' ? REGIONS : [region]).filter(r => pause[r] && pause[r].phase !== 'paused');
    if (!hit.length) return;
    const now = Date.now();
    for (const r of hit) pause[r] = pauseRefused(pause[r], { now, status });
    savePause(); applyTarget();
    log.warn(`Blizzard refuse (${status}) pendant la reprise automatique : relevé ${hit.join(' et ')} remis en pause, sonde le ${new Date(now + PAUSE_PROBE.FIRST).toISOString()}`);
    note({ type: 'blizzard', state: 'repaused', status, regions: hit });
    scheduleProbe(nextPausedProbe() - now);
  }
  // compteurs du jour (UTC) : appels, refus 429, échecs (403, 5xx, réseau, jeton), sondes — pour voir l'effet de l'attente
  // gardés sur disque : un redémarrage ne remet pas le budget du jour à zéro
  const DAILY_FILE = join(stateDir, 'daily.json');
  const daily = { day: dayOf(), calls: 0, refused: 0, fails: 0, probes: 0, tokens: 0 };
  try { const d = JSON.parse(readFileSync(DAILY_FILE, 'utf8')); if (d?.day === daily.day) for (const k of ['calls', 'refused', 'fails', 'probes', 'tokens']) daily[k] = Number(d[k]) || 0; } catch { /* premier jour */ }
  let dailyDirty = false;
  // compteurs sur 24 h (30/11) : appels par type (profil, métiers, équipement, statistiques, hauts faits, image, liste de guilde,
  // jeton, sonde, visiteur) et lectures par raison (reg, hot, prio, fresh, due, visiteur) et par sorte (légère, complète, découverte, introuvable)
  const calls24 = makeCounter24(), reads24 = makeCounter24();
  const callsR24 = makeCounter24(), readsR24 = makeCounter24();   // 30/11 (nuit) : les mêmes, par région (eu, us)
  const tally = (k, n = 1) => { const d = dayOf(); if (d !== daily.day) Object.assign(daily, { day: d, calls: 0, refused: 0, fails: 0, probes: 0, tokens: 0, relayBusy: 0 }); daily[k] = (daily[k] ?? 0) + n; dailyDirty = true; };
  const saveDaily = () => { if (!dailyDirty) return; dailyDirty = false; try { writeFileSync(DAILY_FILE, JSON.stringify(daily)); } catch { /* disque */ } };
  const pauseUntil = () => Math.max(tokWait, brk.until);
  const UA = 'Dropamine/1.0 (+https://dropamine.app)';   // le relevé se nomme auprès de Blizzard
  // jeton du relevé : une seule adresse (oauth.battle.net, plus d'essai sur d'autres adresses après un refus), une seule demande
  // à la fois, au plus une par heure (GUARD.TOKEN_GAP) ; le jeton (24 h) est gardé sur disque et resservi après un redémarrage.
  // 28/11 : sans jeton gardé ni demande partagée, chaque appel en redemandait un → ~10 000 demandes refusées en une heure.
  const TOKEN_FILE = join(stateDir, 'token.json');
  let tokReq = null, tokLastReq = null, tokRenew = false, tokExtraAt = null, tokBad = new Set(), tok401 = 0, tok401Log = 0, tokDead = null;   // 14/12 : voir tokenDecision (crawl-lib)
  try { const t = JSON.parse(readFileSync(TOKEN_FILE, 'utf8')); if (t?.tok && t.exp > Date.now()) { tok = t.tok; tokExp = t.exp; } if (Number.isFinite(t?.lastReq)) tokLastReq = t.lastReq; tokRenew = t?.renew === true; if (Number.isFinite(t?.extraAt)) tokExtraAt = t.extraAt; } catch { /* pas de jeton gardé */ }
  const saveToken = () => { try { writeFileSync(TOKEN_FILE, JSON.stringify({ tok, exp: tokExp, lastReq: tokLastReq, renew: tokRenew, extraAt: tokExtraAt }), { mode: 0o600 }); } catch { /* disque */ } };
  async function tokenFetch() {
    tokLastReq = Date.now(); saveToken(); tally('tokens'); count(1, true); calls24.add('token');
    try { const { res, verdict } = await relayRetry(() => fetch(bnet.url('oauth', '/token'), { method: 'POST', signal: AbortSignal.timeout(20e3), headers: bnet.headers({ 'User-Agent': UA, Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64') }),
      body: new URLSearchParams({ grant_type: 'client_credentials' }) }), bnet, { onBusy: () => tally('relayBusy') }); res.relayVerdict = verdict; return res; }
    catch { return { ok: false, status: 0 }; }
  }
  // 401 sur un appel (14/12). Avant : un seul 401 effaçait un jeton valable 24 h et arrêtait tout jusqu'à une heure. Le jeton est gardé ;
  // TOKEN_BAD personnages différents en 401 sans aucune réponse acceptée entre eux : il est mort. Une réponse tardive à un ancien jeton ne compte pas.
  function onUnauthorized(used, where, manual) {
    tok401++;
    if (tok && used === tok && tokBad.add(where.split('?')[0].split('/').slice(0, 6).join('/')).size >= TOKEN_BAD) { tokDead = { tok, exp: tokExp, at: Date.now() + 120e3 }; tok = null; tokBad.clear(); tokRenew = true; saveToken(); log.warn(`jeton Blizzard : 401 sur ${TOKEN_BAD} personnages de suite, jeton abandonné`); return tokenPause(`${where} → 401 (jeton refusé)`); }
    if (Date.now() - tok401Log > 60e3) { tok401Log = Date.now(); log.warn(`Blizzard : 401 sur ${where}, jeton gardé`); }
    return manual || !tok ? tokenPause(`${where} → 401`) : Object.assign(new Error(`${where} → 401`), { transient: true, unauthorized: true });   // fond : fiche remise à demain, sans échec compté
  }
  async function token() {
    const d = tokenDecision({ tok, exp: tokExp, lastReq: tokLastReq, renew: tokRenew, extraAt: tokExtraAt });
    if (d === 'reuse') return tok;
    if (tokReq) return tokReq;   // une seule demande à la fois, partagée par tous les appels
    if (Date.now() < tokWait) throw tokenPause(`jeton Blizzard : nouvel essai à ${new Date(tokWait).toISOString()}`);
    // en attendant l'heure : l'ancien jeton est réessayé, un appel toutes les 2 min (401 passagers chez Blizzard) ; accepté, il est repris
    if (d === 'wait' && tokDead && Date.now() < tokDead.exp && Date.now() >= tokDead.at) { tokDead.at = Date.now() + 120e3; return tokDead.tok; }
    if (d === 'wait') throw tokenPause('jeton Blizzard : une demande par heure au plus');
    if (bnet.via === 'relay' && !egress.ok) throw tokenPause('sortie du relais non vérifiée');
    tokReq = (async () => {
      const prevReq = tokLastReq, prevRenew = tokRenew, prevExtra = tokExtraAt; if (d === 'extra') { tokExtraAt = Date.now(); log.warn('jeton Blizzard : mort avant l’heure, une demande de plus (une seule par heure)'); } tokRenew = false;
      const res = await tokenFetch();
      if (res.relayVerdict?.kind === 'busy') { tokLastReq = prevReq; tokRenew = prevRenew; tokExtraAt = prevExtra; saveToken(); tokWait = Date.now() + 30e3; throw tokenPause('jeton Blizzard : relais plein, nouvel essai dans 30 s'); }   // pas parti chez Blizzard : ne compte pas comme la demande de l'heure
      if (!res.ok && !isRefusal(res.status) && !res.relayVerdict) {
        // 02/12 (soir) : délai dépassé ou réseau (statut 0, 5xx) : pas un refus de Blizzard, la demande de l'heure n'est pas consommée ;
        // nouvel essai dans 30 s, 1 min, 2 min, puis 5 min au plus (avant : 1 h au moins après un seul échec)
        tokFails++; tally('fails'); tokLastReq = prevReq; tokRenew = prevRenew; tokExtraAt = prevExtra; saveToken(); localFails.token++; tokLocal = true;
        tokWait = Date.now() + localRetryDelay(tokFails); brk.fail(0);
        log.warn(`jeton Blizzard : échec local (${res.status || 'délai dépassé'}), nouvel essai à ${new Date(tokWait).toISOString()}`);
        throw tokenPause(`jeton Blizzard : échec local (${res.status || 'délai dépassé'})`);
      }
      if (!res.ok) {
        tokFails++; tally('fails'); tok = null; saveToken(); tokLocal = false;
        const ra = retryAfterMs(res.headers?.get?.('retry-after'));
        tokWait = Date.now() + Math.max(GUARD.TOKEN_GAP, backoffDelay(tokFails), ra);
        const rv = res.relayVerdict, rr = rv ? rv.why || `réponse du relais (${res.status})` : null, net = bnet.relayNetError(res); brk.fail(rr ? 429 : res.status, Date.now(), Math.max(ra || 0, rv?.kind === 'pause' ? rv.until - Date.now() : 0, res.status === 429 ? pauseAfter429(bnet.via) : 0)); if (!net) refusal('all', `jeton ${res.status}${rr ? ` (relais : ${rr})` : ''}`);
        log.warn(`jeton Blizzard refusé (${res.status}), pas de nouvelle demande avant ${new Date(tokWait).toISOString()}`);
        throw tokenPause(`jeton Blizzard refusé (${res.status})`);
      }
      tokFails = 0;
      const j = await res.json(); tok = j.access_token; tokExp = Date.now() + tokenLife(j.expires_in); tokBad.clear(); tokDead = null; tokRenew = tokExp - Date.now() < GUARD.TOKEN_GAP; saveToken();   // presque fini : une demande permise à sa vraie fin
      return tok;
    })();
    try { return await tokReq; } finally { tokReq = null; }
  }
  // un appel Blizzard : jamais de réessai. Arrêt net de tout le relevé au premier 403 ou 429 (disjoncteur ouvert, et retour
  // en pause si la reprise automatique était en cours) ; 401 : jeton oublié, le prochain appel en redemande un (une fois par heure au plus).
  // 02/12 : opts.since → If-Modified-Since (sortie directe seulement : le relais n'est pas vérifié pour les 304) ; 304 → NOT_MODIFIED ;
  // opts.lastModified ← Last-Modified de la réponse. Un 304 reste compté comme un appel (plafonds inchangés)
  async function get(region, path, manual = false, lane = 'main', opts = null) {
    if (bnet.via === 'relay' && !egress.ok) throw tokenPause('sortie du relais non vérifiée ou inattendue');
    if (!brk.allow()) throw tokenPause('Blizzard en pause (disjoncteur)');
    // essai après une panne réseau, par le relais : son /health d'abord (aucun appel Blizzard) ; muet ou sortie inattendue → on rattend
    if (brk.fails >= 3 && brk.kind === 'net' && bnet.via === 'relay' && !(await checkEgress().catch(() => false))) { brk.fail(0); throw tokenPause('relais toujours injoignable'); }
    if (!regionOpen(region)) throw tokenPause(`relevé ${region} en pause`);
    await take(1, manual, lane);
    calls24.add(manual ? 'visitor' : callKind(path)); callsR24.add(region);
    const sep = path.includes('?') ? '&' : '?';
    const rpath = `${path}${sep}namespace=profile-forever-${region}&locale=${LOCALE[region] || 'en_US'}`;
    return gate(async () => {
      if (Date.now() < brk.until || !regionOpen(region)) throw tokenPause("Blizzard en pause (refus arrivé pendant l’attente)");   // refus arrivé entre-temps : rien n’est envoyé
      let res, verdict, used = null;
      // relais plein (503 « plafond du relais ») : rien n'est parti chez Blizzard, nouvel essai après 1 à 3 s (2 fois au plus), sans disjoncteur
      const cond = opts?.since && bnet.via === 'direct' ? { 'If-Modified-Since': opts.since } : {};
      try { const url = bnet.url(region, rpath); ({ res, verdict } = await relayRetry(async () => fetch(url, { headers: bnet.headers({ Authorization: `Bearer ${used = await token()}`, 'User-Agent': UA, ...cond }), signal: AbortSignal.timeout(20e3) }), bnet, { onBusy: () => tally('relayBusy') })); }
      catch (err) { if (!err.tokenPause) { brk.fail(err.relayMissing ? 429 : 0); tally('fails'); if (bnet.via === 'direct' || err.relayMissing) refusal(region, err.relayMissing ? 'relais absent' : 'réseau'); } throw err; }   // réseau : attente progressive ; relais absent : arrêt net, sans repli
      if (verdict?.kind === 'busy') { tally('relayBusy'); log.warn(`relais plein sur ${region}${path} après 3 essais : appel remis à plus tard, relevé non arrêté`); throw tokenPause(`relais plein (${region}${path})`); }
      const rr = verdict ? verdict.why || `réponse du relais (${res.status})` : null, net = bnet.relayNetError(res);   // refus du relais : arrêt net (pause après 429 : jusqu'à until) ; 502 / 504 du relais : panne réseau
      if (!rr && (res.ok || res.status === 404 || res.status === 304)) {   // jeton accepté
        if (used === tok) tokBad.clear();
        else if (!tok && used && used === tokDead?.tok) { tok = tokDead.tok; tokExp = tokDead.exp; tokDead = null; tokBad.clear(); saveToken(); log.warn('jeton Blizzard : accepté de nouveau, relevé reparti'); }
      }
      if (res.status === 404 && !rr) { brk.ok(); onBreakerClosed(); return null; }
      if (res.status === 304 && cond['If-Modified-Since']) { brk.ok(); onBreakerClosed(); calls24.add('notModified'); if (opts) opts.lastModified = res.headers.get('last-modified') || opts.since; return NOT_MODIFIED; }
      if (res.status === 401) throw onUnauthorized(used, `${region}${path}`, manual);
      if (res.status === 403 || res.status === 429 || rr) {   // relais : son plafond, sa pause, clé refusée ou Blizzard injoignable → arrêt net aussi
        if (res.status === 429) { refused++; tally('refused'); last429 = Date.now(); rate = slowDown(rate); }
        if (res.status === 403 && fallback.active) endFallback('403 en sortie directe : secours coupé 24 h', true);
        tally('fails');
        const ra = Math.max(retryAfterMs(res.headers.get('retry-after')) || 0, verdict?.kind === 'pause' ? verdict.until - Date.now() : 0,
          res.status === 429 ? pauseAfter429(bnet.via) : 0);   // 429 relayé : pause alignée sur celle du relais (15 min)
        brk.fail(rr ? 429 : res.status, Date.now(), ra); refusal(region, res.status);
        log.warn(`Blizzard : ${res.status}${rr ? ` (relais : ${rr})` : ''} sur ${region}${path}, arrêt net du relevé jusqu'à ${new Date(brk.until).toISOString()}${ra ? ` (Retry-After ${Math.round(ra / 1000)} s)` : ''}`);
        note({ type: 'blizzard', state: 'pause', status: res.status });
        throw tokenPause(`${region}${path} → ${res.status}`);
      }
      if (res.status >= 500) {
        tally('fails');
        // 10/12 (audit, CHEF) : un 5xx sur le même personnage que le précédent 5xx de la série ne compte pas pour le disjoncteur (Blizzard
        // renvoie des 500 durables sur quelques fiches) : seuls des personnages différents en échec arrêtent le relevé. La fiche est remise à plus tard.
        const who = `${region}${path.split('?')[0].split('/').slice(0, 6).join('/')}`;
        if (!net && brk.fails > 0 && who === last5xx) { log.warn(`Blizzard : ${res.status} encore sur ${region}${path} (même personnage), disjoncteur non compté`); throw tokenPause(`${region}${path} → ${res.status}`); }
        last5xx = who; if (!net) refusal(region, res.status);
        if (brk.fail(res.status, Date.now(), retryAfterMs(res.headers.get('retry-after')))) { const first = Date.now() > brkLogUntil; brkLogUntil = brk.until + 60e3; (first ? log.warn : log.info ?? log.warn)(`Blizzard : ${brk.fails} échecs d'affilée (${res.status}), pause jusqu'à ${new Date(brk.until).toISOString()}`); note({ type: 'blizzard', state: 'pause', status: res.status }); }
        throw tokenPause(`${region}${path} → ${res.status}`);
      }
      if (!res.ok) throw new Error(`${region}${path} → ${res.status}`);
      brk.ok(); onBreakerClosed();
      if (opts) opts.lastModified = res.headers.get('last-modified') || null;
      mark('réponse : ' + String(path).split('/').slice(1, 4).join('/'));   // 16/12 (DEV PERF) : reprise d'un await réseau (lecture du corps, JSON.parse)
      return res.json();
    });
  }
  async function readChar(w, manual = false, lane = 'main') {
    mark('lecture : début');   // 16/12 (CHEF, gels)
    const base = `/profile/wow/character/${encodeURIComponent(w.slug)}`;
    // 02/12 : relecture d'un personnage déjà lu → If-Modified-Since (dernier Last-Modified du profil) ; un visiteur a toujours la réponse entière
    const known = manual ? null : db.prepare('SELECT data, plm FROM chars WHERE key = ? AND data IS NOT NULL').get(w.key);
    const opts = { since: known?.plm ?? null };
    const profile = await get(w.region, base, manual, lane, opts);
    if (profile === NOT_MODIFIED) {   // 304 : profil inchangé (pas connecté, même niveau) : la fiche gardée, recopiée (r = 0), 1 appel
      const same = parseData(known.data);
      reads24.add('notModified'); readsR24.add(`${w.region}/notModified`);
      sync('saveChar', () => saveChar(db, same, dayOf(), Date.now(), { full: false })); light++; lastReadAt = new Date().toISOString(); count(0, false, lane, 1);
      if (opts.lastModified && opts.lastModified !== known.plm) db.prepare('UPDATE chars SET plm = ? WHERE key = ?').run(opts.lastModified, w.key);
      note({ type: 'char', key: same.key, name: same.name, surname: same.surname, cls: same.classId, level: same.level, total: same.total,
        guild: same.guild?.name ?? null, faction: same.faction ?? null, rs: same.rulesetId ?? null, active: false, manual, first: false, light: true });
      return;
    }
    if (profile && opts.lastModified) db.prepare('UPDATE chars SET plm = ? WHERE key = ?').run(opts.lastModified, w.key);
    reads24.add(manual ? 'visitor' : (w.why ?? (lane === 'disc' ? 'fresh' : 'due'))); readsR24.add(`${w.region}/${manual ? 'visitor' : (w.why ?? (lane === 'disc' ? 'fresh' : 'due'))}`);
    if (!profile) { reads24.add('gone'); sync('goneChar', () => goneChar(db, w.key)); note({ type: 'gone', key: w.key, manual }); return; }
    for (const a of hcWatch.observe(profileSignals(profile), RULESETS, w.key)) { log.warn(`Hardcore (veille) : ${a.kind === 'ruleset' ? `style de jeu inconnu ${a.id} (${a.name ?? '?'})` : `nouveau champ du profil « ${a.field} »`} sur ${a.key}`); note({ type: 'hc-watch', ...a }); }
    const old = db.prepare('SELECT data FROM chars WHERE key = ? AND data IS NOT NULL').get(w.key);
    const prev = old ? parseData(old.data) : null;
    if (!manual && unchangedSince(prev, profile)) {   // pas connecté depuis : 1 appel au lieu de 5
      const same = refreshFromProfile(prev, profile);
      sync('saveChar', () => saveChar(db, same, dayOf(), Date.now(), { full: false })); light++;   // point recopié : r = 0 reads24.add('light'); lastReadAt = new Date().toISOString(); if (!manual) count(0, false, lane, 1);
      note({ type: 'char', key: same.key, name: same.name, surname: same.surname, cls: same.classId, level: same.level, total: same.total,
        guild: same.guild?.name ?? null, faction: same.faction ?? null, rs: same.rulesetId ?? null, active: false, manual, first: false, light: true });
      return;
    }
    // découverte (30/11) : 4 appels, sans /statistics (Défense estimée) ; lu à la première relecture complète ou à la demande d'un visiteur
    const estDef = !prev && !manual;
    reads24.add(prev ? 'full' : 'discovery');
    const [professions, equipment, statistics, achStats] = await Promise.all([
      get(w.region, `${base}/professions`, manual, lane), get(w.region, `${base}/equipment`, manual, lane), estDef ? null : get(w.region, `${base}/statistics`, manual, lane), get(w.region, `${base}/achievements/statistics`, manual, lane)]);
    const player = crawlPlayer(w.region, w.slug, { profile, professions, equipment, statistics, achStats, prev });
    if (achStats) sync('boss (historique)', () => saveBossLog(db, w.key, bossStats(achStats)));   // 02/12 : raids, horodatages de boss historisés
    if (prev?.mediaAt) Object.assign(player, { avatar: prev.avatar, inset: prev.inset, render: prev.render, mediaAt: prev.mediaAt });
    const { active } = sync('saveChar', () => saveChar(db, player)); lastReadAt = new Date().toISOString(); if (!manual) count(0, false, lane, 1);
    note({ type: 'char', key: player.key, name: player.name, surname: player.surname, cls: player.classId, level: player.level, total: player.total,
      guild: player.guild?.name ?? null, faction: player.faction ?? null, rs: player.rulesetId ?? null, active, manual, first: !prev });
    // images (30/11, validé par le user) : plus jamais en relevé de fond ; à la demande d'un visiteur ou quand la fiche est ouverte (seenMedia)
    if (manual && needsMedia(player)) setMedia(db, w.key, await get(w.region, `${base}/character-media`, true).catch(() => null));
  }
  async function readGuild(g) {
    mark('lecture : début');   // 16/12 (CHEF, gels)
    const opts = { since: g.rlm ?? null };
    const roster = await get(g.region, `/data/wow/guild/${encodeURIComponent(g.slug)}/roster`, false, 'main', opts);
    if (roster === NOT_MODIFIED) {   // 02/12 : 304 : mêmes membres, mêmes niveaux → seulement « vus aujourd'hui » (population du jour)
      const d = dayOf();
      sync('liste inchangée', () => { db.prepare('UPDATE chars SET seen_at = ? WHERE guild = ? AND gone = 0 AND (seen_at IS NULL OR seen_at < ?)').run(d, g.key, d); db.prepare('UPDATE guilds SET roster_at = ? WHERE key = ?').run(d, g.key); });
      reads24.add('rosterNotModified');
      return;
    }
    if (roster && opts.lastModified) db.prepare('UPDATE guilds SET rlm = ? WHERE key = ?').run(opts.lastModified, g.key);
    const members = rosterMembers(g.region, roster);
    // 30/11 : par lots de ROSTER_BATCH (une liste peut compter 1 000 membres : jusqu'à 2,3 s d'un bloc), le fil rend la main entre deux lots
    const all = members.map(m => ({ ...m, gkey: g.key })), src = g.src === 'follow' ? 'follow' : 'guild';
    // 09/12 : lots bornés en pages écrites et en temps (addCharsTimed) : une guilde lue pour la première fois (≈ 20 pages par nouveau
    // membre) ne fige plus le fil ; la main est rendue entre deux lots
    for (let i = 0; i < all.length;) { i += sync('addChars(guilde)', () => addCharsTimed(db, all.slice(i, i + ROSTER_BATCH), src)).used; if (i < all.length) await new Promise(r => setImmediate(r)); }
    // n60 (01/12) : niveaux 60 de la liste (Codex, grosses guildes)
    db.prepare('UPDATE guilds SET roster_at = ?, members = ?, n60 = ? WHERE key = ?').run(dayOf(), roster ? (roster.members ?? []).length : 0, members.filter(m => m.level >= 60).length, g.key);
    note({ type: 'guild', key: g.key, name: roster?.guild?.name ?? g.slug, faction: roster?.guild?.faction?.type ?? null, members: members.length });
  }
  // une tâche à la fois par « ouvrier » ; une liste de guilde toutes les 4 tâches, pour que la boule de neige grossisse
  let turn = 0;
  async function worker() {
    while (!stopped) {
      if (SCHED_ON) { await sleep(5e3); continue; }   // 02/12 : file unique active → les ouvriers de la file prennent le relais
      const open = openRegions();
      if (rate <= 0 || !open.length) { await sleep(10e3); continue; }
      try {
        const g = turn++ % 2 === 0 ? dueGuild(db, dayOf(), open) : null;
        if (g && !inflight.has(g.key)) { inflight.add(g.key); busy++; try { await readGuild(g); } finally { inflight.delete(g.key); busy--; } continue; }
        const [w] = sync('pickWork', () => pickWork(db, 1, inflight, dayOf(), open));
        if (!w) { const g2 = dueGuild(db, dayOf(), open); if (g2 && !inflight.has(g2.key)) { inflight.add(g2.key); busy++; try { await readGuild(g2); } finally { inflight.delete(g2.key); busy--; } } else await sleep(30e3); continue; }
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
  // voie découverte : seulement les inconnus ; s'il n'y en a pas, elle attend (elle ne prend pas de relectures)
  // 30/11 (nuit) : découverte répartie par région (prorata des non-lus, plancher 25 %) et sonde de guilde par région
  const regionPick = makeRegionPicker(), probes = Object.fromEntries(REGIONS.map(r => [r, makeGuildProbe(db, r)]));
  async function discWorker() {
    while (!stopped) {
      if (SCHED_ON) { await sleep(5e3); continue; }
      const open = openRegions();
      if (!(laneEff().disc > 0) || !open.length) { await sleep(10e3); continue; }
      let w = null;
      try { w = sync('pickFresh', () => { for (const r of regionPick.order(regionShares(countsNow().waitingBy), open)) { const x = pickFresh(db, inflight, [r], s => probes[r]?.next(s)); if (x) { regionPick.took(r); return x; } } return null; }); } catch (err) { errors++; lastErr = `${new Date().toISOString()} ${err.message}`; await sleep(5e3); continue; }
      discovering = !!w;
      if (!w) { await sleep(30e3); continue; }
      inflight.add(w.key); busy++;
      try { await readChar(w, false, 'disc'); }
      catch (err) {
        if (stopped) return;
        if (err.tokenPause) { await sleep(Math.max(5e3, Math.min(15 * 60e3, pauseUntil() - Date.now()))); continue; }
        errors++; lastErr = `${new Date().toISOString()} ${err.message}`; log.warn('relevé (découverte) : lecture en échec :', err.message);
        db.prepare('UPDATE chars SET fails = fails + 1, next_at = ? WHERE key = ?').run(dayOf() + 1, w.key);
      } finally { inflight.delete(w.key); busy--; }
    }
  }
  // ---------------------------------------------------------------- file unique (02/12, plan validé par le user)
  // Réglage scheduler (data/settings.json) : 0 = ancien chemin (deux voies), 1 = file unique (server/scheduler.mjs). Sans redémarrage.
  // p1 rafraîchissements manuels (tourniquet par adresse), p2 inscrits et keen, p3 fond (listes de guilde, relectures, découverte à
  // tour de rôle) ; p0 (joueur présent : connexions, visiteurs) reste servi avant tout au niveau des jetons (take, manualCall).
  const sched = makeScheduler();
  const SCHED_WORKERS = 6, doneTimes = [];
  const schedRate = () => { const now = Date.now(); while (doneTimes.length && now - doneTimes[0] > 300e3) doneTimes.shift(); return doneTimes.length / 300; };   // tâches / s (5 min)
  // fiches en 401 alors que le jeton marche : plus proposées à la file avant demain (les jamais lues ignorent next_at et reviendraient en boucle)
  const held = { day: 0, keys: new Set(), has(k) { if (this.day !== dayOf()) { this.day = dayOf(); this.keys.clear(); } return this.keys.has(k); }, add(k) { this.has(k); if (this.keys.size < 200) this.keys.add(k); } };
  const schedSkip = { has: k => inflight.has(k) || sched.has(k) || sched.running(k) || held.has(k), get size() { return Math.min(500, held.keys.size + inflight.size + sched.sizes().p2 + sched.sizes().p3); } };
  // 16/12 (E4, DEV PERF) : pendant la montée (WARM_MS après « relevé prêt »), budget du remplissage 20 ms au lieu de 60, veille des raids sautée
  let fillTurn = 0; const FILL_MS = 60, FILL_WARM_MS = 20;
  const warming = () => warmEnd > Date.now();
  let warmEnd = 0;
  const raidWatch = { day: 0, n: 0 }; let raidWatchDay = RAID_WATCH.DAY;   // 02/12 : raideurs relus par jour (réglage raidWatchDay)
  function schedFill() {
    const open = openRegions(); if (!open.length) return;
    const d = dayOf();
    // 09/12 (« file : remplissage », p95 3 s, max 17 s en prod) : 40 tours d'un bloc ; arrêt après FILL_MS (60 ms, DEV SERVEUR), la file
    // reprend au passage suivant d'un ouvrier (needsFill reste vrai), le fil rend la main entre deux
    const t0 = performance.now();
    // 16/12 (E2, DEV PERF) : le budget est vérifié avant CHAQUE requête (avant : entre deux tours seulement) ; temps écoulé → sortie, needsFill reste vrai
    const budget = warming() ? FILL_WARM_MS : FILL_MS, left = () => performance.now() - t0 < budget;
    for (let round = 0; round < 40 && (sched.needsFill('p3') || sched.needsFill('p2')) && left(); round++) {
      let added = 0;
      const src = fillTurn++ % 3;
      if (!left()) break;
      if (src === 0) {   // listes de guilde dues (une à la fois, la plus ancienne d'abord)
        for (const g of sync('dueGuilds', () => dueGuilds(db, d, open, 20)))
          if (!schedSkip.has('g:' + g.key)) { if (sched.add('g:' + g.key, 'p3', { kind: 'roster', data: g }).state === 'added') { added++; break; } }
      } else if (src === 1) {   // relectures (reg / hot → p2 ; le reste → p3)
        for (const w of sync('pickWork', () => pickWork(db, 5, schedSkip, d, open))) if (sched.add(w.key, w.why === 'reg' || w.why === 'hot' ? 'p2' : 'p3', { kind: 'char', data: w }).state === 'added') added++;
      } else {   // découverte : région la plus en retard sur sa part, sonde de guilde, 60 jamais lus
        const w = sync('pickFresh', () => { for (const r of regionPick.order(regionShares(countsNow().waitingBy), open)) { const x = pickFresh(db, schedSkip, [r], s => sync('sonde : lot', () => probes[r]?.next(s))); if (x) { regionPick.took(r); return x; } } return null; });
        discovering = !!w || discovering;
        if (w && sched.add(w.key, 'p3', { kind: 'char', data: { ...w, lane: 'disc' } }).state === 'added') added++;
      }
      if (!added && round > 6) break;
    }
    // 02/12 (raids, validé par le user) : à partir du 9/12, les 60 des guildes d'au moins RAID_WATCH.MIN_N60 niveaux 60 sont relus
    // chaque jour en p2 (le profil seul s'ils ne se sont pas connectés) pour voir les compteurs de boss à 1 ; RAID_WATCH.DAY par jour au plus
    if (raidWatch.day !== d) { raidWatch.day = d; raidWatch.n = 0; }
    // budget écoulé : la veille des raids est sautée, mais jamais plus de 4 fois de suite (pas de famine ; elle-même bornée à 40 ms)
    const raidDue = isoDay(d) >= RAID_OPEN && raidWatch.n < raidWatchDay && sched.needsFill('p2');
    if (raidDue && warming()) return;   // E4 : rien pendant la montée
    if (raidDue && !left() && (raidWatch.skipped = (raidWatch.skipped ?? 0) + 1) <= 4) return;
    if (raidDue) {
      raidWatch.skipped = 0;
      const { rows, cursor } = sync('raidWatchPick', () => raidWatchPick(db, raidWatch.cursor ?? '', d, { regions: open })); raidWatch.cursor = cursor;
      for (const r of rows) if (raidWatch.n < raidWatchDay && !schedSkip.has(r.key) && sched.add(r.key, 'p2', { kind: 'char', data: { ...r, why: 'raid' } }).state === 'added') raidWatch.n++;
    }
  }
  let PHOTO_AUTO = {}, PHOTO_ON = true;   // réglage guildPhoto, 1 par défaut
  const photos = makeGuildPhotos({ sched, isOn: () => PHOTO_ON, queueOn: () => SCHED_ON, halted: r => rate <= 0 || !regionOpen(r) || Date.now() < brk.until,
    eta: k => sched.eta(k, schedRate() || 0.5), read: k => readPortrait(k),
    // demande automatique : appels de fond (après ceux des joueurs) ; arrêt si le budget du relevé est épuisé ; compteur du jour gardé dans meta
    readAuto: k => readPortrait(k, false), autoHalted: r => rate <= 0 || !regionOpen(r) || Date.now() < brk.until || !!budgetAllows(budgetNow(brake.hard), 1, false),
    autoConf: () => PHOTO_AUTO, autoUsed: (() => { try { return JSON.parse(db.prepare("SELECT v FROM meta WHERE k = 'photoAuto'").get()?.v ?? 'null'); } catch { return null; } })(),
    saveAuto: u => db.prepare("INSERT INTO meta (k, v) VALUES ('photoAuto', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(JSON.stringify(u)) });
  async function schedWorker() {
    while (!stopped) {
      if (!SCHED_ON || rate <= 0 || !openRegions().length) { await sleep(SCHED_ON ? 10e3 : 5e3); continue; }
      let j = null;
      try {
        if (sched.needsFill('p3') || sched.needsFill('p2')) sync('file : remplissage', schedFill);
        j = sched.next();
        if (j) mark('file : tâche ' + j.kind);   // 16/12 (CHEF, gels)
        if (!j) { await sleep(5e3); continue; }
        const key = j.kind === 'roster' ? j.data.key : j.key;
        if (inflight.has(key)) { sched.done(j.key, { state: 'queued' }); continue; }   // déjà lu par un autre chemin (visiteur)
        inflight.add(key); busy++;
        let result = null;
        try {
          if (j.kind === 'roster') await readGuild(j.data);
          else if (j.kind === 'photo') result = await photos.run(j.data);
          else if (j.kind === 'refresh') result = await refreshRun(j.data.key, j.data.region, j.data.slug);
          else await readChar(j.data, false, j.data.lane === 'disc' ? 'disc' : 'main');
        } finally { inflight.delete(key); busy--; }
        doneTimes.push(Date.now());
        sched.done(j.key, result ?? { state: 'done' });
      } catch (err) {
        if (j) sched.done(j.key, err.tokenPause ? { state: 'unavailable' } : { state: 'error' });
        if (stopped) return;
        if (err.tokenPause) { lastErr = `${new Date().toISOString()} ${err.message}`; await sleep(Math.max(5e3, Math.min(15 * 60e3, pauseUntil() - Date.now()))); continue; }
        // 10/12 (CHEF) : verrou de la base ou appel Blizzard au-delà du délai : passager, la fiche revient demain sans compter d'échec ni d'erreur
        if (err.unauthorized && j) held.add(j.key);
        if (transientErr(err)) { lastErr = `${new Date().toISOString()} ${err.message}`; if (j?.kind === 'char') db.prepare('UPDATE chars SET next_at = ? WHERE key = ?').run(dayOf() + 1, j.key); continue; }
        errors++; lastErr = `${new Date().toISOString()} ${err.message}`; log.warn('relevé (file) : tâche en échec :', err.message);
        if (j?.kind === 'char') db.prepare('UPDATE chars SET fails = fails + 1, next_at = ? WHERE key = ?').run(dayOf() + 1, j.key);
      }
    }
  }
  // lecture d'un rafraîchissement manuel (file p1, ou direct sans file) : lecture complète, résultat noté pour 24 h
  async function refreshRun(key, region, slug) {
    const iso = t => new Date(t).toISOString();
    const row = db.prepare('SELECT region, slug FROM chars WHERE key = ?').get(key);
    if (!row) addChars(db, [{ key }], 'scout');
    await readChar({ key, region: row?.region ?? region, slug: row?.slug ?? slug }, true);
    const found = charByKey(db, key), at = Date.now();
    db.prepare('INSERT INTO refresh_log (key, at, found) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at, found = excluded.found').run(key, at, found ? 1 : 0);
    if (!found) return { state: 'notfound', refreshedAt: iso(at), nextAt: iso(at + refreshPerCharMs) };
    refreshCount++;
    return { state: 'done', refreshedAt: iso(at), nextAt: iso(at + refreshPerCharMs), char: found };
  }
  // graines : ce que le site connaît déjà (inscrits, Scout, guildes suivies, file d'attente, joueurs publiés)
  async function seed() {
    try {
      const [registry, scouted, follow, queue] = await Promise.all([readRaw('data/registry.json', {}), readRaw('data/scouted.json', {}), readRaw('data/guilds.json', {}), readRaw('data/queue.json', {})]);
      const regKeys = (registry.characters ?? []).map(k => String(k).includes('/') ? String(k).toLowerCase() : 'eu/' + String(k).toLowerCase());
      const r = await seedSliced(db, { regKeys, scouted: Object.entries(scouted.players ?? {}).filter(([, v]) => (v.l ?? 0) >= CRAWL.MIN_LEVEL).map(([key, v]) => ({ key, level: v.l })),
        guilds: follow.guilds ?? [], queue: Object.entries(queue.players ?? {}).map(([key, v]) => ({ key, level: v.l })) }, { mark });
      mark(r.skipped ? 'graine (inchangée)' : 'graine (finie)');
      // 01/12 (demande de DEV SITE, site plus léger) : plus de data/hiscores.json (172,8 Mo, 145 785 fiches) téléchargé et lu en entier
      // à chaque graine (démarrage, puis toutes les 6 h) : ses joueurs viennent désormais de l'export du relevé lui-même, et
      // l'historique d'avant le relevé a déjà été importé une fois pour toutes (importHistory, meta siteImport du 28/11)
      db.prepare("INSERT INTO meta (k, v) VALUES ('seeded', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(new Date().toISOString());
      if (!db.prepare("SELECT v FROM meta WHERE k = 'since'").get()) db.prepare("INSERT INTO meta (k, v) VALUES ('since', ?)").run(String(dayOf()));
    } catch (err) { log.warn('relevé serveur, graines :', err.message); }
  }
  // réglages (page admin, data/settings.json) : crawlRate = appels par seconde, 0 = arrêté
  // relais : réglage admin relay (1 = par le relais) ; à l'activation puis à chaque lecture des réglages, adresse de sortie lue sur /health
  // 02/12 (soir, relais trouvé coupé après le redémarrage de 16:15) : le réglage relay est journalisé bien en vue au premier
  // chargement et à chaque changement, avec sa valeur brute (absent, 0, 1, illisible) ; un relais configuré mais non demandé
  // (absent ou 0) laisse une alerte dans le journal du pilote : la sortie directe n'est jamais silencieuse
  let relaySeen;   // undefined : pas encore lu
  const relayRaw = v => (v === undefined ? 'absent' : v === 1 || v === 0 ? String(v) : `illisible (${JSON.stringify(v)})`);
  function relaySetting(v) {
    const raw = relayRaw(v), first = relaySeen === undefined;
    if (first || raw !== relaySeen) {
      const on = v === 1, msg = `réglage relay = ${raw} → appels Blizzard ${on ? 'par le relais' : 'en direct'}${!on && bnet.configured ? ' (relais configuré mais non demandé)' : ''}`;
      // 10/12 (CHEF : 6 redémarrages = 12 alertes) : relay = 0 enregistré au démarrage est voulu (consigne permanente) : info, sans alerte ;
      // alerte gardée si le réglage change, ou s'il est absent / illisible
      const quiet = first && raw === '0';
      (quiet ? log.info ?? log.warn : log.warn)((first ? 'démarrage : ' : 'changement : ') + msg);
      if (!on && bnet.configured && !quiet) decide(first ? 'sortie directe au démarrage' : 'sortie directe', msg + " ; à remettre sur 1 dans l'admin si ce n'est pas voulu", { alert: true });
      relaySeen = raw;
    }
    setRelay(v === 1);
  }
  function setRelay(v) {
    relayWanted = !!v;
    if (fallback.active && v) return;   // secours en cours : le pilote revient au relais lui-même dès qu'il répond
    if (fallback.active && !v) { fallback.active = false; fallback.since = null; }
    const was = bnet.via; bnet.setOn(v);
    if (bnet.via !== was) { log.warn(`Blizzard : appels ${bnet.via === 'relay' ? `par le relais (${bnet.host})` : bnet.via === 'missing' ? 'coupés : relais activé mais non configuré' : 'en direct'}`); }
    if (bnet.via === 'relay') checkEgress().catch(() => {});
  }
  async function settings() {
    try { const s = await readRaw('data/settings.json', null); if (!s || typeof s !== 'object') return;   // lecture ratée : réglage courant gardé
      forum.id = Number.isInteger(s.blizzardThread) ? s.blizzardThread : null; 
      if (setRulesets(normRulesetList(s.rulesets, null) ?? [1, 2, 3, 15])) { log.warn(`styles de jeu classés : ${RULESETS.join(', ')}`); try { writeFileSync(RS_FILE, JSON.stringify({ rulesets: [...RULESETS] })); } catch { /* disque */ } }
      HC_CONF.rulesets = normRulesetList(s.hcRulesets, []);
      SCHED_ON = s.scheduler === 1;
      PHOTO_AUTO = { calls: Number.isInteger(s.guildPhotoAuto) ? s.guildPhotoAuto : AUTO.CALLS_DAY, ip: Number.isInteger(s.guildPhotoAutoIp) ? s.guildPhotoAutoIp : AUTO.IP_DAY };
      PHOTO_ON = s.guildPhoto !== 0;   // 14/12 : photo de guilde
      walSetting(s.walWorker === 1);   // 08/12 : fil de recopie du WAL, 0 par défaut
      setWriteDiff(s.writeDiff !== 0);   // 08/12 : écritures du relevé par différence (hs-index.mjs), 1 par défaut ; 0 = ancien chemin
      setDataZ(s.dataZ === 1);   // 03/12 : fiches écrites compressées (zdata.mjs), 0 par défaut   // 02/12 : file unique (0 = ancien chemin)
      raidWatchDay = Number.isInteger(s.raidWatchDay) ? s.raidWatchDay : RAID_WATCH.DAY;   // 02/12 : raideurs relus par jour (0 = coupé)
      sched.configure({ shares: { p1: s.queueP1 / 100, p2: s.queueP2 / 100, p3: s.queueP3 / 100 }, max: { p1: s.queueMaxP1, p2: s.queueMaxP2, p3: s.queueMaxP3 } });   // réglages de l'admin (absents : valeurs par défaut)
      refreshIpDay = Number.isInteger(s.refreshIpDay) && s.refreshIpDay > 0 ? s.refreshIpDay : REFRESH.IP_DAY;
      refreshPerCharMs = Number.isInteger(s.refreshHours) && s.refreshHours > 0 ? s.refreshHours * 3600e3 : REFRESH.PER_CHAR_MS;
      autoResume = s.autoResume !== 0; fallbackEnabled = s.directFallback !== 0; relaySetting(s.relay); discAdmin = Number.isInteger(s.discoveryRate) ? Math.max(0, Math.min(GUARD.DISC_MAX, s.discoveryRate)) : 2; dayCap = Number.isInteger(s.dayCap) ? s.dayCap : null; resumeRate = Number.isInteger(s.resumeRate) && s.resumeRate > 0 ? Math.min(CRAWL.RATE_MAX, s.resumeRate) : null;
      if (Number.isFinite(s.crawlRate)) { adminRate = Math.max(0, Math.min(CRAWL.RATE_MAX, s.crawlRate)); if (adminRate > 0) lastAdminRate = adminRate; syncPause(); applyTarget(); } }
    catch { /* on garde le réglage courant */ }
  }
  const timers = [], slotTimers = [];   // 03/12 : créneaux de 6 h (onSlots)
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
  // 02/12 (chien de garde à 14:59 et 15:35) : repli par tranches, le fil rend la main toutes les SLICE_MS ; une seule passe à la fois
  // (score et guildes ne se chevauchent pas) ; status.tasks garde la plus longue tranche de chaque étape, le journal la durée totale.
  let fallbackChain = Promise.resolve(); const fallbackQueued = new Set();
  // 03/12 : écritures par différence (scores, guildes) : ce qui a vraiment été écrit, et le checkpoint de la fin
  const writeInfo = i => `${i.written ?? 0} réécrites, ${i.same ?? 0} inchangées, ${i.removed ?? 0} retirées${i.scp != null ? `, ${i.scp} détails` : ''}${i.ckMs != null ? ` · checkpoint ${i.ckMs} ms (WAL ${i.ckPages ?? '?'} pages)` : ''}`;
  const sliced = async (name, fn) => {
    mark(name); const slicer = makeSlicer({ onTick: l => { if (activity.label !== name + ' · ' + l) mark(name + ' · ' + l); },
      onSlow: (step, ms) => log.info?.(`${name} : tranche lente ${ms} ms (${step})`) }), a = performance.now();   // 03/12 : étape qui fige le fil, au journal   // 02/12 (soir) : étape en cours (détecteur de gel)
    // temps des tâches : la plus longue tranche (ce qui bloque le fil), pas la durée totale
    try { return await fn(slicer); } finally { const s = slicer.done(); tasks.add(name, s.max); log.info?.(`${name} : ${Math.round(performance.now() - a)} ms en ${s.slices} tranches (max ${s.max} ms) · étapes : ${slicer.top()} · pages ${JSON.stringify(s.pages)}`); }
  };
  // l'une après l'autre ; une étape déjà en attente n'est pas remise une seconde fois dans la file
  const exclusive = (name, fn) => { if (fallbackQueued.has(name)) return null; fallbackQueued.add(name); return (fallbackChain = fallbackChain.then(fn).finally(() => fallbackQueued.delete(name))); };
  // 03/12 : repli seulement si les gros calculs ne viennent pas du fil des statistiques (statsCompute = 0), ou si son dernier envoi a
  // plus de SLOTS.STALE_MS (fil arrêté) ; appelé aux créneaux de 6 h (avant : toutes les 30 min, seuil 45 min)
  const fallbackDue = at => !statsJobs || Date.now() - at > SLOTS.STALE_MS;
  function scores() { if (!fallbackDue(jobsAt.scores)) return;   // 30/11 : calculé par le fil des statistiques ; ici en repli seulement
    return exclusive('scores', async () => {
      try { const n = await sliced('scores:attente', async slicer => pendingApply(db, await pendingComputeSliced(db, pendingFull, { slicer }), { slicer })); if (pendingFull) log.info?.(`en attente d'armurerie : ${n} rangés par type`); pendingFull = false; } catch (err) { log.warn('en attente :', err.message); }
      try { const info = {}; const n = await sliced('scores:global', async slicer => scoreApply(db, await scoreComputeSliced(db, { slicer }), { slicer, info })); dropScorePointer(stateDir); metaStamp(db, 'ranksAt');   /* 03/12 : repli écrit dans sk, les lecteurs y reviennent */ log.info?.(`score global : ${n} personnages · ${writeInfo(info)}`); } catch (err) { log.warn('score global :', err.message); }
      try { keenN = await sliced('scores:top', slicer => refreshKeenSliced(db, { slicer })); log.info?.(`top des classements : ${keenN} personnages relus chaque jour`); } catch (err) { log.warn('top des classements :', err.message); }
    });
  }
  let keenN = null; const mediaBusy = new Set();
  // 14/12 : photo de guilde (guild-photo.mjs) : portraits manquants, 1 appel chacun, comptés comme un visiteur
  const seenFail = new Map();   // fiche → { day, n, at } : voir seen()
  async function readPortrait(key, manual = true) {
    const row = db.prepare('SELECT region, slug, data FROM chars WHERE key = ? AND data IS NOT NULL').get(key), p = row && parseData(row.data);
    if (!p || !needsMedia(p) || mediaBusy.has(key)) return;   // lu entre-temps
    mediaBusy.add(key);
    try {
      const m = await get(row.region, `/profile/wow/character/${encodeURIComponent(row.slug)}/character-media`, manual);
      if (m || !p.render) setMedia(db, key, m);   // 404 : noté pour 7 jours, sans effacer un portrait déjà connu
    } finally { mediaBusy.delete(key); }
  }
  // 30/11 : dates d'arrivée (classements à la façon d'Old School RuneScape) remplies au fil des lectures ; les fiches pas encore relues
  // sont rattrapées ici, 100 toutes les 10 s, jamais toutes d'un coup. 09/12 : voir atBackfillStep (position gardée dans meta).
  function atBackfill() {
    if (stopped) return;
    sync("dates d'arrivée (rattrapage)", () => { const r = atBackfillStep(db); if (r.finished) log.info?.("dates d'arrivée : rattrapage terminé"); });
  }
  const ROSTER_BATCH = 200;   // 09/12 : au plus par appel ; addCharsTimed borne chaque lot (≈ 300 pages écrites ou 50 ms), voir readGuild
  // 30/11 : temps de chaque tâche synchrone du fil (statut : tasks) ; sync(nom, fn) mesure et renvoie le résultat
  const tasks = makeTaskTimes();
  // 08/12 : une fois la tâche finie, l'étape devient « <tâche> (finie) » : un gel qui arrive ensuite (écriture non mesurée, recopie
  // du WAL, ramasse-miettes) n'est plus compté à la tâche (avant : 15 011 gels « pickWork » en 7 jours, sans savoir lesquels l'étaient)
  // 16/12 (DEV PERF, CHEF) : toute tâche synchrone de plus d'1 s est journalisée avec son nom (les sync imbriqués désignent le coupable)
  const sync = (name, fn) => { mark(name); const a = performance.now(); try { return fn(); } finally { const ms = performance.now() - a; tasks.add(name, ms); mark(name + ' (finie)'); if (ms > 1000) log.warn(`tâche lente ${name} ${Math.round(ms)} ms`); } };
  // 30/11 : retard de la boucle du fil du relevé (ms), sur la dernière minute complète : p50, p99, max, moyenne
  const loopH = monitorEventLoopDelay({ resolution: 20 }); loopH.enable();
  let loopStat = null;
  const loopTick = () => { loopStat = loopSnapshot(loopH); loopH.reset(); };
  // 02/12 (soir) : détecteur de gel. Un battement par seconde ; s'il arrive plus de 2 s en retard, le fil a été figé : journal avec
  // la dernière étape marquée (mark : tâches mesurées, tranches, appels du fil principal) et les 10 derniers gels dans le statut.
  let activity = { label: 'démarrage', at: Date.now() };
  // 16/12 (DEV PERF) : trace des 8 dernières marques, pour dire ce qui a tourné PENDANT un gel
  const trail = [];
  const mark = label => { const at = Date.now(); activity = { label, at }; trail.push([label, at]); if (trail.length > 8) trail.shift(); };
  const BEAT_MS = 250, stalls = []; let beatAt = Date.now();
  const gwRecent = (now = Date.now()) => !!(lastCheck && gatewayUp(lastCheck.status) && now - Date.parse(lastCheck.at) < 5 * 60e3);
  function frozeRecently(now = Date.now(), win = 60e3) { return stalls.some(s => now - Date.parse(s.at) < win); }
  const beat = () => {
    const now = Date.now(), prev = beatAt, gap = now - beatAt - BEAT_MS; beatAt = now;   // 02/12 (soir) : battement à 250 ms (à 1 s, un gel de 1,3 s pouvait n'en montrer que 0,3)
    if (gap <= 1000) return;   // 02/12 (soir) : cible « 0 gel au-dessus de 1 s » : seuil à 1 s (2 s cachait les gels de 1 à 2 s)
    const e = { at: new Date(now).toISOString(), ms: gap, last: activity.label, lastAgoMs: now - activity.at - gap, heapUsed: process.memoryUsage().heapUsed,
      pendant: trail.filter(([, at]) => at > prev).map(([l, at]) => `${l} +${at - prev}`), avant: [...trail].reverse().find(([, at]) => at <= prev)?.[0] ?? null };   // heapUsed : 16/12 (CHEF)
    stalls.push(e); if (stalls.length > 20) stalls.shift();
    // 16/12 (DEV PERF, CHEF) : « X (finie) » est posé à la fin du bloc, AVANT que le battement tourne : lastAgoMs < 0 → le gel était PENDANT X ;
    // lastAgoMs ≥ 0 → APRÈS X (code non marqué). Détail (marques pendant le gel, étape d'avant, tâches les plus longues) en JSON, pour la lecture par SSH.
    const lab = /^(.+) \(finie\)$/.exec(activity.label), when = lab ? (e.lastAgoMs < 0 ? 'pendant ' : 'après ') + lab[1] : activity.label;
    let det = ''; try { const sn = tasks.snapshot(), top = w => Object.entries(w ?? {}).slice(0, 3).map(([k, v]) => `${k} ${v.n}× max ${v.max}`);
      det = ' ' + JSON.stringify({ pendant: e.pendant, avant: e.avant, now: top(sn.now), prev: top(sn.prev) }).slice(0, 700); } catch { /* détail facultatif */ }
    log.warn(`fil du relevé figé ${gap} ms (dernière étape : ${when}, marquée ${Math.abs(e.lastAgoMs)} ms ${e.lastAgoMs < 0 ? 'après le début du gel' : 'avant le gel'}, tas ${Math.round(e.heapUsed / 1048576)} Mo)${det}`);
  };
  // 30/11 (incident de 15:24) : les comptes du statut parcourent 1,1 M de lignes (environ 4 s, fil bloqué). /hs/status et le flux
  // en direct (feed) les demandaient à chaque appel : le fil, occupé, laissait expirer ses propres appels au relais (fausse « panne
  // réseau »). Calculés au plus une fois toutes les COUNTS_TTL, jamais à chaque appel.
  const COUNTS_TTL = 5 * 60e3; let countsCache = null;
  // 30/11 : dernier résultat reçu du fil des statistiques ; au démarrage, l'heure du démarrage : le repli (ancien calcul dans ce fil)
  // n'a lieu que si rien n'arrive dans le délai (mesuré le 30/11 à 17:50 : sans cela, Score global 26 s, guildes 14 s et comptes
  // 10 s refaits ici juste après chaque redémarrage, avant le premier envoi du fil des statistiques)
  // résultat du fil des statistiques : soit les données, soit { file } (.state/job-<nom>.json, écrit par lui)
  const jobData = x => { if (!x?.file) return x; const f = String(x.file); if (!f.startsWith(stateDir) || !/job-(scores|pending|guilds)\.json$/.test(f)) throw new Error('fichier de calcul inattendu'); return JSON.parse(readFileSync(f, 'utf8')); };
  const jobsAt = { scores: Date.now(), guilds: Date.now(), counts: Date.now() };
  let statsJobs = true;   // 03/12 : gros calculs faits par le fil des statistiques (interrupteur statsCompute, voir setStatsJobs)
  // 02/12 (relevé arrêté par le chien de garde à 00:32 UTC) : quand le fil des statistiques tardait plus de 15 min (long calcul,
  // Monde compris), le relevé recalculait les comptes lui-même, en bloquant (plusieurs parcours des ≈ 2 M de personnages), à chaque
  // statut (chien de garde, chaque minute) et à chaque choix de la découverte ; statut sans réponse 3 fois → relevé arrêté.
  // Désormais : les derniers comptes reçus, même en retard (countsAt dans le statut) ; calcul ici seulement si aucun compte n'est
  // arrivé COUNTS_ORPHAN après le démarrage (fil des statistiques absent), et une seule fois.
  const COUNTS_ORPHAN = 30 * 60e3;
  const countsNow = () => {
    if (countsCache) return countsCache.v;
    if (Date.now() - jobsAt.counts <= COUNTS_ORPHAN) return {};   // premiers comptes : envoyés par le fil des statistiques (≈ 20 s)
    countsCache = sync('comptes', () => ({ at: Date.now(), v: { ...crawlCounts(db), hcSums: db.prepare("SELECT SUM(hc) AS hc, SUM(hc_state = 'alive') AS alive, SUM(hc_state = 'dead') AS dead FROM chars WHERE hc = 1").get() } }));
    return countsCache.v;
  };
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
  // sonde légère, région par région (l'une après l'autre, jamais en même temps) : un appel sans jeton à la passerelle de la région
  // (403 = adresse bloquée), puis le jeton — resservi s'il est valable, sinon une demande (une par heure au plus).
  // Renvoie { eu: { status, ok }, us: … } pour les régions testées, ou null si rien n'a été testé.
  async function probeBlizzard(force = false, regions = REGIONS) {
    if (probing) return null;   // jamais deux sondes en même temps
    if (bnet.via === 'relay' && !egress.ok) return null;   // sortie du relais non vérifiée : aucune sonde
    if (!force && !(brk.blocked || tokFails > 0 || rate <= 0 || brk.fails > 0)) { probeB.ok(); return null; }
    const was = brk.blocked || tokFails > 0;
    probing = true; probe.at = new Date().toISOString();
    const out = {};
    try {
      let worst = null, worstRa = 0;
      for (const r of regions) {
        if (budgetAllows({ hour: callsLastHour(), day: daily.calls }, 1, true)) { out[r] = { status: 'budget', ok: false }; continue; }
        tally('probes'); count(1, true); calls24.add('probe');
        let st, ra = 0;
        let rr = null;
        try { const gw = await fetch(bnet.url(r, '/data/wow/token/index'), { headers: bnet.headers({ 'User-Agent': UA }), signal: AbortSignal.timeout(20e3) }); st = gw.status; ra = retryAfterMs(gw.headers.get('retry-after')); rr = bnet.relayRefusal(gw); }
        catch (err) { st = err.relayMissing ? 'relais absent' : 'réseau'; }
        if (rr) st = `relais ${st}`;
        const bad = st === 403 || st === 429 || typeof st === 'string' || st >= 500;
        out[r] = { status: st, ok: !bad };
        probe.regions[r] = { status: st, at: new Date().toISOString() };
        if (bad) { tally('fails'); if (worst == null || st === 403) { worst = st; worstRa = ra; } }
      }
      probe.status = regions.map(r => `${r} ${out[r].status}`).join(', ');
      if (Object.values(out).some(o => o.ok)) {
        try { await token(); } catch (err) { for (const r of regions) if (out[r].ok) out[r] = { status: 'jeton', ok: false }; probe.status += ` ; ${err.message}`; worst ??= 'jeton'; }
      }
      if (worst === 403 && !brk.blocked) { brk.blocked = true; brk.blockedSince = Date.now(); note({ type: 'blizzard', state: 'blocked', status: 403 }); log.warn('Blizzard : la passerelle refuse le serveur (403)'); }
      const allOk = regions.every(r => out[r].ok);
      if (allOk) {
        tokFails = 0; tokWait = 0; brk.ok(); probeB.ok();
        if (was) { probe.unblockedAt = new Date().toISOString(); rate = Math.min(rate, softTarget()); log.warn('Blizzard : accès rétabli (reprise douce à 2 / s pendant 2 h)'); note({ type: 'blizzard', state: 'ok' }); }
      } else probeB.fail(typeof worst === 'number' ? worst : 0, Date.now(), worstRa);
      saveBlock();
      return out;
    } finally { probing = false; }
  }
  // prochaine sonde : en pause, à l'heure fixée par région (6 h puis 12 h) ; sinon à la fin de l'attente progressive si Blizzard
  // refuse, ou dans 15 min. Un seul minuteur, recalculé quand la pause commence ou finit.
  let probeTimer = null, probeStarted = false;
  const pausedRegions = () => (pause ? REGIONS.filter(r => pause[r].phase === 'paused') : []);
  const nextPausedProbe = () => { const t = pausedRegions().map(r => pauseNextProbe(pause[r])).filter(Number.isFinite); return t.length ? Math.min(...t) : null; };
  function scheduleProbe(wait) {
    if (!probeStarted) return;
    if (probeTimer) clearTimeout(probeTimer);
    probeTimer = setTimeout(probeLoop, Math.max(0, Math.min(wait, 2 ** 31 - 1))); probeTimer.unref?.();
  }
  function probeLoop() {
    probeTimer = null; probeStarted = true;
    if (pausedRegions().length) {
      const now0 = Date.now(), due = pausedRegions().filter(r => pauseNextProbe(pause[r]) <= now0);
      if (!due.length) return scheduleProbe(nextPausedProbe() - now0);
      let out = null;
      return probeBlizzard(true, due).then(r => { out = r; }, () => {}).finally(() => {
        if (!pause) return scheduleProbe(0);   // pause levée pendant la sonde
        const now = Date.now(), full = fullRate();
        for (const r of due) {
          if (pause[r].phase !== 'paused') continue;
          const res = out?.[r] ?? { status: 'non testée', ok: false };
          pause[r] = pauseProbed({ ...pause[r], full }, { ok: res.ok, status: res.status, now, auto: autoResume });
          if (res.ok) {
            note({ type: 'blizzard', state: 'reopened', region: r });
            if (pause[r].phase === 'resuming') { log.warn(`Blizzard : accès rouvert en ${r}, reprise automatique de ${r} (palier 1, ${pauseRate(pause[r])} / s, rythme visé ${full} / s)`); note({ type: 'blizzard', state: 'resumed', region: r, rate: pauseRate(pause[r]) }); }
            else log.warn(`Blizzard : accès rouvert en ${r} ; reprise automatique coupée, le relevé attend l'admin`);
          } else log.warn(`Blizzard : sonde ${r} refusée (${res.status}), prochaine le ${new Date(pauseNextProbe(pause[r])).toISOString()}`);
        }
        savePause(); applyTarget();
        const next = nextPausedProbe();
        scheduleProbe(next != null ? next - now : 15 * 60e3);
      });
    }
    probeBlizzard().catch(() => {}).finally(() => {
      if (pausedRegions().length) return scheduleProbe(nextPausedProbe() - Date.now());
      scheduleProbe(probeB.fails ? Math.max(60e3, probeB.until - Date.now()) : 15 * 60e3);
    });
  }
  // rythme visé : celui de l'admin, ou la somme des régions en reprise automatique (bornée au rythme visé) tant que l'admin laisse 0 ;
  // jamais plus que le plafond dur GUARD.PER_SEC
  function applyTarget() {
    target = Math.min(GUARD.PER_SEC, pause ? Math.min(fullRate(), REGIONS.reduce((a, r) => a + pauseRate(pause[r]), 0)) : adminRate);
    rate = Date.now() - last429 > 10 * 60e3 ? softTarget() : Math.min(rate, softTarget());
    if (target <= 0) rate = 0;
  }
  // réglage lu (démarrage, puis toutes les 10 min) : début ou fin de la pause, reprise automatique coupée
  function syncPause() {
    const now = Date.now();
    if (adminRate <= 0 && !pause) { const full = fullRate(); pause = Object.fromEntries(REGIONS.map(r => [r, pauseStart(now, full)])); savePause(); log.warn(`relevé en pause (admin) : sonde eu puis us le ${new Date(nextPausedProbe()).toISOString()}`); scheduleProbe(nextPausedProbe() - now); }
    else if (adminRate > 0 && pause) { pause = null; savePause(); log.warn('relevé repris par l\'admin (fin de la pause)'); scheduleProbe(0); }
    else if (pause && !autoResume && REGIONS.some(r => pause[r].phase !== 'paused')) {
      for (const r of REGIONS) if (pause[r].phase !== 'paused') pause[r] = pauseStart(now, pause[r].full, pause[r]);
      savePause(); log.warn('reprise automatique coupée dans l\'admin : relevé remis en pause'); scheduleProbe(nextPausedProbe() - now);
    }
  }
  // palier de la reprise, par région : +25 % par heure sans refus
  function resumeTick() {
    if (!pause) return;
    let changed = false;
    for (const r of REGIONS) {
      if (pause[r].phase !== 'resuming') continue;
      const step = pause[r].step; pause[r] = pauseTick(pause[r], Date.now());
      if (pause[r].step !== step) { changed = true; log.warn(`reprise automatique ${r} : palier ${pause[r].step}, ${pauseRate(pause[r])} / s${pause[r].phase === 'running' ? ' (rythme visé atteint)' : ''}`); }
    }
    if (changed) { savePause(); applyTarget(); }
  }
  // ménage quotidien (plus de 30 jours) par tranches, dans la même file que les autres repli (jamais deux à la fois)
  // 09/12 (CHEF : gel de 44 s « purge : historique » juste après le redémarrage, disque à froid) : ménage fait au plus toutes les
  // PURGE_MIN_MS (meta purgeAt) ; le filet des orphelins (étape 5) une fois par jour (meta orphansAt)
  const PURGE_MIN_MS = 5 * 3600e3, ORPHANS_MS = 22 * 3600e3;
  function purgeJob() { return exclusive('purge', async () => { try {
    const age = metaAge(db, 'purgeAt'); if (age != null && age < PURGE_MIN_MS) { log.info?.(`ménage : fait il y a ${Math.round(age / 60e3)} min, sauté`); return; }
    const oa = metaAge(db, 'orphansAt'), orphans = oa == null || oa >= ORPHANS_MS;
    const n = await sliced('purge', slicer => purgeOldSliced(db, dayOf(), { slicer, orphans }));
    metaStamp(db, 'purgeAt'); if (orphans) metaStamp(db, 'orphansAt');
    log.info?.(`ménage : ${JSON.stringify(n)}${orphans ? '' : ' (orphelins : demain)'}`); } catch (err) { log.warn('ménage :', err.message); } }); }
  function guildsAgg() { if (!fallbackDue(jobsAt.guilds)) return null;   // idem (02/12 : par tranches)
    return exclusive('guildes', async () => { try { const info = {}; await sliced('guildes', async slicer => guildsApplySliced(db, await guildsComputeSliced(db, { slicer }), { slicer, info })); log.info?.(`guildes : ${writeInfo(info)}`); metaStamp(db, 'guildsAt'); } catch (err) { log.warn('guildes agrégées :', err.message); } });
  }
  (async () => {
    await timed('settings', settings); await timed('seed', seed); await timed('purge', () => { setTimeout(() => { if (!stopped) purgeJob(); }, 30 * 60e3).unref?.(); });   // 02/12 (soir) : par tranches, pas attendu ; 09/12 : 30 min après le démarrage (disque chaud), sauté si fait il y a moins de 5 h
    // index des classements : refait en entier si sa version a changé (par lots, le fil reste disponible)
    if (indexStale(db)) await timed('reindex', async () => { try { const n = await reindexAll(db); log.info?.(`index des classements : ${n} personnages`); } catch (err) { log.warn('index des classements :', err.message); } });
    await timed('caps', () => { try { const n = backfillCaps(db); if (n) log.info?.(`caps (page Stats) : ${n} amorcés depuis l'historique`); } catch (err) { log.warn('caps :', err.message); } });
    probeLoop(); watchForum();
    await timed('overlay', overlay);
    boot.readyAt = new Date().toISOString();
    log.info?.(`relevé prêt : ${JSON.stringify(boot.ms)}`);
    // 03/12 (décision du user) : guildes, score global et « en attente » aux créneaux de 6 h (SLOTS), en repli seulement (voir fallbackDue) ;
    // au démarrage (2 min après, le relevé et /hs/status répondent tout de suite), seulement si le dernier classement a plus de STALE_MS
    timers.push(setTimeout(() => { const age = metaAge(db, 'ranksAt'); if (!statsJobs && age != null && age > SLOTS.STALE_MS) { guildsAgg(); scores(); } }, 120e3));
    slotTimers.push(onSlots(() => { guildsAgg(); scores(); }, SLOTS.RANKS_AT_MS), onSlots(() => { purgeJob(); }, SLOTS.PURGE_AT_MS));   // ménage : 3 h après (avant : toutes les 6 h depuis le démarrage)
    timers.push(setInterval(overlay, 3600e3), setInterval(() => watchForum(), 30 * 60e3));
    beatAt = Date.now(); timers.push(setInterval(beat, BEAT_MS));   // 10/12 : départ du battement après le démarrage (sinon toute la durée du démarrage comptait comme un faux gel de 7 à 8 s)
    timers.push(setInterval(autoTick, 15e3), setInterval(() => { try { atBackfill(); } catch (err) { log.warn("dates d'arrivée :", err.message); } }, 10e3), setInterval(() => { pilotTick(); }, 60e3), setInterval(loopTick, 60e3), setInterval(() => { if (bnet.via === 'relay' && !egress.ok) checkEgress().catch(() => {}); }, 60e3), setInterval(() => { resumeTick(); rate = speedUp(rate, softTarget(), Date.now() - last429); brakeTick(); }, 60e3), setInterval(settings, 10 * 60e3), setInterval(saveDaily, 60e3), setInterval(seed, 6 * 3600e3));
    timers.forEach(t => t.unref?.());
    // 16/12 (E4, CHEF + DEV PERF) : montée en douceur, un ouvrier toutes les WARM_STEP_MS (file, relecture, découverte) au lieu de tous d'un coup ;
    // un arrêt (stopped) interrompt la montée. 28/11 : 4 relecteurs ; 30/11 : voie découverte ; 02/12 : file unique (au repos tant que scheduler = 0)
    const starters = [...Array(SCHED_WORKERS).fill(schedWorker), ...Array(CRAWL.WORKERS).fill(worker), ...Array(CRAWL.DISC_WORKERS).fill(discWorker)];
    warmEnd = Date.now() + Math.max(WARM_MS, starters.length * WARM_STEP_MS); boot.warmUntil = new Date(warmEnd).toISOString();
    starters.forEach((start, i) => { const t = setTimeout(() => { if (!stopped) start(); }, i * WARM_STEP_MS); t.unref?.(); timers.push(t); });
  })();
  return {
    db,
    reloadSettings: () => settings(),
    taskTime: (name, ms) => tasks.add(name, ms),   // appels venus du fil principal (crawl-worker.mjs)
    // 30/11 : résultats calculés par le fil des statistiques (lecture seule), écrits ici par lots (le fil rend la main entre deux lots)
    // statsCompute (30/11) : à 0, le relevé reprend l'ancien calcul tout de suite (délais remis à zéro) ; à 1, il attend le fil des statistiques
    setStatsJobs(on) { const t = on ? Date.now() : 0; statsJobs = !!on; jobsAt.scores = t; jobsAt.guilds = t; return !!on; },   // 30/11 (soir) : les comptes viennent toujours du fil des statistiques (à 0 : 5 à 15 s dans le relevé, statut lent)
    applyCounts(v) { if (v && typeof v === 'object') { countsCache = { at: Date.now(), v }; jobsAt.counts = Date.now(); } return true; },
    async applyScores(r) {
      r = jobData(r);
      // 03/12 (score-db.mjs) : le fil des statistiques a écrit le fichier à part et changé le pointeur : rien à écrire ici (ni WAL ni gel)
      if (r?.scoreFile) { log.info?.(`scores:global : fichier à part ${r.scoreFile} (${r.n} personnages, ${r.ms} ms)`); jobsAt.scores = Date.now(); metaStamp(db, 'ranksAt'); try { keenN = await sliced('scores:top', slicer => refreshKeenSliced(db, { slicer })); } catch (err) { log.warn('top des classements :', err.message); } return r.n; }
      const info = {}; const n = await sliced('scores:global (écriture)', slicer => scoreApply(db, r, { slicer, info })); log.info?.(`scores:global (écriture) : ${writeInfo(info)}`); dropScorePointer(stateDir); jobsAt.scores = Date.now(); metaStamp(db, 'ranksAt');   // Score écrit dans sk : les lecteurs y reviennent
      try { keenN = await sliced('scores:top', slicer => refreshKeenSliced(db, { slicer })); } catch (err) { log.warn('top des classements :', err.message); }   // 02/12 : par tranches
      return n;
    },
    async applyPending(changes) { changes = jobData(changes); const n = await sliced('scores:attente (écriture)', slicer => pendingApply(db, changes ?? [], { slicer })); return n; },
    applyPop(v) { if (!v || !Number.isInteger(v.day)) return 0; const n = sync('population (écriture)', () => popApply(db, v.day, v.rows ?? [])); return n; },   // 01/12 : Codex, couche population
    async applyGuilds(list) { list = jobData(list); const info = {}; const n = await sliced('guildes (écriture)', slicer => guildsApplySliced(db, list ?? [], { slicer, info })); log.info?.(`guildes (écriture) : ${writeInfo(info)}`); jobsAt.guilds = Date.now(); metaStamp(db, 'guildsAt'); return n; },   // 03/12 : par tranches (avant : une transaction)
    // fiche ouverte sur le site (30/11) : relue chaque jour pendant SEEN_DAYS ; image lue si absente ou de plus de 7 jours
    // (une fois par jour et par fiche au plus, SEEN_DAY_MAX fiches par jour : voir markSeen)
    // 14/12 : image en échec → nouvel essai le jour même, à la visite suivante, 10 min plus tard au plus tôt, 3 fois au plus
    async seen(k) {
      const day = dayOf(), old = seenFail.get(k), again = old?.day === day && old.n < 3 && Date.now() >= old.at;
      if (!markSeen(db, k) && !again) return false;
      const failed = n => { if (seenFail.size >= 5000) for (const [x, v] of seenFail) if (v.day !== day || seenFail.size >= 5000) seenFail.delete(x); seenFail.set(k, { day, n, at: Date.now() + 10 * 60e3 }); };
      const row = db.prepare('SELECT region, slug, data FROM chars WHERE key = ? AND data IS NOT NULL').get(k);
      if (!row || !needsMedia(parseData(row.data)) || mediaBusy.has(k)) { if (!mediaBusy.has(k)) seenFail.delete(k); return true; }
      if (rate <= 0 || !regionOpen(row.region)) { failed(old?.day === day ? old.n : 0); return true; }
      mediaBusy.add(k);
      try { setMedia(db, k, await get(row.region, `/profile/wow/character/${encodeURIComponent(row.slug)}/character-media`, true)); seenFail.delete(k); }
      catch { failed((old?.day === day ? old.n : 0) + 1); /* pas d'image : le site affiche l'icône de classe */ } finally { mediaBusy.delete(k); }
      return true;
    },   // 30/11 : enregistrés sur le serveur, appliqués tout de suite
    status() {
      const { hcSums, ...c } = countsNow(), calls = callsLastHour();   // hcSums : Hardcore, admin seulement
      c.countsAt = countsCache ? new Date(countsCache.at).toISOString() : null;   // 02/12 : âge des comptes (servis même en retard)
      c.queue = { on: SCHED_ON, sizes: sched.sizes(), paused: sched.paused(), tasksPerSec: Math.round(schedRate() * 100) / 100 }; c.photoAuto = photos.autoState();   // 14/12 : photos de guilde automatiques   // 02/12 : file unique (détail : queueStatus)
      const manual = manualLastMin();
      const perMin = Array.from({ length: 30 }, (_, i) => minutes[(curMin - 29 + i + 60) % 60]);
      return { ...c, rate, target, perHour: Math.round(rate * 3600), callsLastHour: calls, refused, busy, errors, lastErr,
        tokenPausedUntil: tokWait > Date.now() ? new Date(tokWait).toISOString() : null, lightReads: light, lastReadAt,
        blizzard: { forum: forum.id ? { ...forum } : null, ...brk.state(), tokenPaused: tokWait > Date.now(), probeAt: probe.at, probeStatus: probe.status, unblockedAt: probe.unblockedAt,
          probeBackoff: probeB.state(), tokenBackoff: { fails: tokFails, nextAt: tokWait > Date.now() ? new Date(tokWait).toISOString() : null },
          probeRegions: probe.regions,
          relay: { configured: bnet.configured, on: bnet.on, via: bnet.via, host: bnet.host, access: bnet.accessRefusals(), egress: bnet.via === 'relay' ? relayInfo.egress : null, checkedAt: relayInfo.checkedAt, error: relayInfo.error },
          pause: pause ? { autoResume, full: fullRate(), rate: target, steps: Math.round(1 / RESUME.SHARE),
            nextProbeAt: nextPausedProbe() != null ? new Date(nextPausedProbe()).toISOString() : null,
            regions: Object.fromEntries(REGIONS.map(r => { const p = pause[r]; const iso = t => (Number.isFinite(t) ? new Date(t).toISOString() : null); return [r, {
              phase: p.phase, since: iso(p.since), nextProbeAt: p.phase === 'paused' ? iso(pauseNextProbe(p)) : null, lastProbeAt: iso(p.lastProbe), lastStatus: p.lastStatus,
              reopenedAt: p.reopenedAt, resumedAt: p.resumedAt, step: p.step, rate: pauseRate(p), nextStepAt: iso(p.nextStepAt),
              refusedAt: p.refusedAt, refusedStatus: p.refusedStatus, cycles: p.cycles ?? 0 }]; })) } : null },
        today: { ...daily, day: isoDay(daily.day) },
        totalLastHour: calls, manualLastHour: manualLastHour(), reserve: brake.reserve, brake: { level: brake.level, reason: brake.reason, hard: brake.hard, budget: brake.budget },
        interest: { keen: keenN, discovering, roster: { ...rosterSignal } },
        last24h: { calls: calls24.total(), reads: reads24.total(), byRegion: { calls: callsR24.total(), reads: readsR24.total() }, disc: { shares: regionShares(countsNow().waitingBy), picked: regionPick.counts(), probe: Object.fromEntries(Object.entries(probes).map(([r, p]) => [r, p.info()])) } },   // 30/11 : où va chaque appel
        block: blockInfo(),   // 02/12 (soir) : quoi, pourquoi, jusqu'à quand, local ou refus ; null si rien n'arrête le relevé
        stalls: [...stalls], localFails: { ...localFails }, netCheck: lastCheck,
        loop: loopStat ?? loopSnapshot(loopH),   // 30/11 : retard de la boucle du fil (ms)
        tasks: tasks.snapshot(),   // 30/11 : temps des tâches synchrones du fil (ms), les plus longues d'abord
        heap: heapInfo(),   // 30/11 : tas de ce fil (Mo) ; le fil principal ajoute rss et les autres fils (status.mem)   // 30/11 : top relu chaque jour ; partage 60 % découverte tant qu'il reste des inconnus
        lanes: Object.fromEntries(['main', 'disc'].map(l => [l === 'disc' ? 'discovery' : 'main', { rate: Math.round(laneEff()[l] * 100) / 100, nominal: Math.round(nominalRates()[l] * 100) / 100,
          perMin: lastFullMinute(laneMin[l]), readsPerMin: lastFullMinute(readMin[l]), lastHour: sumLast(laneMin[l], 60), readsLastHour: sumLast(readMin[l], 60) }])),
        // 10/12 (CHEF) : perSec = plafond réel du rythme (rg10 : palier, borné à SCHED_MAX ; 7 après un 429 dans l'heure ou hors file unique), plus la limite de Blizzard en référence
        guard: { perSec: SCHED_ON && !fallback.active && Date.now() - last429 > SCHED_429_MS ? Math.round(Math.min(Math.max(GUARD.PER_SEC, tier.level), SCHED_MAX) * 100) / 100 : GUARD.PER_SEC, perSecLegacy: GUARD.PER_SEC, blizzardPerSec: BLIZZARD_LIMIT.PER_SEC, blizzardHour: BLIZZARD_LIMIT.HOUR, perSecMain: GUARD.MAIN_MAX, perSecDiscovery: GUARD.DISC_MAX, hour: GUARD.HOUR, hourBackground: HOUR_CAP, hard: GUARD.HARD, hardResume: GUARD.HARD_RESUME,
          day: GUARD.DAY, dayCap: dayCapOf(dayCap), dayLeft: Math.max(0, dayCapOf(dayCap) - daily.calls), inflight: GUARD.INFLIGHT, running,
          lookupPerMin: GUARD.LOOKUP_MIN, lookupPerHour: GUARD.LOOKUP_HOUR, lookupsLastHour: lookTimes.filter(t => Date.now() - t < 3600e3).length, lookupRefused, refreshLastHour: refreshTimes.filter(t => Date.now() - t < 3600e3).length, refreshDone: refreshCount,
          tokenRequests: daily.tokens, unauthorized: tok401, tokenExtraAt: tokExtraAt ? new Date(tokExtraAt).toISOString() : null, tokenLastRequestAt: tokLastReq ? new Date(tokLastReq).toISOString() : null, tokenValidUntil: tok && tokExp > Date.now() ? new Date(tokExp).toISOString() : null, regionsOpen: openRegions() },
        // Hardcore (préparation) : admin seulement, retiré de /hs/status (publicStatus)
        hardcore: { rulesets: [...RULESETS], hcRulesets: HC_CONF.rulesets, watch: hcWatch.state(), ...hcSums, deaths: db.prepare('SELECT COUNT(*) AS n FROM hc_deaths').get().n },
        autopilot: { mode: apMode(), relaySetting: relaySeen ?? null, relayWanted, recovery: recovery ? { factor: recovery.factor, nextStepAt: new Date(recovery.nextStepAt).toISOString() } : null, log: autolog.list(),
          egress: { seen: egress.seen, expected: egressExpected(), ok: egress.ok, stopped: egress.stopped, checkedAt: egress.checkedAt },
          route: fallback.active ? 'direct (secours)' : bnet.via,   // 30/11 : l'admin affiche « sortie directe (secours) »
          fallback: { enabled: fallbackEnabled, active: fallback.active, since: fallback.since, offUntil: fallback.offUntil > Date.now() ? new Date(fallback.offUntil).toISOString() : null, last: fallback.last },
          tier: { level: tier.level, since: new Date(tier.at).toISOString(), nextAt: tierNextAt(tier) ? new Date(tierNextAt(tier)).toISOString() : null, max: TIER.MAX } },
        mode: regMode({ rate, target, hourCalls: calls, manualLastMin: manual }), manualLastMin: manual, perMin, last429: last429 ? new Date(last429).toISOString() : null,
        boot, wal: wal ? wal.info() : { off: true }, etaHours: crawlEta(c.waiting, callsLast10() * 6), since: Number(db.prepare("SELECT v FROM meta WHERE k = 'since'").get()?.v ?? 0) || null,
        seeded: db.prepare("SELECT v FROM meta WHERE k = 'seeded'").get()?.v ?? null,
        // 03/12 : « classement mis à jour à » (site) : dernier Score global écrit, dernières guildes, prochain créneau (toutes les 6 h)
        ranks: { at: db.prepare("SELECT v FROM meta WHERE k = 'ranksAt'").get()?.v ?? null, guildsAt: db.prepare("SELECT v FROM meta WHERE k = 'guildsAt'").get()?.v ?? null,
          nextAt: new Date(slotAfter(Date.now(), SLOTS.RANKS_AT_MS)).toISOString(), everyHours: SLOTS.EVERY_MS / 3600e3 } };
    },
    active: days => activePlayers(db, days),
    all: () => allPlayers(db),
    char: key => charByKey(db, key),
    search: (q, limit, rs) => searchChars(db, q, limit, rs),
    rsinfo: region => ({ region, ...rulesetCounts(db, region) }),
    rankList: o => rankList(db, o),
    ovKeys: () => ovKeys(db),   // 08/12 : partage de chasse (/h/)
    guilds: o => guildList(db, o),
    guildSkills: o => guildSkillList(db, o),
    wall: o => wall(db, { ...o, today: dayOf() }),
    weekSkill: o => weekSkill(db, { ...o, today: dayOf() }),
    quantiles: o => quantiles(db, o),
    compare: o => compare(db, o),
    scoreParts: k => scoreParts(db, k),
    pending: o => pendingList(db, o),
    movers: o => movers(db, { ...o, today: dayOf() }),
    marks: o => rankMarks(db, o),
    meDash: keys => meDash(db, keys, k => charByKey(db, k)),
    ranksOf: (key, skills) => ranksOf(db, key, skills),
    guildFull: gkey => guildFull(db, gkey),
    guildTop: (gkey, hidden, stat = 'score', only = null) => guildTop(db, gkey, hidden, only ? 40 : 25, undefined, stat, only),
    guildPhoto: (gkey, owner, missing) => photos.ask(gkey, owner ?? '-', missing ?? []),
    guildPhotoAuto: (gkey, owner, missing) => photos.askAuto(gkey, owner ?? '-', missing ?? []),
    guildPhotoStatus: gkey => photos.status(gkey),
    pickRs: (region, rs) => pickRs(db, region, rs),
    rank: (region, page, per) => rankPage(db, region, page, per),
    add: (items, src) => addChars(db, items, src),
    async readNow(key) {
      const known = charByKey(db, key); if (known) return known;
      const row = db.prepare('SELECT region, slug FROM chars WHERE key = ? AND gone = 0').get(key);
      if (!row || rate <= 0 || !regionOpen(row.region) || inflight.has(key) || !visitorRead()) return null;
      inflight.add(key);
      try { await readChar({ key, region: row.region, slug: row.slug }, true); } finally { inflight.delete(key); }
      return charByKey(db, key);
    },
    known: region => knownCounts(db, region),
    guild: gkey => guildMembers(db, gkey),
    feed: since => feed.filter(x => x.id > (since || 0)),
    // 02/12 (bouton « Rafraîchir ») : relit ce personnage tout de suite sur l'armurerie (lecture complète, comme un visiteur), ou le
    // cherche s'il est inconnu. 1 fois par personnage sur 24 h glissantes (introuvable compris), plafond global refreshAllowed.
    // États : done (fiche à jour, char), limited (déjà fait, refreshedAt / nextAt), queued (lecture déjà en cours), notfound,
    // busy (plafond global, retryAfter s), unavailable (relevé coupé, en pause ou région fermée).
    async refresh(key, owner = '-') {
      const now = Date.now(), iso = t => new Date(t).toISOString();
      if (!validCharKey(key)) return { state: 'notfound' };
      const [region, slug] = key.split('/');
      const last = db.prepare('SELECT at, found FROM refresh_log WHERE key = ?').get(key);
      if (last && now - last.at < refreshPerCharMs) return { state: last.found ? 'limited' : 'notfound', refreshedAt: iso(last.at), nextAt: iso(last.at + refreshPerCharMs), ...(last.found ? { char: charByKey(db, key) } : {}) };
      // par adresse et par jour (réglable) : seules les demandes réellement mises en file ou faites comptent
      const day = Math.floor(now / 864e5); if (refreshByIp.day !== day) { refreshByIp.day = day; refreshByIp.by.clear(); }
      const ipUsed = refreshByIp.by.get(owner) || 0, ipBump = () => refreshByIp.by.set(owner, ipUsed + 1);
      if (owner !== '-' && ipUsed >= refreshIpDay && !sched.has(key) && !sched.running(key)) return { state: 'busy', retryAfter: (day + 1) * 86400 - Math.floor(now / 1000), why: 'adresse' };
      if (SCHED_ON) {   // 02/12 : file unique → p1, tourniquet par adresse ; réponse immédiate (position, attente estimée)
        if (sched.running(key) || inflight.has(key)) return { state: 'running' };
        if (!regionOpen(region)) return { state: 'unavailable' };
        const a = sched.add(key, 'p1', { kind: 'refresh', owner, data: { key, region, slug } });
        if (a.state === 'full') return { state: 'full' };
        if (a.state === 'paused') return { state: 'unavailable' };
        if (a.state === 'added') ipBump();
        return { state: 'queued', pos: a.pos, eta: sched.eta(key, schedRate() || 0.5), ...(a.state === 'added' ? { added: true } : {}) };
      }
      if (inflight.has(key)) return { state: 'queued' };
      if (rate <= 0 || !regionOpen(region) || Date.now() < brk.until) return { state: 'unavailable' };
      const why = refreshAllowed(refreshTimes, now);
      if (why) return { state: 'busy', retryAfter: why === 'minute' ? 60 : 3600 };
      refreshTimes.push(now); while (refreshTimes.length && now - refreshTimes[0] >= 3600e3) refreshTimes.shift();
      ipBump();
      inflight.add(key);
      try { return await refreshRun(key, region, slug); }
      catch (err) { if (err.tokenPause) return { state: 'unavailable' }; throw err; }
      finally { inflight.delete(key); }
    },
    // 02/12 (admin, file unique) : état de la file et contrôle. Adresses tronquées (dernier octet masqué), jamais dans le statut public.
    queueStatus() {
      const now = Date.now(), mask = ip => String(ip).replace(/(\d+\.\d+\.\d+)\.\d+$/, '$1.x').replace(/^([0-9a-f]+:[0-9a-f]+:[0-9a-f]+):.*$/i, '$1:…');
      const r = schedRate(), sizes = sched.sizes(), cfg = sched.config();
      const tot = Object.keys(sizes).filter(c => sizes[c] > 0 && !sched.paused().includes(c)).reduce((a, c) => a + cfg.shares[c], 0) || 1;
      return { on: SCHED_ON, sizes, paused: sched.paused(), config: { ...cfg, refreshIpDay, refreshHours: refreshPerCharMs / 3600e3 },
        tasksPerSec: Math.round(r * 100) / 100, callsLastMin: sumLast(minutes, 1), rate: Math.round(rate * 100) / 100,
        eta: Object.fromEntries(Object.entries(sizes).map(([c, n]) => [c, n && r > 0 ? Math.round(n / (r * cfg.shares[c] / tot)) : 0])),   // s pour vider chaque classe
        last429: last429 ? new Date(last429).toISOString() : null, refused, refreshDone: refreshCount,
        top: sched.topOwners(10).map(x => ({ ip: mask(x.owner), n: x.n })), topToday: [...refreshByIp.by].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ip, n]) => ({ ip: mask(ip), n })), at: new Date(now).toISOString() };
    },
    // action : pause | resume (cls p1 / p2 / p3) | purge (cls) | force (key : fiche relue en tête, sans limite par jour)
    queueControl({ action, cls = null, key = null } = {}) {
      if (['pause', 'resume', 'purge'].includes(action) && !['p1', 'p2', 'p3'].includes(cls)) return { ok: false, error: 'classe' };
      if (action === 'pause') { sched.pause(cls); return { ok: true }; }
      if (action === 'resume') { sched.resume(cls); return { ok: true }; }
      if (action === 'purge') return { ok: true, purged: sched.purge(cls) };
      if (action === 'force') {
        const k = String(key ?? '').toLowerCase(); if (!validCharKey(k)) return { ok: false, error: 'clé' };
        const [region, slug] = k.split('/');
        db.prepare('DELETE FROM refresh_log WHERE key = ?').run(k);   // forcer : la limite par jour ne s'applique pas
        const a = sched.add(k, 'p1', { kind: 'refresh', owner: 'admin', data: { key: k, region, slug } });
        return { ok: a.state !== 'full', state: a.state, pos: a.pos ?? null };
      }
      return { ok: false, error: 'action' };
    },
    // 02/12 : état d'un rafraîchissement (le site suit la file) : queued (pos, eta) | running | done / notfound (récent) | idle
    refreshStatus(key) {
      if (sched.running(key)) return { state: 'running' };
      if (sched.has(key)) return { state: 'queued', pos: sched.pos(key), eta: sched.eta(key, schedRate() || 0.5) };
      const last = db.prepare('SELECT at, found FROM refresh_log WHERE key = ?').get(key), iso = t => new Date(t).toISOString();
      if (last && Date.now() - last.at < refreshPerCharMs) return { state: last.found ? 'done' : 'notfound', refreshedAt: iso(last.at), nextAt: iso(last.at + refreshPerCharMs), ...(last.found ? { char: charByKey(db, key) } : {}) };
      return { state: 'idle' };
    },
    // 09/12 (lien streamer → guilde) : voir charsBriefDb, charsByNamesDb, guildRosterDb
    charsBrief: keys => charsBriefDb(db, keys),
    charsByNames: pairs => charsByNamesSliced(db, pairs),
    guildRoster: names => guildRosterDb(db, names),
    // recherche directe : un joueur que le relevé ne connaît pas encore est lu tout de suite chez Blizzard (5 appels).
    // Garde-fous : base locale d'abord (cache), nom introuvable pas redemandé avant 24 h, LOOKUP_MIN / LOOKUP_HOUR lectures au plus.
    async lookup(region, name) {
      const slug = lookupSlug(name); if (!slug || rate <= 0 || !regionOpen(region)) return null;   // relevé coupé : pas d'appel Blizzard
      const key = charKey(region, slug);
      const known = charByKey(db, key); if (known) return known;
      const miss = misses.get(key); if (miss && Date.now() - miss < GUARD.LOOKUP_MISS_TTL) return null;
      if (inflight.has(key)) { for (let i = 0; i < 40 && inflight.has(key); i++) await sleep(500); return charByKey(db, key); }
      if (!visitorRead()) return null;
      addChars(db, [{ key }], 'scout');
      inflight.add(key);
      try { await readChar({ key, region, slug }, true); } finally { inflight.delete(key); }
      const found = charByKey(db, key);
      if (!found) { misses.set(key, Date.now()); if (misses.size > 5000) misses.delete(misses.keys().next().value); }
      return found;
    },
    // 09/12 (CHEF : lignes « char » perdues dès le quota atteint) : même recherche que lookup, avec la raison d'un échec.
    // Fiche connue en base : rendue sans Blizzard, même relevé coupé ; quota / relevé coupé / erreur réseau → « quota » (à réessayer) ;
    // « introuvable » seulement quand Blizzard a répondu que le personnage n'existe pas (fiche marquée disparue).
    async lookupWhy(region, name) {
      const slug = lookupSlug(name); if (!slug || !REGIONS.includes(region)) return { why: 'nom' };
      const key = charKey(region, slug);
      const known = charByKey(db, key); if (known) return { row: known };
      if (rate <= 0 || !regionOpen(region)) return { why: 'quota' };
      const miss = misses.get(key); if (miss && Date.now() - miss < GUARD.LOOKUP_MISS_TTL) return { why: 'introuvable' };
      if (inflight.has(key)) { for (let i = 0; i < 40 && inflight.has(key); i++) await sleep(500); const f = charByKey(db, key); return f ? { row: f } : { why: 'quota' }; }
      if (!visitorRead()) return { why: 'quota' };
      addChars(db, [{ key }], 'scout');
      inflight.add(key);
      try { await readChar({ key, region, slug }, true); } catch { return { why: 'quota' }; } finally { inflight.delete(key); }
      const found = charByKey(db, key); if (found) return { row: found };
      if (db.prepare('SELECT gone FROM chars WHERE key = ?').get(key)?.gone) { misses.set(key, Date.now()); if (misses.size > 5000) misses.delete(misses.keys().next().value); return { why: 'introuvable' }; }
      return { why: 'quota' };   // pas de réponse exploitable (refus, limite) : réessayé plus tard
    },
    manualCall: n => manualCall(n),
    retryNow: who => retryNow(who),
    mark,
    stop() { stopped = true; wal?.stop(); timers.forEach(clearInterval); slotTimers.forEach(t => t.stop()); if (probeTimer) clearTimeout(probeTimer); saveDaily(); },
  };
}
