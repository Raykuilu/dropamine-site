// Le relevé du serveur dans son propre fil (worker thread) : la base SQLite, les appels Blizzard, l'export et les
// statistiques ne bloquent jamais le fil principal qui répond au site (connexion, groupes, imports…).
// Le fil principal appelle ces fonctions par messages ({ type: 'call', id, fn, args }) ; les lectures GitHub
// (réglages, Scout, inscrits…) passent par lui ({ type: 'readRaw' }), car c'est lui qui a le jeton.
import { parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { startCrawl } from './crawl.mjs';
import { computeStats } from './stats-lib.mjs';
import { preferIPv4 } from './lib.mjs';

preferIPv4();   // appels au relais en IPv4 (29/11 : l'IPv6 du conteneur est inconnue du relais)

const REGIONS = ['eu', 'us'];
import { RULESETS } from './hs-index.mjs';   // réglable (data/settings.json), appliqué par le relevé dans ce même fil
const waiting = new Map(); let n = 0;
const readRaw = (path, fallback) => new Promise(res => {
  const id = ++n; waiting.set(id, res);
  parentPort.postMessage({ type: 'readRaw', id, path, fallback });
  setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); res(fallback); } }, 60e3);
});
// 02/12 (soir) : contrôle indépendant du réseau, fait par le fil principal (jamais figé par les calculs de ce fil) : une sonde
// légère de la passerelle, par le relais ou en direct ; { status, ms } ou null si le fil principal ne répond pas en 20 s
const netCheck = via => new Promise(res => {
  const id = ++n; waiting.set(id, res);
  parentPort.postMessage({ type: 'netCheck', id, via });
  setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); res(null); } }, 20e3);
});
// journal : chaque avertissement ou erreur du fil part aussi au journal des erreurs du fil principal (errors.mjs)
for (const level of ['warn', 'error']) {
  const orig = console[level].bind(console);
  console[level] = (...a) => { orig(...a); try { parentPort.postMessage({ type: 'log', level, msg: a.map(x => (x instanceof Error ? x.message : String(x))).join(' ').slice(0, 500) }); } catch { /* fil fermé */ } };
}
const crawl = startCrawl({ ...workerData, readRaw, netCheck });

let allCache = null, statsCache = null;
const API = {
  status: () => crawl.status(),
  reloadSettings: () => crawl.reloadSettings(),
  seen: k => crawl.seen(k),
  applyCounts: v => crawl.applyCounts(v),
  setStatsJobs: on => crawl.setStatsJobs(on),
  applyScores: r => crawl.applyScores(r),
  applyPending: c => crawl.applyPending(c),
  applyGuilds: l => crawl.applyGuilds(l),
  applyPop: v => crawl.applyPop(v),
  feed: since => ({ status: crawl.status(), events: crawl.feed(since) }),
  feedEvents: since => ({ events: crawl.feed(since) }),   // 15/12 : /admin/vigie sans status() complet (régions encore fraîches)
  search: (q, limit, rs) => crawl.search(q, limit, rs),
  rsinfo: r => crawl.rsinfo(r),
  rankList: o => crawl.rankList(o),
  guilds: o => crawl.guilds(o),
  guildSkills: o => crawl.guildSkills(o),
  wall: o => crawl.wall(o),
  weekSkill: o => crawl.weekSkill(o),
  quantiles: o => crawl.quantiles(o),
  compare: o => crawl.compare(o),
  scoreParts: k => crawl.scoreParts(k),
  pending: o => crawl.pending(o),
  movers: o => crawl.movers(o),
  marks: o => crawl.marks(o),
  meDash: keys => crawl.meDash(keys),
  ranks: k => crawl.ranksOf(k),
  guildFull: k => crawl.guildFull(k),
  char: k => crawl.char(k) ?? crawl.readNow(k),
  charLocal: k => crawl.char(k),
  guild: gkey => crawl.guild(gkey),
  rank: (r, pg, per) => crawl.rank(r, pg, per),
  lookup: (r, name) => crawl.lookup(r, name),
  lookupWhy: (r, name) => crawl.lookupWhy(r, name),
  charsBrief: keys => crawl.charsBrief(keys),   // 09/12 : lien streamer → guilde
  charsByNames: pairs => crawl.charsByNames(pairs),
  guildRoster: names => crawl.guildRoster(names),
  refresh: (k, owner) => crawl.refresh(k, owner),
  refreshStatus: k => crawl.refreshStatus(k),
  guildTop: (k, hidden, stat, only) => crawl.guildTop(k, hidden, stat, only),   // sans fil de lecture seulement
  guildPhoto: (k, owner, missing) => crawl.guildPhoto(k, owner, missing),   // 14/12 : photo de guilde (guild-photo.mjs)
  guildPhotoAuto: (k, owner, missing) => crawl.guildPhotoAuto(k, owner, missing),   // à l'ouverture de la page de guilde
  guildPhotoStatus: k => crawl.guildPhotoStatus(k),
  queueStatus: () => crawl.queueStatus(),
  queueControl: o => crawl.queueControl(o),
  manualCall: n => crawl.manualCall(n),
  retryNow: who => crawl.retryNow(who),   // 02/12 (soir) : bouton « réessayer maintenant » de l'admin
  // tout ce qui est lu, déjà compressé (mise à jour du site) : refait au plus toutes les 10 min
  allGz() {
    if (!allCache || Date.now() - allCache.at > 10 * 60e3) {
      const text = JSON.stringify({ at: new Date().toISOString(), status: crawl.status(), players: crawl.all() });
      allCache = { at: Date.now(), gz: gzipSync(text, { level: 9 }) };
    }
    return allCache.gz;
  },
  // statistiques de tout le serveur, par région et par type de royaume (jamais mélangés) : refaites au plus toutes les 30 min.
  // Sans type : celles de la région entière (ancien format, gardé pour l'admin actuelle).
  stats(r, rs) {
    if (!statsCache || Date.now() - statsCache.at > 30 * 60e3) {
      const all = crawl.all(), by = {};
      for (const x of REGIONS) {
        by[x] = { ...computeStats(all, x), known: crawl.known(x) };
        for (const t of RULESETS) {
          const part = all.filter(p => (p.region || 'eu') === x && p.rulesetId === t);
          if (part.length) by[x + '/' + t] = { ...computeStats(part, x), rs: t, known: null };
        }
      }
      statsCache = { at: Date.now(), by };
    }
    if (rs == null) return statsCache.by[r] ?? null;
    const t = crawl.pickRs(r, rs);
    return statsCache.by[r + '/' + t] ?? { rs: t, n: 0, empty: true };
  },
};

parentPort.on('message', async m => {
  if (m.type === 'readRaw:res' || m.type === 'netCheck:res') { const res = waiting.get(m.id); waiting.delete(m.id); res?.(m.data); return; }
  if (m.type !== 'call') return;
  try { crawl.mark?.('api:' + m.fn); const a = performance.now(), p = API[m.fn](...(m.args ?? [])); crawl.taskTime('api:' + m.fn, performance.now() - a); crawl.mark?.('api:' + m.fn + ' (finie)'); parentPort.postMessage({ type: 'res', id: m.id, r: await p }); }
  catch (err) { parentPort.postMessage({ type: 'res', id: m.id, err: err.message }); }
});
