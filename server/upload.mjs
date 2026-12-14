// Ligne d'export de l'addon (14/12 : sorti de server.mjs, commun à POST /upload et à l'appli, POST /client/upload).
import { createHash } from 'node:crypto';
import { applyClaim, keepSiteHunt, matchUpload, mergeCollection, mergeRaid, parseHiscoresLine } from './lib.mjs';

export const entryOf = (p, now = Date.now()) => ({ weapons: p.weapons, weaponList: p.weaponList, defense: p.defense, level: p.level,
  professions: p.professions, version: p.version, at: new Date(now).toISOString().slice(0, 10),
  ...(p.played ? { played: p.played } : {}), ...(p.lc ? { lc: p.lc } : {}), ...(p.equipped ? { equipped: p.equipped } : {}),
  ...Object.fromEntries(['collection', 'achievements', 'records', 'hunt', 'pvp', 'raid'].filter(k => p[k]).map(k => [k, p[k]])) });   // raid (02/12) : kills et butin déclarés (3.16.1)
// empreinte du contenu utile, sans l'heure d'export ni le jour : deux exports sans progrès sont la même ligne
export const lineHash = p => { const { at, ...e } = entryOf(p, 0); return createHash('sha256').update(JSON.stringify(e)).digest('base64url'); };
// → { error } ou { p, c } : ligne lue et personnage du compte
export function readLine(line, characters) {
  const p = parseHiscoresLine(line);   // 01/12 : 16 → 128 Ko (collection jusqu'à 10 000 objets)
  if (p.error) return { error: p.error };
  const c = matchUpload(p, characters);
  if (!c) return { error: 'not-yours' };
  if (c.level < 10) return { error: 'level' };
  return { p, c };
}
// 01/12 (deux PC) : la collection s'additionne à celle du site, jamais de retrait ; la chasse reste remplacée
export function mergeEntry(uploads, key, entry) {
  const old = uploads[key], e = keepSiteHunt(entry, old), col = mergeCollection(e.collection, old?.collection), raid = mergeRaid(e.raid, old?.raid);
  return { registry: { ...uploads, [key]: { ...e, ...(col ? { collection: col } : {}), ...(raid ? { raid } : {}) } }, changed: true };
}
// POST /upload du site : inscription, ligne, journal, mise à jour du site → { error } ou { key, weapons, count }
// guard (upload-queue.mjs) : reprend d'abord ce que l'appli a envoyé et qui attend encore pour ce personnage
export function makeUploadLine({ updateRegistry, updateUploads, log, refreshSite, guard = (keys, mode, fn) => fn(u => u), noel = null }) {
  return async function uploadLine(line, { characters, owner, battletag }) {
    const read = readLine(line, characters); if (read.error) return { error: read.error };
    const { p, c } = read;
    await guard([c.key], 'line', async absorb => {
      await updateRegistry(reg => applyClaim(reg, [c.key], owner, characters), `Hiscores: register ${c.key} (Battle.net)`);
      await updateUploads(u => mergeEntry(absorb(u, c.key), c.key, entryOf(p)), `Hiscores: Dropamine line for ${c.key}`);
    });
    noel?.take(c, p);
    log('upload', battletag, c.key);
    refreshSite();
    return { key: c.key, weapons: p.weapons, count: p.weaponList.length };
  };
}
