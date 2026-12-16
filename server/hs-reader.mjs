// Lectures du relevé pour le site (classements, guildes, fiches, recherche) dans leur propre fil, sur une connexion
// SQLite en lecture seule. Le fil du relevé écrit sans arrêt (12 ouvriers) : en mode WAL, ces lectures ne l'attendent
// jamais, et lui n'attend jamais le site. Même protocole de messages que crawl-worker.mjs ({ type: 'call', id, fn, args }).
import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { charByKey, searchChars, guildMembers, rankPage, charsBriefDb, charsByNamesDb, guildRosterDb } from './crawl.mjs';
import { syncRulesetsFile, rulesetCounts, ovKeys, rankList, guildList, guildSkillList, guildFull, guildTop, movers, meDash, ranksOf, rankMarks, guildScoreRank, guildStatRanks, makeGuildSkillCache } from './hs-index.mjs';
import { dayOf } from './crawl-lib.mjs';
import { withUnz } from './zdata.mjs';
import { wall, weekSkill, quantiles, compare, scoreParts, pendingList } from './hs-stats.mjs';

const FILE = join(workerData.stateDir, 'crawl.db');
// styles de jeu classés, réglables (fichier écrit par le fil du relevé)
const RS_FILE = join(workerData.stateDir, 'rulesets.json');
syncRulesetsFile(RS_FILE); setInterval(() => syncRulesetsFile(RS_FILE), 60e3).unref();
let db = null;
// ouverte au premier appel (au tout premier démarrage, la base est créée par le fil du relevé)
function base() {
  if (!db) {
    db = withUnz(new DatabaseSync(FILE, { readOnly: true }));   // unz(data) : fiches compressées (zdata.mjs)
    db.exec(`PRAGMA busy_timeout = 5000; PRAGMA cache_size = -${workerData.cacheKb ?? 16384};`);   // 15/12 : fil rapide, 4 Mo   // 30/11 (soir) : 32 → 16 Mo, marge mémoire du conteneur (1 536 Mo)
  }
  return db;
}

import { heapInfo } from './mem-watch.mjs';
let gsc = null;
const guildSkills = () => (gsc ??= makeGuildSkillCache(base()));
// 10/12 : les classements de guildes les plus vus, préparés en fond 60 s après le démarrage (par tranches de 20 ms)
if (!workerData.fast) setTimeout(() => { try { guildSkills().warm().catch(() => {}); } catch { /* base pas encore créée */ } }, 60e3).unref();   // 15/12 : pas dans le fil rapide (mémoire)
import { handleCall } from './reader-call.mjs';
import { makeKeyMemo } from './key-memo.mjs';
// 15/12 (kit de charge : me-dash au p95 de 6,7 s, cache par liste exacte jamais touché) : accueil connecté calculé et gardé
// par personnage (10 min), assemblé par liste ; oublié au retrait (meForget)
const ME = makeKeyMemo({ ttl: 10 * 60e3, max: 2000 });
export const READS = {
  mem: () => heapInfo(),   // 30/11 : tas de ce fil (statut)
  search: (q, limit, rs) => searchChars(base(), q, limit, rs),
  rsinfo: r => ({ region: r, ...rulesetCounts(base(), r) }),
  rankList: o => rankList(base(), o),
  guilds: o => guildList(base(), o),
  // 10/12 : classements de guildes par compétence depuis une copie en mémoire, lue par tranches (makeGuildSkillCache, hs-index.mjs)
  guildSkills: o => guildSkills().list(o),
  guildSkillsInfo: () => ({ ...(gsc?.stats ?? {}), size: gsc?.size() ?? 0 }),
  wall: o => wall(base(), { ...o, today: dayOf() }),
  weekSkill: o => weekSkill(base(), { ...o, today: dayOf() }),
  quantiles: o => quantiles(base(), o),
  compare: o => compare(base(), o),
  scoreParts: k => scoreParts(base(), k),
  pending: o => pendingList(base(), o),
  movers: o => movers(base(), { ...o, today: dayOf() }),
  marks: o => rankMarks(base(), o),
  meDash: keys => ME.many(keys, k => meDash(base(), [k], x => charByKey(base(), x))[k]),
  meForget: keys => ME.forget(keys),
  ranks: (k, skills) => ranksOf(base(), k, skills),   // 03/12 : skills facultatif (Wrapped : score et level seulement)
  guildRank: k => guildScoreRank(base(), k),         // 03/12 : écran guilde du Wrapped
  guildStats: k => guildStatRanks(base(), k),        // 03/12 : rangs du Wrapped dans la guilde, stat par stat (colonnes en cache 1 h)
  guildFull: k => guildFull(base(), k),
  guildTop: (k, hidden, stat = 'score', only = null) => guildTop(base(), k, hidden, only ? 40 : 25, undefined, stat, only),   // 14/12 : photo de guilde
  char: k => charByKey(base(), k),
  charLocal: k => charByKey(base(), k),   // jamais de lecture chez Blizzard (blocage)          // null : pas encore lu (le fil principal demande alors au relevé de le lire)
  guild: k => guildMembers(base(), k),
  // 09/12 (gels « api:charsByNames » du relevé) : recherches du lien streamer → personnage, lecture seule, ici plutôt que dans le relevé
  charsBrief: keys => charsBriefDb(base(), keys),
  charsByNames: pairs => charsByNamesDb(base(), pairs),
  guildRoster: names => guildRosterDb(base(), names),
  rank: (r, pg, per) => rankPage(base(), r, pg, per),
  ovKeys: () => ovKeys(base()),   // 08/12 : partage de chasse (/h/)
};

parentPort?.on('message', m => handleCall(m, READS, r => parentPort.postMessage(r)));
