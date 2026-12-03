// 03/12 (GO du user, format convenu avec DEV SITE) : /hs/ranks.gz, les 1 000 premiers de chaque classement, écrit en fichier par le
// fil des statistiques après chaque recalcul de 6 h (meta ranksAt), servi tel quel. Le build du site le découpe en pages statiques.
// { v, at, guildsAt, top, def: { eu, us }, rank: [{ r, rs, skill, total, rows }], guilds: [{ r, rs, m, total, rows }],
//   guildSkills: [{ r, rs, skill, top, min, total, rows }] } ; lignes identiques à /hs/rank, /hs/guilds, /hs/guilds?skill=,
// fiche p allégée (RANK_P). Écrit en flux compressé (jamais tout en mémoire), dans un fichier temporaire puis renommé.
import { createWriteStream, renameSync, rmSync } from 'node:fs';
import { createGzip } from 'node:zlib';
import { RULESETS, rankList, guildList, guildSkillList, rulesetCounts, GUILD_MODES } from './hs-index.mjs';
import { withScore } from './score-db.mjs';

export const RANKS_TOP = 1000;
export const RANKS_REGIONS = ['eu', 'us'];
// mêmes compétences que /hs/rank (SKILL_RE de hs-routes.mjs) ; jamais les estimées (~)
export const RANK_SKILL_RE = /^(score|total|level|defense|hk|kd|duels|hpk|pvprank|killingBlows|kills|quests|dungeons|flights|clog|ach|played|rsession|rday|rhour|rcombo|w[a-z0-9]{2,12}|p\d{2,4})$/;
// champs gardés de la fiche (liste de DEV SITE, 03/12)
const KEEP = ['key', 'region', 'slug', 'name', 'surname', 'classId', 'raceId', 'gender', 'faction', 'level', 'rulesetId', 'avatar', 'preview', 'complete',
  'total', 'max', 'parts', 'fetched', 'readAt', 'played', 'dropamineAt'];
const sub = (o, keys) => { if (!o || typeof o !== 'object') return undefined; const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = o[k]; return r; };
export function lightP(p) {
  if (!p) return p;
  const o = sub(p, KEEP);
  if (p.guild) o.guild = sub(p.guild, ['name', 'slug']);
  if (Array.isArray(p.professions)) o.professions = p.professions.map(x => sub(x, ['id', 'skill', 'max']));
  if (Array.isArray(p.weaponList)) o.weaponList = p.weaponList.map(x => sub(x, ['id', 'rank', 'est']));
  if (p.stats) o.stats = sub(p.stats, ['hk', 'pvpDeaths', 'duelsWon', 'duelsLost']);
  if (p.pvpArmory) o.pvpArmory = sub(p.pvpArmory, ['hk', 'rank']);
  if (p.dropamine) {
    const d = p.dropamine, x = {};
    if (d.collection) x.collection = sub(d.collection, ['x', 'y']);
    if (d.achievements) x.achievements = sub(d.achievements, ['n', 'total']);
    if (d.pvp) x.pvp = sub(d.pvp, ['honorWeek']);
    o.dropamine = x;
  }
  return o;
}
// 03/12 : le Score vient du fichier à part quand il est attaché (score-db.mjs) ; même ordre alphabétique qu'avant
export const rankSkills = (db, region, rs) => withScore(db, db.prepare("SELECT DISTINCT skill FROM sk WHERE region = ? AND rs = ? AND skill NOT LIKE '~%' ORDER BY skill").all(region, rs)
  .map(r => r.skill), () => !!db.prepare("SELECT 1 FROM sc.sk WHERE region = ? AND rs = ? AND skill = 'score' LIMIT 1").get(region, rs)).sort().filter(s => RANK_SKILL_RE.test(s));
const meta = (db, k) => { try { return db.prepare('SELECT v FROM meta WHERE k = ?').get(k)?.v ?? null; } catch { return null; } };

// écrit le fichier ; pause (setImmediate) entre deux classements pour laisser passer les messages du fil. Renvoie { at, bytes, lists, ms }.
export async function writeRanksGz(db, file, { top = RANKS_TOP, regions = RANKS_REGIONS, now = Date.now } = {}) {
  const t0 = now(), at = meta(db, 'ranksAt'), guildsAt = meta(db, 'guildsAt');
  const tmp = file + '.tmp', gz = createGzip({ level: 6 }), out = createWriteStream(tmp);
  const done = new Promise((res, rej) => { out.on('finish', res); out.on('error', rej); gz.on('error', rej); });
  gz.pipe(out);
  let bytes = 0, lists = 0;
  const put = async s => { bytes += s.length; if (!gz.write(s)) await new Promise(r => gz.once('drain', r)); };
  const pause = () => new Promise(r => setImmediate(r));
  try {
    const def = Object.fromEntries(regions.map(r => [r, rulesetCounts(db, r).def]));
    await put(`{"v":1,"at":${JSON.stringify(at)},"guildsAt":${JSON.stringify(guildsAt)},"top":${top},"def":${JSON.stringify(def)},"rank":[`);
    let first = true;
    for (const r of regions) for (const rs of RULESETS) for (const skill of rankSkills(db, r, rs)) {
      const l = rankList(db, { region: r, rs, skill, page: 1, per: top });
      const rows = l.rows.map(x => ({ ...x, p: lightP(x.p) }));
      await put((first ? '' : ',') + JSON.stringify({ r, rs, skill, total: l.total, rows })); first = false; lists++;
      await pause();
    }
    await put('],"guilds":['); first = true;
    for (const r of regions) for (const rs of RULESETS) for (const m of Object.keys(GUILD_MODES)) {
      const l = guildList(db, { region: r, rs, m, page: 1, per: top });
      await put((first ? '' : ',') + JSON.stringify({ r, rs, m, total: l.total, rows: l.rows })); first = false; lists++;
      await pause();
    }
    await put('],"guildSkills":['); first = true;
    for (const r of regions) for (const rs of RULESETS) for (const skill of rankSkills(db, r, rs)) {
      const l = guildSkillList(db, { region: r, rs, skill, page: 1, per: top });
      await put((first ? '' : ',') + JSON.stringify({ r, rs, skill, top: l.top, min: l.min, total: l.total, rows: l.rows })); first = false; lists++;
      await pause();
    }
    await put(']}');
    gz.end();
    await done;
    renameSync(tmp, file);
    return { at, bytes, lists, ms: now() - t0 };
  } catch (err) { gz.destroy(); out.destroy(); try { rmSync(tmp, { force: true }); } catch { /* rien */ } throw err; }
}
