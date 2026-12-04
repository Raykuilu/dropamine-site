// Connexion admin par clé d'accès (passkey, WebAuthn) — Admin 4.0, 30/11, validé par le user (mode appli sur téléphone).
// Sans dépendance : CBOR minimal, clés COSE → JWK, signatures ES256 (et RS256) vérifiées par node:crypto.
// Pas de vérification d'attestation (attestation « none » demandée) : la clé est enregistrée seulement depuis une session
// admin déjà ouverte, c'est ce lien qui fait foi. Contrôlés à chaque fois : type, challenge à usage unique (2 min),
// origin, empreinte du RP ID, présence et vérification de l'utilisateur (UP, UV), compteur de signatures.
import { createHash, createPublicKey, randomBytes, verify as cverify } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';

export const b64u = {
  enc: buf => Buffer.from(buf).toString('base64url'),
  dec: s => { if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(s)) throw new Error('base64url invalide'); return Buffer.from(s, 'base64url'); },
};
const sha256 = b => createHash('sha256').update(b).digest();

// ---------------------------------------------------------------- CBOR (RFC 8949), le strict nécessaire
export function cborDecode(buf, start = 0) {
  let i = start;
  const need = n => { if (i + n > buf.length) throw new Error('CBOR tronqué'); };
  const readLen = ai => {
    if (ai < 24) return ai;
    if (ai === 24) { need(1); return buf[i++]; }
    if (ai === 25) { need(2); const v = buf.readUInt16BE(i); i += 2; return v; }
    if (ai === 26) { need(4); const v = buf.readUInt32BE(i); i += 4; return v; }
    if (ai === 27) { need(8); const v = Number(buf.readBigUInt64BE(i)); i += 8; if (!Number.isSafeInteger(v)) throw new Error('CBOR : entier trop grand'); return v; }
    throw new Error('CBOR : longueur indéfinie non prise en charge');
  };
  const item = depth => {
    if (depth > 16) throw new Error('CBOR trop profond');
    need(1);
    const b = buf[i++], mt = b >> 5, ai = b & 31;
    switch (mt) {
      case 0: return readLen(ai);
      case 1: return -1 - readLen(ai);
      case 2: { const n = readLen(ai); need(n); const v = buf.subarray(i, i + n); i += n; return Buffer.from(v); }
      case 3: { const n = readLen(ai); need(n); const v = buf.toString('utf8', i, i + n); i += n; return v; }
      case 4: { const n = readLen(ai); if (n > 1024) throw new Error('CBOR : tableau trop long'); const a = []; for (let k = 0; k < n; k++) a.push(item(depth + 1)); return a; }
      case 5: { const n = readLen(ai); if (n > 256) throw new Error('CBOR : table trop longue'); const m = new Map(); for (let k = 0; k < n; k++) { const key = item(depth + 1); m.set(key, item(depth + 1)); } return m; }
      case 6: readLen(ai); return item(depth + 1);   // étiquette ignorée
      case 7: if (ai === 20) return false; if (ai === 21) return true; if (ai === 22 || ai === 23) return null; throw new Error('CBOR : valeur simple non prise en charge');
      default: throw new Error('CBOR invalide');
    }
  };
  const value = item(0);
  return { value, end: i };
}

// ---------------------------------------------------------------- données de l'authentificateur
export const FLAGS = { UP: 0x01, UV: 0x04, AT: 0x40, ED: 0x80 };
export function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error('authenticatorData trop court');
  const out = { rpIdHash: buf.subarray(0, 32), flags: buf[32], signCount: buf.readUInt32BE(33) };
  if (out.flags & FLAGS.AT) {
    if (buf.length < 55) throw new Error('données d’identifiant tronquées');
    const len = buf.readUInt16BE(53);
    if (buf.length < 55 + len) throw new Error('identifiant tronqué');
    out.credentialId = buf.subarray(55, 55 + len);
    const { value, end } = cborDecode(buf, 55 + len);
    out.cose = value; out.coseEnd = end;
  }
  return out;
}

// clé COSE → { alg, jwk } (ES256 / P-256, ou RS256)
export function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw new Error('clé COSE illisible');
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) {
    const x = cose.get(-2), y = cose.get(-3);
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) throw new Error('clé EC invalide');
    return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u.enc(x), y: b64u.enc(y) } };
  }
  if (kty === 3 && alg === -257) {
    const n = cose.get(-1), e = cose.get(-2);
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256) throw new Error('clé RSA invalide');
    return { alg: -257, jwk: { kty: 'RSA', n: b64u.enc(n), e: b64u.enc(e) } };
  }
  throw new Error(`algorithme de clé non accepté (kty ${kty}, alg ${alg})`);
}

function checkClient(clientDataJSON, { type, challenge, origin }) {
  let c; try { c = JSON.parse(b64u.dec(clientDataJSON).toString('utf8')); } catch { throw new Error('clientDataJSON illisible'); }
  if (c.type !== type) throw new Error('type inattendu');
  if (c.challenge !== challenge) throw new Error('challenge inattendu');
  if (c.origin !== origin) throw new Error('origin refusée');
  if (c.crossOrigin === true) throw new Error('appel depuis un autre site refusé');
  return c;
}
function checkAuth(ad, rpId) {
  if (!sha256(Buffer.from(rpId)).equals(ad.rpIdHash)) throw new Error('RP ID inattendu');
  if (!(ad.flags & FLAGS.UP)) throw new Error('présence de l’utilisateur absente');
  if (!(ad.flags & FLAGS.UV)) throw new Error('vérification de l’utilisateur absente');
}

// enregistrement : renvoie la clé à garder { id, alg, jwk, signCount, transports }
export function verifyRegistration(cred, { challenge, origin, rpId }) {
  if (cred?.type !== 'public-key' || typeof cred.id !== 'string' || cred.id !== cred.rawId) throw new Error('identifiant invalide');
  checkClient(cred.response?.clientDataJSON, { type: 'webauthn.create', challenge, origin });
  const att = cborDecode(b64u.dec(cred.response?.attestationObject)).value;
  if (!(att instanceof Map) || !Buffer.isBuffer(att.get('authData'))) throw new Error('attestationObject illisible');
  const ad = parseAuthData(att.get('authData'));
  checkAuth(ad, rpId);
  if (!(ad.flags & FLAGS.AT) || !ad.credentialId) throw new Error('aucune clé dans la réponse');
  if (b64u.enc(ad.credentialId) !== cred.id) throw new Error('identifiant de clé incohérent');
  const { alg, jwk } = coseToJwk(ad.cose);
  createPublicKey({ key: jwk, format: 'jwk' });   // la clé doit être utilisable
  const transports = Array.isArray(cred.response?.transports) ? cred.response.transports.filter(t => typeof t === 'string' && t.length < 20).slice(0, 6) : [];
  return { id: cred.id, alg, jwk, signCount: ad.signCount, transports };
}

// connexion : vérifie la signature avec la clé gardée ; renvoie le nouveau compteur
export function verifyAuthentication(cred, stored, { challenge, origin, rpId }) {
  if (cred?.type !== 'public-key' || cred.id !== stored?.id || cred.id !== cred.rawId) throw new Error('clé inconnue');
  const cdj = cred.response?.clientDataJSON;
  checkClient(cdj, { type: 'webauthn.get', challenge, origin });
  const authData = b64u.dec(cred.response?.authenticatorData);
  const ad = parseAuthData(authData);
  checkAuth(ad, rpId);
  const data = Buffer.concat([authData, sha256(b64u.dec(cdj))]);
  const key = createPublicKey({ key: stored.jwk, format: 'jwk' });
  const sig = b64u.dec(cred.response?.signature);
  const ok = stored.alg === -7 ? cverify('sha256', data, { key, dsaEncoding: 'der' }, sig) : stored.alg === -257 ? cverify('sha256', data, key, sig) : false;
  if (!ok) throw new Error('signature invalide');
  // compteur : s'il est utilisé (> 0), il doit toujours monter, sinon la clé a peut-être été copiée
  if ((ad.signCount > 0 || stored.signCount > 0) && ad.signCount <= stored.signCount) throw new Error('compteur de signatures en recul');
  return { signCount: ad.signCount };
}

// challenges à usage unique, de courte durée, liés à un usage (reg / login) et, pour l'enregistrement, au compte
export function makeChallenges({ ttl = 120e3, max = 500, now = () => Date.now() } = {}) {
  const m = new Map();
  const sweep = () => { const t = now(); for (const [k, v] of m) if (v.exp <= t) m.delete(k); while (m.size > max) m.delete(m.keys().next().value); };
  return {
    issue(kind, owner = null) { sweep(); const c = b64u.enc(randomBytes(32)); m.set(c, { kind, owner, exp: now() + ttl }); return c; },
    // retire le challenge quoi qu'il arrive (un seul essai) ; null s'il est inconnu, expiré ou d'un autre usage
    take(c, kind, owner = null) { const v = typeof c === 'string' ? m.get(c) : null; if (v) m.delete(c); if (!v || v.exp <= now() || v.kind !== kind || (owner != null && v.owner !== owner)) return null; return v; },
    size: () => m.size,
  };
}
// challenge annoncé dans clientDataJSON (pour retrouver celui qu'on a émis)
export function clientChallenge(clientDataJSON) {
  try { const c = JSON.parse(b64u.dec(clientDataJSON).toString('utf8')); return typeof c.challenge === 'string' ? c.challenge : null; } catch { return null; }
}

// clés gardées dans .state/passkeys.json (jamais dans le dépôt) : { keys: [{ id, owner, battletag, name, alg, jwk, signCount, transports, createdAt, lastUsedAt }] }
export function makePasskeyStore(file) {
  let data = { keys: [] };
  try { const d = JSON.parse(readFileSync(file, 'utf8')); if (Array.isArray(d?.keys)) data = d; } catch { /* aucune clé */ }
  const save = () => { writeFileSync(file + '.tmp', JSON.stringify(data), { mode: 0o600 }); renameSync(file + '.tmp', file); };
  const pub = k => ({ id: k.id, name: k.name, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt ?? null, transports: k.transports ?? [] });
  return {
    get: id => data.keys.find(k => k.id === id) ?? null,
    list: owner => data.keys.filter(k => owner == null || k.owner === owner).map(pub),
    ids: () => data.keys.map(k => ({ id: k.id, transports: k.transports ?? [] })),
    // 04/12 : numéro de compte d'un BattleTag d'après ses clés (lien de secours : retrouver ses personnages), null sinon
    bnetIdOf: tag => data.keys.find(k => String(k.battletag ?? '').toLowerCase() === String(tag ?? '').toLowerCase() && k.bnetId && k.bnetId !== 'passkey')?.bnetId ?? null,
    add(k) { if (data.keys.some(x => x.id === k.id)) throw new Error('clé déjà enregistrée'); if (data.keys.length >= 20) throw new Error('trop de clés'); data.keys.push(k); save(); return pub(k); },
    touch(id, signCount) { const k = data.keys.find(x => x.id === id); if (k) { k.signCount = signCount; k.lastUsedAt = new Date().toISOString(); save(); } },
    remove(id, owner) { const n = data.keys.length; data.keys = data.keys.filter(k => !(k.id === id && (owner == null || k.owner === owner))); if (data.keys.length !== n) { save(); return true; } return false; },
  };
}

// règle d'accès (testée) : seule une session d'un compte de ADMIN_TAGS peut enregistrer, lister ou retirer une clé ;
// une clé ne connecte que si son compte est toujours admin
export const isAdminTag = (tag, admins) => !!tag && admins.has(String(tag).toLowerCase());
export const canManagePasskeys = (session, admins) => !!session && isAdminTag(session.battletag, admins);
