// api.dropamine.app — fonctions pures (testées sans réseau).
import { createCipheriv, createDecipheriv, randomBytes as rnd } from 'node:crypto';
import { setDefaultResultOrder, getDefaultResultOrder } from 'node:dns';
import { setDefaultAutoSelectFamily, getDefaultAutoSelectFamily } from 'node:net';
import { parseNl } from './noel.mjs';
import { checkTwitchSettings } from './twitch-live.mjs';
import { checkClientSettings } from './client-config.mjs';
import { statSync, readFileSync as readFileSyncFs, promises as fsp } from 'node:fs';

// Chiffrement (AES-256-GCM) des données sensibles gardées dans le dépôt public : seul le serveur a la clé.
// Un aléa neuf à chaque chiffrement : deux fois la même valeur ne donnent jamais le même texte (aucun lien visible).
export function sealSecret(key, text) {
  const iv = rnd(12), c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
export function openSecret(key, sealed) {
  try {
    const b = Buffer.from(String(sealed).slice(3), 'base64url'), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return null; }
}
// registre public : les comptes Battle.net (empreintes « bnet: ») sont chiffrés un par un dans ownersEnc ;
// les auteurs GitHub (inscription par ticket, déjà publics sur le ticket) restent dans owners
export function openRegistry(key, data) {
  if (!data) return data;
  const owners = { ...(data.owners ?? {}) };
  for (const [k, v] of Object.entries(data.ownersEnc ?? {})) { const o = openSecret(key, v); if (o) owners[k] = o; }
  const { ownersEnc, ...rest } = data;
  return { ...rest, owners, _enc: ownersEnc ?? {} };
}
export function sealRegistry(key, data) {
  if (!data) return data;
  const { _enc = {}, owners = {}, ownersEnc: _, ...rest } = data, plain = {}, enc = {};
  for (const [k, v] of Object.entries(owners)) {
    if (String(v).startsWith('bnet:')) enc[k] = _enc[k] && openSecret(key, _enc[k]) === v ? _enc[k] : sealSecret(key, v);   // inchangé : même texte (pas de commit inutile)
    else plain[k] = v;
  }
  return { ...rest, owners: plain, ownersEnc: enc };
}

// Lien d'un personnage dans la réponse /profile/user/wow → identifiant « région/slug »
//   Forever (sans royaume) : …/profile/wow/character/ray-kuilu?namespace=profile-forever-eu
//   au cas où un royaume apparaîtrait : …/profile/wow/character/{royaume}/{nom} → on garde le nom
export function slugFromHref(href) {
  try {
    const u = new URL(href);
    const parts = u.pathname.split('/').filter(Boolean);
    const i = parts.indexOf('character');
    if (i < 0) return null;
    const rest = parts.slice(i + 1).map(decodeURIComponent);
    if (rest.length === 1) return rest[0].toLowerCase();
    if (rest.length === 2) return rest[1].toLowerCase();
    return null;
  } catch { return null; }
}

// Réponse /profile/user/wow (une région) → personnages Forever du compte
export function charactersFromAccount(json, region) {
  const out = [];
  for (const acc of json?.wow_accounts ?? []) {
    for (const c of acc.characters ?? []) {
      const slug = c.slug ?? slugFromHref(c.character?.href ?? c.key?.href ?? '');
      if (!slug || !slug.includes('-')) continue;
      out.push({
        key: `${region}/${slug}`, region, slug,
        name: c.name ?? null, surname: c.surname ?? null, level: c.level ?? 0,
        classId: c.playable_class?.id ?? null, raceId: c.playable_race?.id ?? null,
        faction: c.faction?.type ?? null,
      });
    }
  }
  return out;
}

// Inscrire / retirer dans le registre (data/registry.json). Renvoie { registry, changed, done, refused }.
export function applyClaim(registry, keys, owner, allowed) {
  const reg = { ...registry, characters: [...(registry.characters ?? [])], owners: { ...(registry.owners ?? {}) } };
  const known = new Set(reg.characters.map(k => String(k).toLowerCase()));
  const done = [], refused = [];
  for (const key of keys) {
    const c = allowed.get(key);
    if (!c) { refused.push({ key, why: 'not-yours' }); continue; }
    if (c.level < 10) { refused.push({ key, why: 'level' }); continue; }
    if (!known.has(key)) { reg.characters.push(key); known.add(key); }
    reg.owners[key] = owner;
    if (reg.optout) reg.optout = reg.optout.filter(k => k !== key);
    done.push(key);
  }
  return { registry: reg, changed: done.length > 0, done, refused };
}
// Retirer = ne plus afficher du tout : désinscrit, et ajouté à optout (pour l'aperçu de guilde)
export function applyRelease(registry, keys, allowed) {
  const reg = { ...registry, characters: [...(registry.characters ?? [])], owners: { ...(registry.owners ?? {}) }, optout: [...(registry.optout ?? [])] };
  const done = [], refused = [];
  for (const key of keys) {
    if (!allowed.has(key)) { refused.push({ key, why: 'not-yours' }); continue; }   // seul le compte Battle.net du personnage peut le retirer
    const before = reg.characters.length, wasOut = reg.optout.includes(key);
    reg.characters = reg.characters.filter(k => String(k).toLowerCase() !== key);
    delete reg.owners[key];
    if (!wasOut) reg.optout.push(key);
    if (reg.characters.length !== before || !wasOut) done.push(key);
  }
  return { registry: reg, changed: done.length > 0, done, refused };
}

// Petits outils : cookies, identifiants valides
export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export const validKey = k => typeof k === 'string' && /^(eu|us|tw)\/[\p{L}\p{N}]+(-[\p{L}\p{N}]+)+$/u.test(k) && k.length <= 80;

// ---------------------------------------------------------------- ligne « /drop hiscores » (Dropamine 3.11+)
// DROPAMINE-HS1:n=Ray;l=36;r=eu;g=Everybody Knows;d=177;ws=278;w=136=176,54=102;p=393=223,129=208;v=3.11.0;t=…;c=xxxxxxxx
export const HS_PREFIX = 'DROPAMINE-HS1:';
// Dropamine 3.13+ : une seule famille de codes « DROP:<type><version>: » ; même contenu, même somme de contrôle
export const HS_PREFIXES = ['DROP:HS2:', HS_PREFIX];
export function hsChecksum(body) {          // même calcul que Hiscores.lua (octets UTF-8, modulo 2^32)
  let h = 5381;
  for (const b of Buffer.from(body, 'utf8')) h = (h * 33 + b) % 4294967296;
  return h.toString(16).padStart(8, '0');
}
const pairs = s => String(s ?? '').split(',').filter(Boolean).map(x => x.split('=')).filter(x => x.length === 2 && /^\d+$/.test(x[1]))
  .map(([id, rank]) => ({ id: /^\d+$/.test(id) ? +id : id, rank: +rank }));
// 3.11.1 : groupes facultatifs (chacun absent si décoché dans l'addon). Valeurs bornées, textes courts.
const num = (v, max = 1e9) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };
const txt = (v, max = 48) => String(v ?? '').replace(/[^\p{L}\p{N} '\-\[\]()]/gu, '').trim().slice(0, max);

// Scout : outil privé de l'administrateur (addon non publié). Ligne DROP:SCOUT1:r=eu;t=…;p=nom~niveau~classe~guilde~source~jour~donjon,…
// « nom » = « Prénom Nom » (Forever) : c'est ce que l'armurerie connaît. Sources : g groupe, u guilde, w /who, x croisé.
export const SCOUT_KEEP_DAYS = 30, SCOUT_MAX = 5000;
const SCOUT_RANK = { g: 4, u: 3, w: 2, x: 1 };
export const scoutSlug = name => String(name ?? '').toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
export function parseScoutLine(line) {
  const m = String(line ?? '').trim().match(/^DROP:SCOUT1:([\s\S]+)$/);
  if (!m) return { error: 'format' };
  const f = {};
  for (const part of m[1].split(';')) { const i = part.indexOf('='); if (i > 0) f[part.slice(0, i)] = part.slice(i + 1); }
  if (!['eu', 'us', 'tw'].includes(f.r)) return { error: 'region' };
  const players = String(f.p ?? '').split(',').slice(0, SCOUT_MAX).map(p => {
    const [name, l, c, g, s, d, dun] = p.split('~'), n = txt(name, 48);
    if (!n || !n.includes(' ')) return null;   // prénom seul (ancienne version de Scout) : introuvable dans l'armurerie
    return { name: n, level: num(l, 100) ?? 0, cls: String(c ?? '').replace(/[^A-Z]/g, '').slice(0, 12), guild: txt(g, 48),
      src: SCOUT_RANK[s] ? s : 'x', day: num(d, 1e6), dun: txt(dun, 60) };
  }).filter(Boolean);
  return { region: f.r, players };
}
// Admin : réglages du remplissage (data/settings.json) et guildes suivies (data/guilds.json)
export const SETTINGS_RANGE = { newPerRun: [0, 500], maxPreviews: [0, 50000], crawlRate: [0, 9], autoResume: [0, 1], resumeRate: [0, 9], relay: [0, 1], discoveryRate: [0, 3], dayCap: [0, 720000], directFallback: [0, 1], statsCompute: [0, 1], scoreDb: [0, 1],
  // 02/12 (file unique) : scheduler 0/1 ; parts de p1, p2, p3 en % ; tailles maximales ; « Rafraîchir » : par adresse et par jour, délai par personnage (h)
  scheduler: [0, 1], queueP1: [1, 100], queueP2: [1, 100], queueP3: [1, 100], queueMaxP1: [10, 10000], queueMaxP2: [100, 50000], queueMaxP3: [50, 5000], refreshIpDay: [1, 500], refreshHours: [1, 168], raidWatchDay: [0, 200000], dataZ: [0, 1], walWorker: [0, 1], writeDiff: [0, 1], exportHours: [1, 6], clientOn: [0, 1], clientPause: [0, 1], clientEvery: [10, 1440], clientVisible: [5, 1440], clientFlush: [10, 1440], guildPhoto: [0, 1],
  guildPhotoAuto: [0, 50000], guildPhotoAutoIp: [1, 1000],
  noelGifts: [0, 1], wclMeasure: [0, 1], wclDps: [0, 1], wclBacklog: [0, 1] };   // 16/12 : wclBacklog = 1 → lecture de la liste d'attente WCL (absent = arrêtée)   // 16/12 : wclDps = 0 → lecteur du classement DPS arrêté (absent = en marche)   // 16/12 : wclMeasure = 0 → la mesure unique du prix des classements WCL ne se fait jamais (absent = une fois)   // photo de guilde automatique : appels par jour pour tous (0 = coupée), guildes par adresse et par jour   // 14/12 : clientOn = routes /client/* du Dropamine Client (0 = fermées, défaut)   // 10/12 : exportHours = reconstruction de /hs/all.gz toutes les N h (2 par défaut)   // 09/12 : walWorker = recopie du WAL par un fil à part (1) ou par le fil du relevé (0, défaut) ; writeDiff = écritures du relevé par différence (1, défaut) ou ancien chemin (0) ; les deux réglables à chaud   // dataZ (03/12) : fiches écrites compressées (zdata.mjs), 0 par défaut   // statsCompute (30/11) : calculs lourds dans le fil des statistiques (1, défaut) ou dans le relevé (0)   // directFallback (30/11) : secours en sortie directe si le relais est injoignable (1 par défaut, 0 = coupé)   // crawlRate : appels Blizzard / s du relevé serveur (0 = arrêté) ; autoResume : reprise seule après la pause (1 par défaut, 0 = coupée) ; resumeRate : rythme visé par la reprise (0 = le dernier rythme non nul) ; relay : appels Blizzard par le relais (1) ou en direct (0, défaut) ; discoveryRate : voie découverte du relevé, appels / s (2 par défaut, 0 = coupée) ; dayCap : plafond d'appels par jour UTC (600 000 par défaut et au plus)
export function applySettings(cur, body) {
  const out = { ...(cur ?? {}) };
  for (const [k, [lo, hi]] of Object.entries(SETTINGS_RANGE)) {
    if (body?.[k] == null || body[k] === '') continue;
    const n = Number(body[k]);
    if (!Number.isInteger(n) || n < lo || n > hi) return { error: k };
    out[k] = n;
  }
  // 30/11 (Hardcore) : listes de styles de jeu, réglables sans déploiement (rulesets = classés, hcRulesets = Hardcore)
  for (const k of ['rulesets', 'hcRulesets']) {
    if (body?.[k] == null) continue;
    const v = body[k];
    if (!Array.isArray(v) || v.length > 20 || v.some(n => !Number.isInteger(n) || n <= 0 || n >= 10000) || (k === 'rulesets' && !v.length)) return { error: k };
    out[k] = [...new Set(v)];
  }
  // 08/12 (lives Twitch) : twitchLogins (liste de logins) et twitchGuilds (login → guilde), voir twitch-live.mjs
  const tw = checkTwitchSettings(body);
  if (tw.error) return { error: tw.error };
  Object.assign(out, tw.value);
  // 14/12 (Dropamine Client) : versions, lien et message de /client/config
  const cl = checkClientSettings(body);
  if (cl.error) return { error: cl.error };
  Object.assign(out, cl.value);
  return { registry: out, changed: JSON.stringify(out) !== JSON.stringify(cur ?? {}) };
}
// Vidage automatique de la file : le serveur relance la mise à jour toutes les heures tant qu'il reste
// des personnages en attente (GitHub saute la plupart de ses lancements à heure fixe).
// queue = data/queue.json, settings = data/settings.json, lastRun = dernier lancement { at, done }.
export const AUTO_RUN_GAP = 55 * 60e3;
export function queueDue(queue, settings, lastRun, now = Date.now()) {
  if (lastRun && !lastRun.done) return false;                                   // une mise à jour tourne déjà
  if (lastRun && now - lastRun.at < AUTO_RUN_GAP) return false;                 // une par heure au plus
  if (queue?.runs?.[0]?.mode && queue.runs[0].mode !== 'off') return true;    // relevé serveur : on publie ses progrès chaque heure
  if (!Object.keys(queue?.players ?? {}).length) return false;                  // file vide
  if ((settings?.newPerRun ?? 1) === 0) return false;                           // remplissage coupé dans l'admin
  const last = queue?.runs?.[0], cap = settings?.maxPreviews ?? 3000;
  if (last && last.kept + last.fresh >= cap) return false;                      // plafond d'aperçus atteint
  return true;
}
export function applyGuildFollow(data, key, follow) {
  key = String(key ?? '').toLowerCase().trim();
  if (!/^(eu|us|tw)\/[\p{L}\p{N}-]{2,60}$/u.test(key)) return { error: 'guild' };
  const list = [...new Set((data?.guilds ?? []).map(g => String(g).toLowerCase()))];
  const has = list.includes(key);
  if (follow === has) return { registry: data, changed: false };
  const guilds = follow ? [...list, key] : list.filter(g => g !== key);
  return { registry: { ...(data ?? {}), guilds }, changed: true };
}
export function applyScout(data, region, players, now = Date.now()) {
  const day = Math.floor(now / 864e5), cut = day - SCOUT_KEEP_DAYS;
  const list = { ...(data?.players ?? {}) };
  let added = 0;
  for (const p of players) {
    const slug = scoutSlug(p.name);
    if (!slug.includes('-')) continue;
    const key = `${region}/${slug}`, cur = list[key];
    if (!cur) added++;
    list[key] = {
      l: Math.max(p.level || 0, cur?.l ?? 0),
      ...((p.cls || cur?.c) ? { c: p.cls || cur.c } : {}),
      ...((p.guild || cur?.g) ? { g: p.guild || cur.g } : {}),
      s: (SCOUT_RANK[p.src] ?? 0) >= (SCOUT_RANK[cur?.s] ?? 0) ? p.src : cur.s,
      d: Math.max(Math.min(day, p.day ?? day), cur?.d ?? 0),
      ...((p.dun || cur?.dun) ? { dun: p.dun || cur.dun } : {}),
    };
  }
  for (const [k, v] of Object.entries(list)) if ((v.d ?? 0) < cut) delete list[k];   // règle Blizzard : 30 jours au plus
  const out = { _comment: 'Joueurs repérés en jeu par l\'administrateur (Dropamine Scout) : montrés en aperçu (niveau 10+), oubliés après 30 jours sans être revus.', players: list };
  return { registry: out, changed: JSON.stringify(out) !== JSON.stringify(data), added, total: Object.keys(list).length };
}
const tilde = v => String(v ?? '').split('~');
export function extras(f) {
  const o = {};
  if (f.ct) {                                   // collection log : total et donjons commencés
    const [x, y] = tilde(f.ct).map(v => num(v, 1e5));
    if (x != null && y && x <= y) {
      const dungeons = String(f.cl ?? '').split(',').filter(Boolean).slice(0, 80).map(p => {
        const [name, a, b] = tilde(p); return { name: txt(name), x: num(a, 1e4), y: num(b, 1e4) };
      }).filter(d => d.name && d.x != null && d.y && d.x <= d.y);
      // objets obtenus (Dropamine 3.11.1+) : identifiants en base 36 séparés par des points, COLLECTION_MAX_ITEMS au plus (01/12 : 3 000 → 10 000)
      const items = [...new Set(String(f.ci ?? '').split('.').filter(v => /^[0-9a-z]{1,6}$/.test(v)).map(v => parseInt(v, 36)))]
        .filter(id => id > 0 && id < 1e7).slice(0, COLLECTION_MAX_ITEMS).sort((a, b) => a - b);
      o.collection = { x, y, dungeons, ...(items.length ? { items } : {}) };
    }
  }
  if (f.ac) {                                   // succès Dropamine
    const [n, total, ids] = tilde(f.ac);
    if (num(n, 999) != null && num(total, 999) && +n <= +total)
      o.achievements = { n: +n, total: +total, ids: String(ids ?? '').split('.').map(x => x.replace(/[^\w]/g, '').slice(0, 24)).filter(Boolean).slice(0, 200) };
  }
  if (f.rc) {                                   // records Dropamine
    const v = tilde(f.rc).map(x => num(x));
    if (v.length >= 7 && v.slice(0, 7).every(x => x != null)) {
      const [bestSession, bestHour, bestDay, longestCombo, sessions, goalsHit, playtime] = v;
      o.records = { bestSession, bestHour, bestDay, longestCombo, sessions, goalsHit, playtime };
    }
  }
  if (f.hu) {                                   // chasse : objets recherchés
    // Dropamine 3.12.0+ : numéro~essais~drops (codes seuls, le site met le nom) ; avant : numéro~nom~essais~drops
    const hunt = String(f.hu).split(',').slice(0, 20).map(p => {
      const v = tilde(p), [id, name, tries, drops] = v.length === 3 ? [v[0], '', v[1], v[2]] : v;
      return { id: num(id, 1e7), name: txt(name), tries: num(tries, 1e6), drops: num(drops, 1e4) };
    }).filter(h => h.id && h.tries != null && h.drops != null);
    if (hunt.length) o.hunt = hunt;
  }
  // raids (Dropamine 3.16.1, 02/12) : kills et butin déclarés par l'addon (à recouper avec l'armurerie : « déclaré » sinon)
  //   rk = encounterID~difficulté~heure~taille~guilde (heure : secondes Unix UTC ; guilde vide = celle de g=)
  //   rl = itemID~encounterID~heure (butin rare ou mieux reçu en raid ; encounterID 0 = inconnu)
  const minT = Date.parse('2026-01-01T00:00:00Z') / 1000, maxT = () => Math.floor(Date.now() / 1000) + 86400;   // heures plausibles seulement
  if (f.rk) {
    const kills = String(f.rk).split(',').slice(0, RAID_MAX).map(p => {
      const [e, d, t, n, g] = tilde(p);
      return { e: num(e, 1e6), d: num(d, 1000) ?? 0, t: num(t, 4e9), n: num(n, 80), ...(txt(g) ? { g: txt(g) } : {}) };
    }).filter(k => k.e && k.t && k.t >= minT && k.t <= maxT());
    const loot = String(f.rl ?? '').split(',').filter(Boolean).slice(0, RAID_MAX).map(p => {
      const [i, e, t] = tilde(p);
      return { i: num(i, 1e7), e: num(e, 1e6) ?? 0, t: num(t, 4e9) };
    }).filter(x => x.i && x.t && x.t >= minT && x.t <= maxT());
    if (kills.length || loot.length) o.raid = { kills, loot };
  } else if (f.rl) {
    const loot = String(f.rl).split(',').slice(0, RAID_MAX).map(p => { const [i, e, t] = tilde(p); return { i: num(i, 1e7), e: num(e, 1e6) ?? 0, t: num(t, 4e9) }; })
      .filter(x => x.i && x.t && x.t >= minT && x.t <= maxT());
    if (loot.length) o.raid = { kills: [], loot };
  }
  if (f.pv) {                                   // JcJ : ce que l'armurerie n'a pas
    const v = tilde(f.pv).map(x => num(x));
    if (v.length >= 5 && v.slice(0, 5).every(x => x != null)) {
      const [hkWeek, honorWeek, honor, dkLife, highest, hkToday = 0, honorToday = 0] = v;
      o.pvp = { hkWeek, honorWeek, honor, dkLife, highest, hkToday: hkToday ?? 0, honorToday: honorToday ?? 0 };
    }
  }
  return o;
}
export function parseHiscoresLine(raw) {
  const s = String(raw ?? '').trim().replace(/\s*\n[\s\S]*$/, '');
  const pre = HS_PREFIXES.find(x => s.startsWith(x));
  if (!pre) return { error: 'format' };
  const m = s.slice(pre.length).match(/^(.*);c=([0-9a-f]{8})$/);
  if (!m) return { error: 'format' };
  if (hsChecksum(m[1]) !== m[2]) return { error: 'checksum' };
  const f = {};
  for (const part of m[1].split(';')) { const i = part.indexOf('='); if (i > 0) f[part.slice(0, i)] = part.slice(i + 1); }
  const level = +f.l, weapons = pairs(f.w);
  if (!f.n || !(level >= 1 && level <= 60) || !['eu', 'us', 'tw', 'kr', 'cn'].includes(f.r)) return { error: 'format' };
  if (weapons.some(w => w.rank > 5 * level)) return { error: 'values' };
  return { name: f.n, level, region: f.r, guild: f.g || null, defense: +f.d || 0,
    weapons: weapons.reduce((a, w) => a + w.rank, 0), weaponList: weapons, professions: pairs(f.p), version: f.v || null, time: +f.t || 0,
    // /played (Dropamine 3.11.1+, facultatif) : secondes, plafonné à 10 ans
    played: /^\d+$/.test(f.tp ?? '') && +f.tp > 0 && +f.tp < 315360000 ? +f.tp : null,
    // Dropamine 3.13+ : langue du client (frFR, enUS…) : les noms des objets propres à Forever arrivent dans cette langue
    lc: /^[a-z]{2}[A-Z]{2}$/.test(f.lc ?? '') ? f.lc : null,
    // Dropamine 3.16.5+ : mêlée comptée par l'addon (eq=maces2h ; canne à pêche en main : dernière mêlée portée avant la canne)
    equipped: /^[a-z0-9]{2,16}$/.test(f.eq ?? '') ? [f.eq] : null,
    noel: parseNl(f.nl),   // 14/12 : cadeaux de Noël (noel.mjs), jamais écrits avec la ligne sur GitHub
    ...extras(f) };
}
// À quel personnage du compte connecté appartient la ligne ? (même région, même prénom ; niveau pour départager)
export function matchUpload(parsed, characters) {
  const same = [...characters.values()].filter(c => c.region === parsed.region && String(c.name ?? '').toLowerCase() === parsed.name.toLowerCase());
  if (same.length === 1) return same[0];
  const byLevel = same.filter(c => c.level === parsed.level);
  return byLevel.length === 1 ? byLevel[0] : null;
}

// ---------------------------------------------------------------- runs de donjon (data/runs.json)
// { runs: [{ id, dungeon, at (ISO), note, by (clé du créateur), owner (compte), created, members: [{ key, role, owner }] }] }
export const RUN_ROLES = ['tank', 'heal', 'dps'];
const RUN_KEEP_MS = 3 * 3600e3;                       // un run reste visible 3 h après son heure
export function pruneRuns(data, now = Date.now()) {
  const runs = (data?.runs ?? []).filter(r => Date.parse(r.at) + RUN_KEEP_MS > now);
  return { runs, changed: runs.length !== (data?.runs ?? []).length };
}
export function publicRuns(data, now = Date.now()) {   // ce que le site affiche : sans les comptes
  return pruneRuns(data, now).runs.map(({ owner, members, ...r }) => ({ ...r, members: members.map(({ owner: _, ...m }) => m) }))
    .sort((a, b) => a.at.localeCompare(b.at));
}
const cleanNote = s => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 140);
export function applyRunCreate(data, input, owner, characters, dungeons, now = Date.now()) {
  const { runs } = pruneRuns(data, now);
  const key = String(input.key ?? '').toLowerCase(), c = characters.get(key);
  if (!c) return { error: 'not-yours' };
  if (!dungeons.has(String(input.dungeon))) return { error: 'dungeon' };
  const at = Date.parse(input.at);
  if (!Number.isFinite(at) || at < now - 15 * 60e3 || at > now + 30 * 864e5) return { error: 'date' };
  if (runs.filter(r => r.owner === owner).length >= 5) return { error: 'too-many' };
  if (runs.length >= 1000) return { error: 'full' };
  const role = RUN_ROLES.includes(input.role) ? input.role : 'dps';
  const run = { id: Math.floor(now).toString(36) + Math.random().toString(36).slice(2, 6), dungeon: String(input.dungeon), at: new Date(at).toISOString(),
    note: cleanNote(input.note), by: key, owner, created: new Date(now).toISOString(), members: [{ key, role, owner }] };
  return { registry: { runs: [...runs, run] }, changed: true, run };
}
export function applyRunJoin(data, input, owner, characters, now = Date.now()) {
  const { runs } = pruneRuns(data, now);
  const key = String(input.key ?? '').toLowerCase();
  if (!characters.get(key)) return { error: 'not-yours' };
  const run = runs.find(r => r.id === input.id);
  if (!run) return { error: 'gone' };
  if (run.members.some(m => m.owner === owner && m.key !== key)) return { error: 'already' };   // un personnage par compte
  const role = RUN_ROLES.includes(input.role) ? input.role : 'dps';
  const members = run.members.filter(m => m.key !== key);
  if (members.length >= 40) return { error: 'full' };
  const upd = { ...run, members: [...members, { key, role, owner }] };
  return { registry: { runs: runs.map(r => r === run ? upd : r) }, changed: true, run: upd };
}
export function applyRunLeave(data, input, owner, now = Date.now()) {
  const { runs } = pruneRuns(data, now);
  const run = runs.find(r => r.id === input.id);
  if (!run) return { error: 'gone' };
  if (run.owner === owner) return { registry: { runs: runs.filter(r => r !== run) }, changed: true, cancelled: true };   // le créateur annule
  const members = run.members.filter(m => m.owner !== owner);
  if (members.length === run.members.length) return { registry: { runs }, changed: false };
  return { registry: { runs: runs.map(r => r === run ? { ...run, members } : r) }, changed: true };
}
// l'organisateur modifie la date, l'heure, la note ou le donjon ; un inscrit change son rôle avec /runs/join (même personnage)
export function applyRunEdit(data, input, owner, dungeons, now = Date.now()) {
  const { runs } = pruneRuns(data, now);
  const run = runs.find(r => r.id === input.id);
  if (!run) return { error: 'gone' };
  if (run.owner !== owner) return { error: 'not-yours' };
  const upd = { ...run };
  if (input.at != null) {
    const at = Date.parse(input.at);
    if (!Number.isFinite(at) || at < now - 15 * 60e3 || at > now + 30 * 864e5) return { error: 'date' };
    upd.at = new Date(at).toISOString();
  }
  if (input.note != null) upd.note = cleanNote(input.note);
  if (input.dungeon != null) { if (!dungeons.has(String(input.dungeon))) return { error: 'dungeon' }; upd.dungeon = String(input.dungeon); }
  upd.edited = new Date(now).toISOString();
  return { registry: { runs: runs.map(r => r === run ? upd : r) }, changed: true, run: upd };
}

// ---------------------------------------------------------------- liste d'objets recherchés modifiée sur le site (data/uploads.json)
// Le joueur coche ou retire des objets sur sa fiche : la liste est enregistrée tout de suite (huntSite = date) et visible des autres.
// Les essais et les drops déjà comptés par l'addon sont gardés ; une nouvelle ligne /drop hiscores avec sa chasse remplace tout (le jeu reste maître).
export const HUNT_MAX = 20;
export function applyHuntEdit(uploads, key, items, today = new Date().toISOString().slice(0, 10)) {
  if (!Array.isArray(items)) return { error: 'items' };
  const seen = new Set(), clean = [];
  for (const x of items) {
    const id = num(x?.id, 1e7), name = txt(x?.name, 80);
    if (!id || seen.has(id)) continue;
    seen.add(id); clean.push({ id, name });
  }
  if (clean.length > HUNT_MAX) return { error: 'full' };
  const cur = uploads[key] ?? {}, prev = new Map((cur.hunt ?? []).map(h => [h.id, h]));
  const hunt = clean.map(({ id, name }) => prev.get(id) ?? { id, name: name || '#' + id, tries: 0, drops: 0 });
  const entry = { ...cur, hunt, huntSite: today };
  if (!hunt.length) delete entry.hunt;
  const changed = JSON.stringify(cur.hunt ?? []) !== JSON.stringify(hunt) || cur.huntSite !== today;
  return { registry: { ...uploads, [key]: entry }, changed, hunt };
}
// nouvelle ligne du jeu sans chasse (case décochée) : la liste faite sur le site reste
export function keepSiteHunt(entry, prev) {
  if (entry.hunt || !prev?.huntSite || !prev.hunt) return entry;
  return { ...entry, hunt: prev.hunt, huntSite: prev.huntSite };
}

// Connexion Battle.net des visiteurs : une seule adresse, oauth.battle.net (29/11, décision du user). Plus de repli vers les
// anciennes adresses régionales quand Blizzard refuse le serveur : ce serait contourner son blocage. Un refus (403) ou un
// Retour de la connexion Battle.net (29/11) : l'origine du login est mémorisée (liste fermée, pas de redirection ouverte) :
// 'admin' (api.dropamine.app/admin, ?to=admin ou ?return=admin) ou le site. Échec ou refus : retour à cette origine.
export const loginOrigin = params => (params?.get?.('to') === 'admin' || params?.get?.('return') === 'admin') ? 'admin' : '';
// 30/11 (bug du user : connexion du site renvoyée sur /admin pendant un redémarrage) : l'origine voyage DANS le state OAuth scellé,
// que Battle.net renvoie tel quel, et plus dans un cookie commun (dto) qu'une autre connexion lancée entre-temps écrasait.
// state = seal("<nonce>:<origine>") ; le cookie dstate garde les LOGIN_NONCES dernières nonces (connexions croisées : chacune passe).
export const LOGIN_NONCES = 4;
export const loginState = (nonce, to, seal) => seal(`${nonce}:${to === 'admin' ? 'admin' : 'site'}`);
// origine lue dans le state renvoyé : '' (site) par défaut, même illisible ou falsifié → une erreur s'affiche sur le site, jamais sur /admin
export function loginStateRead(param, unseal) {
  const v = typeof param === 'string' && param.length < 300 ? unseal(param) : null;
  const m = /^([A-Za-z0-9_-]{16,64}):(site|admin)$/.exec(v ?? '');
  return m ? { nonce: m[1], to: m[2] === 'admin' ? 'admin' : '' } : { nonce: null, to: '' };
}
// cookie dstate : liste scellée des dernières nonces (JSON) ; nonces = lecture, add = ajout (les plus récentes gardées)
export function loginNonces(cookieVal, unseal) {
  try { const a = JSON.parse(unseal(cookieVal ?? '') ?? '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string').slice(-LOGIN_NONCES) : []; } catch { return []; }
}
export const loginNoncesAdd = (list, nonce) => [...list.filter(x => x !== nonce), nonce].slice(-LOGIN_NONCES);
// outcome : 'ok' | 'error' | 'blocked' (Battle.net injoignable) ; admin : la session ouverte est-elle admin ; waitMin : attente annoncée
export function loginReturn(origin, outcome, { siteUrl, publicUrl, admin = false, waitMin = null } = {}) {
  if (origin !== 'admin') return `${siteUrl}/?p=join&bnet=${outcome === 'ok' || outcome === 'blocked' ? outcome : 'error'}`;
  const to = `${publicUrl}/admin/`;   // 02/12 : barre finale, dans le scope « /admin/ » de l'app admin (sinon l'app installée capte /auth/callback)
  if (outcome === 'ok') return admin ? to : `${to}?login=acces-refuse`;
  if (outcome === 'blocked') {
    const w = Number.isFinite(waitMin) && waitMin > 0 ? Math.min(60, Math.ceil(waitMin)) : null;
    return `${to}?login=blizzard-indisponible${w ? `&wait=${w}` : ''}`;
  }
  return `${to}?login=erreur`;
}
// minutes avant la fin de la pause Blizzard (disjoncteur ou pause du jeton), d'après le statut du relevé ; null si inconnue
export function blizzardWaitMin(blizzard, now = Date.now()) {
  if (!blizzard) return null;
  const at = [blizzard.until, blizzard.pause?.nextProbeAt, blizzard.tokenBackoff?.nextAt]
    .map(v => typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN)
    .filter(t => Number.isFinite(t) && t > now);
  return at.length ? (Math.max(...at) - now) / 60e3 : null;
}

// ---------------------------------------------------------------- relais plein (29/11, pause de 20:24 UTC)
// Le relais répond 503 « plafond du relais » au-delà de 8 appels par seconde ou 8 en vol : la requête n'est pas partie chez
// Blizzard, ce n'est pas un refus. Attente courte (1 à 3 s) et nouvel essai, 2 fois au plus, sans toucher au disjoncteur.
// En vol au même moment, au plus : relevé GUARD.INFLIGHT (4) + connexions LOGIN_INFLIGHT (2), sous le plafond du relais (8).
export const RELAY_BUSY = { TRIES: 2, MIN: 1000, MAX: 3000, RELAY_INFLIGHT: 8 };
// 30/11 : après un 429 de Blizzard passé par le relais, le relais se met en pause 15 min (STOP_429_S) ; notre pause s'aligne
// dessus (sinon notre essai à 5 min tombe sur un 503 « pause » du relais, inutile)
export const RELAY_STOP_429 = 15 * 60e3;
export const pauseAfter429 = (via, retryAfter = 0) => Math.max(retryAfter || 0, via === 'relay' ? RELAY_STOP_429 : 0);
export const LOGIN_INFLIGHT = 2;
// 29/11 : le conteneur joignait parfois le relais en IPv6 (r1 a un AAAA) ; le relais n'autorise que des adresses connues et
// répondait 404 « not found » (arrêt net). Appels sortants en IPv4 d'abord, sans essai parallèle en IPv6 (réglage par fil :
// à appeler dans le fil principal ET dans le fil du relevé).
export function preferIPv4() {
  setDefaultResultOrder('ipv4first');
  setDefaultAutoSelectFamily(false);
  return { order: getDefaultResultOrder(), autoSelectFamily: getDefaultAutoSelectFamily() };
}
export const busyDelay = (rnd = Math.random()) => Math.round(RELAY_BUSY.MIN + rnd * (RELAY_BUSY.MAX - RELAY_BUSY.MIN));
export function relayVerdict(status, body) {
  const msg = typeof body?.error === 'string' ? body.error : '';
  if (status === 503 && /plafond/i.test(msg)) return { kind: 'busy', why: msg };
  const until = typeof body?.until === 'string' ? Date.parse(body.until) : NaN;
  if (status === 503 && /pause/i.test(msg) && Number.isFinite(until)) return { kind: 'pause', until, why: msg };
  // 401 / 403 / 404 du relais lui-même : clé ou adresse d'appel refusée (29/11 : appels partis en IPv6, adresse inconnue du relais)
  return { kind: 'refus', access: status === 401 || status === 403 || status === 404, status, why: msg || `réponse du relais (${status})` };
}
// appel Blizzard avec nouvel essai si le relais est plein ; { res, verdict } (verdict : null, ou nature de la réponse du relais)
export async function relayRetry(doFetch, bnet, { tries = RELAY_BUSY.TRIES, wait = () => busyDelay(), sleep = ms => new Promise(r => setTimeout(r, ms)), onBusy = () => {} } = {}) {
  for (let i = 0; ; i++) {
    const res = await doFetch();
    const verdict = await bnet.readRelay(res);
    if (verdict?.kind === 'busy' && i < tries) { onBusy(i + 1); await sleep(wait()); continue; }
    return { res, verdict };
  }
}
// /admin/health (29/11) : ligne « relais » ; down si le relais a refusé la clé ou l'adresse dans l'heure (connexions ou relevé)
export function relayCheck(login, crawl, { on = true } = {}) {
  if (!on) return { state: 'ok', on: false, refusalsLastHour: 0, last: null, message: null };
  const n = (login?.lastHour ?? 0) + (crawl?.lastHour ?? 0);
  const last = [login?.last, crawl?.last].filter(Boolean).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null;
  return { state: n ? 'down' : 'ok', on: true, refusalsLastHour: n, last,
    message: n ? `le relais refuse la clé ou l'adresse du serveur (${n} fois dans l'heure, dernier : ${last?.status} ${last?.why ?? ''})`.trim() : null };
}

// au plus n tâches en cours ; les suivantes attendent leur tour
export function makeLimiter(n) {
  let running = 0; const q = [];
  return {
    get running() { return running; },
    async run(fn) {
      while (running >= n) await new Promise(r => q.push(r));
      running++;
      try { return await fn(); } finally { running--; q.shift()?.(); }
    },
  };
}

// réseau en panne donne l'erreur « Battle.net injoignable » (bnetDown) : le retour de connexion va alors vers ?bnet=blocked,
// où le site affiche « Blizzard est momentanément injoignable » (bnBlocked).
export const OAUTH_BASE = 'https://oauth.battle.net';
export function makeOauthFetch({ fetchImpl = globalThis.fetch, ua = 'Dropamine/1.0 (+https://dropamine.app)', timeout = 15e3, bnet = makeBnet(), limiter = null, retry = {} } = {}) {
  return async (path, init = {}) => {
    let res, verdict;
    const one = () => fetchImpl(bnet.url('oauth', path), { ...init, headers: bnet.headers({ 'User-Agent': ua, ...(init.headers || {}) }), signal: AbortSignal.timeout(timeout) });
    try { ({ res, verdict } = await (limiter ? limiter.run(() => relayRetry(one, bnet, retry)) : relayRetry(one, bnet, retry))); }
    catch { throw Object.assign(new Error('Battle.net injoignable (réseau)'), { bnetDown: true }); }
    if (res.status === 403 || res.status === 429) throw Object.assign(new Error(`Battle.net injoignable (${res.status})`), { bnetDown: true, status: res.status });
    if (verdict) throw Object.assign(new Error(`Battle.net injoignable (relais : ${verdict.kind === 'busy' ? 'plein' : verdict.why})`), { bnetDown: true, status: res.status, relay: verdict.kind });
    if (bnet.relayNetError(res)) throw Object.assign(new Error(`Battle.net injoignable (relais : réseau, ${res.status})`), { bnetDown: true, status: res.status });
    return res;
  };
}

// Relais (29/11, décision du user) : l'adresse du serveur (185.125.27.72) est bloquée par Blizzard ; les appels peuvent sortir
// par le relais PHP (autre hébergement, autre adresse de sortie). Un seul point de construction des adresses Blizzard : bnet.url().
// Relais utilisé seulement si RELAY_URL et RELAY_KEY sont présents (server/.env, jamais dans le dépôt) ET si le réglage admin
// relay vaut 1. Aucun repli vers l'accès direct : réglage à 1 sans variables → aucun appel ; refus propre au relais (plafond,
// pause après 429, clé refusée, Blizzard injoignable depuis le relais) → arrêt comme pour un 403 / 429. Garde-fous inchangés.
export const BNET_HOSTS = { eu: 'https://eu.api.blizzard.com', us: 'https://us.api.blizzard.com', oauth: 'https://oauth.battle.net' };
export function relayFromEnv(env = process.env) {
  const url = String(env.RELAY_URL || '').trim().replace(/\/+$/, ''), key = String(env.RELAY_KEY || '').trim();
  if (!url || !key) return null;
  try { const u = new URL(url); if (u.protocol !== 'https:' || u.search || u.hash) return null; } catch { return null; }
  return key.length >= 48 ? { url, key } : null;
}
// relais PHP (autre hébergement) : <GET|POST> RELAY_URL/?h=<eu|us|oauth>&p=<chemin + requête, encodés>,
// santé : RELAY_URL/?health=1 ; RELAY_URL peut aussi désigner un script (…/relais.php)
function relayAddr(relay, params) {
  const u = new URL(relay.url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.href;
}
export function makeBnet(relay = null) {
  let on = false;
  const access = [];   // refus « clé ou adresse » du relais (horodatés), pour /admin/health
  const missing = () => Object.assign(new Error('relais activé mais RELAY_URL / RELAY_KEY absents ou invalides : aucun appel Blizzard'), { relayMissing: true });
  return {
    configured: !!relay,
    host: relay ? new URL(relay.url).host : null,
    setOn(v) { on = !!v; },
    get on() { return on; },
    // direct | relay | missing (réglage à 1 sans relais configuré : rien ne part)
    get via() { return on ? (relay ? 'relay' : 'missing') : 'direct'; },
    url(target, path) {
      const base = BNET_HOSTS[target];
      if (!base) throw new Error(`cible Blizzard inconnue : ${target}`);
      if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) throw new Error(`chemin Blizzard invalide : ${path}`);
      if (!on) return base + path;
      if (!relay) throw missing();
      return relayAddr(relay, { h: target, p: path });
    },
    headers(h = {}) { return on && relay ? { ...h, 'X-Relay-Key': relay.key } : h; },
    // sondes du pilote (30/11) : par le relais ou en direct, quel que soit le réglage courant (jamais pour un vrai relevé)
    probeReq(target, path, via) {
      const base = BNET_HOSTS[target];
      if (!base || typeof path !== 'string' || !path.startsWith('/')) throw new Error('sonde invalide');
      if (via === 'relay') { if (!relay) throw missing(); return { url: relayAddr(relay, { h: target, p: path }), headers: { 'X-Relay-Key': relay.key } }; }
      return { url: base + path, headers: {} };
    },
    // refus du relais lui-même (arrêt net, comme un 403 / 429) : SEULEMENT les réponses marquées X-Relay: 1 (le relais l'envoie
    // toujours sur ses propres réponses), sauf 502 / 504. 30/11, incident de 19:55 UTC : plus aucun indice de secours, un 404 de
    // Blizzard passe en texte brut (ou sans Content-Type) par le relais et n'est qu'un « introuvable ». null en accès direct.
    relayRefusal(res) {
      if (!(on && relay) || !res || res.headers?.get?.('x-relay') !== '1' || res.status === 502 || res.status === 504) return null;
      return `réponse du relais (${res.status})`;
    },
    // 30/11 : 502 / 504 marqués X-Relay = le relais n'a pas joint Blizzard (réseau, délai dépassé) : panne réseau, pas un refus.
    // Attente progressive habituelle (disjoncteur après 3 échecs d'affilée), sans remettre la région en pause.
    relayNetError(res) { return !!(on && relay && res && res.headers?.get?.('x-relay') === '1' && (res.status === 502 || res.status === 504)); },
    // 29/11 (pause de 20:24 UTC) : nature d'une réponse propre au relais, d'après son corps JSON. null si ce n'en est pas une
    // (ou 502 / 504, panne réseau). busy : « plafond du relais » (trop d'appels à la fois, rien n'est parti chez Blizzard) ;
    // pause : « pause après un 429 » jusqu'à until ; refus : tout le reste, corps illisible compris (arrêt net, comme avant).
    async readRelay(res) {
      if (!this.relayRefusal(res)) return null;
      let body = null;
      try { body = JSON.parse(await res.text()); } catch { /* corps illisible */ }
      const v = relayVerdict(res.status, body);
      if (v.access) { access.push({ at: Date.now(), status: v.status, why: v.why }); if (access.length > 50) access.shift(); }
      return v;
    },
    // refus « clé ou adresse » du relais dans l'heure : { lastHour, last: { at, status, why } | null }
    accessRefusals(now = Date.now()) {
      const recent = access.filter(e => now - e.at < 3600e3), last = access.at(-1);
      return { lastHour: recent.length, last: last ? { at: new Date(last.at).toISOString(), status: last.status, why: last.why } : null };
    },
    // compteurs du relais (GET /health avec la clé) : adresse de sortie réelle
    async health(fetchImpl = globalThis.fetch) {
      if (!relay) return null;
      try { const r = await fetchImpl(relayAddr(relay, { health: '1' }), { headers: { 'X-Relay-Key': relay.key }, signal: AbortSignal.timeout(10e3) }); return r.ok ? await r.json() : { error: r.status }; }
      catch { return { error: 'réseau' }; }
    },
  };
}

// Chien de garde du relevé (30/11, pilote automatique) : décision pure à partir du statut du fil.
// st = null : le fil n'a pas répondu (misses = nombre de silences d'affilée). Renvoie la raison d'une relance, ou null.
export const WATCHDOG_RULES = { MISSES: 3, IDLE: 15 * 60e3, BOOT_GRACE: 10 * 60e3 };   // BOOT_GRACE (30/11) : seed, purge, index au démarrage
export function watchdogVerdict(st, { now = Date.now(), misses = 0, startedAt = null } = {}) {
  // 30/11 : pendant les BOOT_GRACE premières minutes d'un fil pas encore prêt, son silence n'est pas une panne (double démarrage du 30/11)
  const booting = Number.isFinite(startedAt) && now - startedAt < WATCHDOG_RULES.BOOT_GRACE && !st?.boot?.readyAt;
  if (!st) return misses >= WATCHDOG_RULES.MISSES && !booting ? `le fil ne répond plus (${misses} min)` : null;
  const ap = st.autopilot;
  const shouldRun = (st.rate ?? 0) > 0 && !st.blizzard?.open && ['running', 'recovering'].includes(ap?.mode)
    && (st.guard?.regionsOpen?.length ?? 0) > 0 && ((st.waiting ?? 0) + (st.due ?? 0)) > 0;
  if (!shouldRun) return null;
  const readyAt = Date.parse(st.boot?.readyAt ?? '') || now, lastRead = Date.parse(st.lastReadAt ?? '') || 0;
  const recent = (st.perMin ?? []).slice(-10).reduce((a, b) => a + b, 0);
  if (now - readyAt > WATCHDOG_RULES.IDLE && now - Math.max(lastRead, readyAt) > WATCHDOG_RULES.IDLE && recent === 0) return "aucune activité depuis 15 min alors que rien n'est en pause";
  return null;
}

// ---------------------------------------------------------------- Admin 4.0 : page Addon (30/11)
// Résumé du dépôt de l'addon (release, tag, exécutions des workflows) et de CurseForge (cfwidget), pour GET /admin/addon.
export const ADDON_WORKFLOWS = ['Package and release', 'Tests'];
export function addonSummary({ release = null, tags = null, runs = null, cf = null, at = new Date().toISOString(), error = null } = {}) {
  const rel = release && release.tag_name ? { tag: release.tag_name, name: release.name || release.tag_name, at: release.published_at ?? release.created_at ?? null,
    url: release.html_url ?? null, downloads: (release.assets ?? []).reduce((a, x) => a + (Number(x.download_count) || 0), 0) } : null;
  const workflows = (runs ?? []).filter(r => ADDON_WORKFLOWS.includes(r.name)).slice(0, 10).map(r => {
    const t0 = Date.parse(r.run_started_at ?? r.created_at), t1 = Date.parse(r.updated_at);
    return { name: r.name, status: r.status, conclusion: r.conclusion ?? null, at: r.updated_at ?? null,
      duration: r.status === 'completed' && Number.isFinite(t0) && Number.isFinite(t1) ? Math.max(0, Math.round((t1 - t0) / 1000)) : null, url: r.html_url ?? null };
  });
  const files = (Array.isArray(cf?.files) ? cf.files : []).slice().sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)))
    .slice(0, 5).map(f => ({ name: f.display || f.name, at: f.uploaded_at ?? null, downloads: Number(f.downloads) || 0 }));
  const curseforge = cf ? { downloads: Number(cf.downloads?.total) || null, at: cf.at ?? null, latest: files[0] ?? null, files } : null;
  return { at, release: rel, tag: tags?.[0]?.name ?? rel?.tag ?? null, workflows, curseforge, error };
}

// CurseForge (01/12) : relecture de cfwidget toutes les 30 min ; la page Addon de l'admin relit d'abord si la version a plus de 10 min
export const CF_EVERY_MS = 30 * 60e3, CF_FRESH_MS = 10 * 60e3;
export const cfStale = (raw, now = Date.now(), maxAge = CF_FRESH_MS) => !raw?.at || !(now - Date.parse(raw.at) <= maxAge);
// Collection (01/12, deux PC, colog-deux-pc.md) : une synchro ne retire jamais d'objet de la collection d'un personnage.
// Objets : union de l'envoi et de ce que le site a déjà ; total et chaque donjon : le plus haut des deux (jamais au-delà de y).
// La chasse, elle, reste remplacée par l'envoi (keepSiteHunt).
export const COLLECTION_MAX_ITEMS = 10000;
// raids (02/12) : comme la collection, une synchro ne retire rien (deux PC) : union par (boss, heure) et (objet, heure), ordre
// chronologique, RAID_MAX au plus (le premier kill de chaque boss toujours gardé)
export const RAID_MAX = 300;
export function mergeRaid(next, prev) {
  if (!next) return prev ?? null;
  if (!prev) return next;
  const byKey = (list, key) => { const m = new Map(); for (const x of list ?? []) m.set(key(x), x); return [...m.values()].sort((a, b) => a.t - b.t); };
  let kills = byKey([...(prev.kills ?? []), ...(next.kills ?? [])], k => k.e + '~' + k.t);
  if (kills.length > RAID_MAX) {
    const first = new Map(); for (const k of kills) if (!first.has(k.e)) first.set(k.e, k);
    const keep = new Set(first.values()), rest = kills.filter(k => !keep.has(k)).slice(-(RAID_MAX - keep.size));
    kills = [...keep, ...rest].sort((a, b) => a.t - b.t);
  }
  const loot = byKey([...(prev.loot ?? []), ...(next.loot ?? [])], x => x.i + '~' + x.t).slice(-RAID_MAX);
  return { kills, loot };
}
export function mergeCollection(next, prev) {
  if (!next) return prev ?? null;
  if (!prev) return next;
  const items = [...new Set([...(prev.items ?? []), ...(next.items ?? [])])].sort((a, b) => a - b).slice(0, COLLECTION_MAX_ITEMS);
  const y = Math.max(next.y ?? 0, prev.y ?? 0);
  const byName = new Map((prev.dungeons ?? []).map(d => [d.name, d]));
  const dungeons = (next.dungeons ?? []).map(d => { const p = byName.get(d.name); byName.delete(d.name); return p ? { ...d, x: Math.min(Math.max(d.x, p.x), Math.max(d.y, p.y)), y: Math.max(d.y, p.y) } : d; });
  for (const d of byName.values()) dungeons.push(d);   // donjon absent de l'envoi : gardé
  return { ...next, x: Math.min(y, Math.max(next.x ?? 0, prev.x ?? 0, items.length)), y, dungeons, ...(items.length ? { items } : {}) };
}
// Lecture partagée avec repli (01/12, connexions de 19:17-19:18 UTC : « The server is not answering ») : /me attendait la lecture du
// registre sur GitHub, sans délai maximal ; une seule requête GitHub qui traîne bloquait tous les /me (lecture partagée).
// get() : valeur fraîche (moins de ttl) tout de suite ; sinon une lecture (partagée) ; si une valeur plus ancienne existe, on
// n'attend la lecture que `wait` ms au plus, puis on rend l'ancienne (la lecture continue et la remplace en fond) ; échec : l'ancienne.
// initial : valeur gardée d'avant le démarrage (périmée, sert de secours) ; onLoad : appelé après chaque lecture réussie
// 10/12 : dernier /hs/all.gz gardé sur le disque (server.mjs, EXPORT) : servi au démarrage s'il a moins de 24 h et n'est pas vide
export const EXPORT_FILE_MAX_MS = 24 * 3600e3;
export function loadExportFile(file, now = Date.now()) {
  try { const st = statSync(file); if (!st.size || now - st.mtimeMs > EXPORT_FILE_MAX_MS) return undefined; return readFileSyncFs(file); } catch { return undefined; }
}
// écrit à côté puis renommé (jamais de fichier à moitié écrit) ; un export vide n'écrase jamais le précédent
// 10/12 (export.builtAt null après chaque redémarrage, export refait en entier à la première demande) : date du fichier repris au
// démarrage ; le cache le garde jusqu'à sa date + ttl, le créneau suivant le refait (0 si absent : refait à la première demande, comme avant)
export function exportFileAt(file, now = Date.now()) { try { const st = statSync(file); return st.size && now - st.mtimeMs <= EXPORT_FILE_MAX_MS ? Math.min(st.mtimeMs, now) : 0; } catch { return 0; } }
export function saveExportFile(file, gz) {
  if (!gz?.length) return Promise.resolve(false);
  const tmp = file + '.tmp';
  return fsp.writeFile(tmp, gz).then(() => fsp.rename(tmp, file)).then(() => true, err => { console.warn('export (disque) :', err.message); return false; });
}
// 10/12 (user : export toutes les 2 h) : /hs/all.gz reconstruit à heure fixe (hh:05 UTC, toutes les N h depuis minuit), plus à chaque
// publication horaire ; entre deux, la publication reçoit le dernier export (gardé N h + 20 min). hh:05 : jamais sur le créneau des
// classements et des guildes (hh:50) ni sur le calcul des statistiques (vers hh:30) ; export ≈ 7,5 min → fini vers hh:13.
export const EXPORT_PLAN = { HOURS: 2, AT_MS: 5 * 60e3, MARGIN_MS: 20 * 60e3, WAIT_MS: 30 * 60e3 };   // 12/12 : 15 → 30 min (exports de 906 à 1 227 s jetés)   // 10/12 : attente du fil des statistiques (export 460 à 590 s en prod ; 280 s avant : résultat jeté, export jamais renouvelé)
export const exportHoursOf = h => { const n = Number(h); return Number.isInteger(n) && n >= 1 && n <= 6 ? n : EXPORT_PLAN.HOURS; };
export const exportTtl = h => exportHoursOf(h) * 3600e3 + EXPORT_PLAN.MARGIN_MS;
export function makeStaleCache(load, { ttl = 180e3, wait = 2500, now = Date.now, initial = undefined, initialAt = 0, onLoad = null } = {}) {
  let good = initial !== undefined && initial !== null ? { v: initial, at: initialAt } : null, pending = null;
  const start = () => (pending ??= Promise.resolve().then(load).then(v => { good = { v, at: now() }; try { onLoad?.(v); } catch { /* disque */ } return v; }).finally(() => { pending = null; }));
  return {
    async get() {
      if (good && now() - good.at < ttl) return good.v;
      const p = start();
      if (!good) return p;
      const old = good.v;
      return Promise.race([p.catch(() => old), new Promise(r => setTimeout(r, wait, old).unref?.())]);
    },
    clear() { if (good) good.at = 0; },
    refresh: () => start(),   // 10/12 : reconstruction à heure fixe (l'ancien reste servi pendant ce temps)
    setTtl(ms) { ttl = ms; },   // après une écriture : la prochaine lecture repart de GitHub (l'ancienne reste en secours)
    peek: () => good,
  };
}
