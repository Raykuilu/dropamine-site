// Regroupement (14/12) : les lignes en attente de l'appli → un commit registry.json et un commit uploads.json au plus, seulement s'il y a
// du neuf. [skip ci] : la publication est demandée une seule fois, à la fin, par le serveur. rows() et clean() relisent la base à chaque essai.
import { mergeEntry } from './upload.mjs';

// inscrit ceux qui ne le sont pas ; un personnage retiré du site n'est jamais réinscrit (une seule copie du registre, pas une par compte)
export function claimRows(registry, rows) {
  const low = k => String(k).toLowerCase(), known = new Set((registry.characters ?? []).map(low)), out = new Set((registry.optout ?? []).map(low));
  const characters = [...(registry.characters ?? [])], owners = { ...(registry.owners ?? {}) }, accepted = new Set(), refused = [];
  let changed = false;
  for (const { key, owner, seq } of rows) {
    if (out.has(key)) { refused.push({ key, seq }); continue; }
    accepted.add(key);
    if (!known.has(key)) { characters.push(key); known.add(key); changed = true; }
    if (owners[key] !== owner) { owners[key] = owner; changed = true; }
  }
  return { registry: changed ? { ...registry, characters, owners } : registry, changed, accepted, refused, out };
}
// uploads est modifié sur place : relu de GitHub à chaque essai, jamais partagé (sinon une copie de toutes les fiches par ligne)
export function mergeRows(uploads, rows, accepted, clean = []) {
  let changed = false; const done = [];
  for (const { key, entry, seq } of rows) {
    if (!accepted.has(key)) continue;   // arrivé pendant le regroupement : le prochain s'en charge
    const prev = uploads[key], next = mergeEntry(prev ? { [key]: prev } : {}, key, JSON.parse(entry)).registry[key];
    if (JSON.stringify(prev) !== JSON.stringify(next)) { uploads[key] = next; changed = true; }
    done.push({ key, seq });
  }
  for (const k of clean) if (Object.hasOwn(uploads, k)) { delete uploads[k]; changed = true; }
  return { registry: uploads, changed, done };
}
export async function flushUploads({ files, rows, clean = () => [] }) {
  let registry = false;
  try {
    const n = rows().length;
    const reg = await files.updateFile('data/registry.json', undefined, r => claimRows(r, rows()), 'Hiscores: register characters (Dropamine Client) [skip ci]');
    registry = reg.changed; let cleaned = [];
    const up = await files.updateFile('data/uploads.json', {}, u => mergeRows(u, rows(), reg.accepted, cleaned = clean()), `Hiscores: ${n} Dropamine Client line${n === 1 ? '' : 's'} [skip ci]`);
    return { registry, uploads: up.changed, done: up.done, refused: reg.refused, cleaned, optout: [...reg.out] };
  } catch (err) { err.registry = registry; throw err; }
}
