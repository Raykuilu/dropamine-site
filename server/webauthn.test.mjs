// Clés d'accès de l'admin (WebAuthn, Admin 4.0) : vrai couple de clés P-256, réponses construites comme un navigateur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHash, sign as csign, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { b64u, cborDecode, parseAuthData, verifyRegistration, verifyAuthentication, makeChallenges, clientChallenge, makePasskeyStore, canManagePasskeys, isAdminTag, FLAGS } from './webauthn.mjs';

const RP = 'api.dropamine.test', ORIGIN = 'https://api.dropamine.test';
const sha = b => createHash('sha256').update(b).digest();
// CBOR minimal pour fabriquer les réponses de l'authentificateur
function cbor(v) {
  const head = (mt, n) => n < 24 ? Buffer.from([mt << 5 | n]) : n < 256 ? Buffer.from([mt << 5 | 24, n]) : (() => { const b = Buffer.alloc(3); b[0] = mt << 5 | 25; b.writeUInt16BE(n, 1); return b; })();
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('type');
}
function authenticator() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const credId = randomBytes(32), id = b64u.enc(credId);
  const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
  let count = 0;
  const authData = (flags, withCred, rp = RP) => {
    const head = Buffer.alloc(37); sha(Buffer.from(rp)).copy(head, 0); head[32] = flags; head.writeUInt32BE(withCred ? 0 : ++count, 33);
    if (!withCred) return head;
    const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
    return Buffer.concat([head, Buffer.alloc(16), len, credId, cbor(cose)]);
  };
  const client = (type, challenge, origin = ORIGIN) => b64u.enc(Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false })));
  return {
    id, count: () => count,
    create(challenge, { origin, rp, flags = FLAGS.UP | FLAGS.UV | FLAGS.AT } = {}) {
      const att = new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData(flags, true, rp)]]);
      return { id, rawId: id, type: 'public-key', response: { clientDataJSON: client('webauthn.create', challenge, origin), attestationObject: b64u.enc(cbor(att)), transports: ['internal'] } };
    },
    get(challenge, { origin, rp, flags = FLAGS.UP | FLAGS.UV, tamper = false, useId = id } = {}) {
      const ad = authData(flags, false, rp), cdj = client('webauthn.get', challenge, origin);
      let sig = csign('sha256', Buffer.concat([ad, sha(b64u.dec(cdj))]), { key: privateKey, dsaEncoding: 'der' });
      if (tamper) sig = Buffer.from(sig.map((b, i) => (i === 10 ? b ^ 1 : b)));
      return { id: useId, rawId: useId, type: 'public-key', response: { clientDataJSON: cdj, authenticatorData: b64u.enc(ad), signature: b64u.enc(sig), userHandle: null } };
    },
  };
}
const opts = challenge => ({ challenge, origin: ORIGIN, rpId: RP });

test('CBOR et données de l’authentificateur', () => {
  const m = cborDecode(cbor(new Map([[1, 2], [-1, Buffer.from('ab')], ['k', 'v']]))).value;
  assert.equal(m.get(1), 2); assert.deepEqual(m.get(-1), Buffer.from('ab')); assert.equal(m.get('k'), 'v');
  assert.throws(() => cborDecode(Buffer.from([0x5f])), /indéfinie|CBOR/);
  assert.throws(() => cborDecode(Buffer.from([0x58, 10, 1])), /tronqué/);
  assert.throws(() => parseAuthData(Buffer.alloc(10)), /court/);
});

test('enregistrement puis connexion : clé P-256 acceptée, compteur suivi', () => {
  const a = authenticator(), ch = makeChallenges();
  const c1 = ch.issue('reg', 'owner1');
  const reg = a.create(c1);
  assert.equal(clientChallenge(reg.response.clientDataJSON), c1);
  assert.ok(ch.take(c1, 'reg', 'owner1'));
  const k = verifyRegistration(reg, opts(c1));
  assert.equal(k.id, a.id); assert.equal(k.alg, -7); assert.equal(k.jwk.crv, 'P-256'); assert.deepEqual(k.transports, ['internal']);
  const c2 = ch.issue('login');
  const r = verifyAuthentication(a.get(c2), k, opts(c2));
  assert.equal(r.signCount, 1);
  const c3 = ch.issue('login');
  assert.equal(verifyAuthentication(a.get(c3), { ...k, signCount: r.signCount }, opts(c3)).signCount, 2);
});

test('enregistrement refusé : origin, type, RP ID, vérification de l’utilisateur, identifiant incohérent', () => {
  const a = authenticator(), c = 'c'.repeat(43);
  assert.throws(() => verifyRegistration(a.create(c, { origin: 'https://evil.test' }), opts(c)), /origin/);
  assert.throws(() => verifyRegistration(a.create('autre'), opts(c)), /challenge/);
  assert.throws(() => verifyRegistration(a.create(c, { rp: 'evil.test' }), opts(c)), /RP ID/);
  assert.throws(() => verifyRegistration(a.create(c, { flags: FLAGS.UP | FLAGS.AT }), opts(c)), /vérification/);
  assert.throws(() => verifyRegistration({ ...a.create(c), id: 'xyz', rawId: 'xyz' }, opts(c)), /incohérent/);
  const asGet = a.get(c); assert.throws(() => verifyRegistration({ ...asGet, response: { ...asGet.response, attestationObject: b64u.enc(Buffer.from([0xa0])) } }, opts(c)), /type|attestation/);
});

test('connexion refusée : clé inconnue, origin incorrecte, signature fausse, compteur en recul, sans UV', () => {
  const a = authenticator(), c = 'd'.repeat(43);
  const k = verifyRegistration(a.create(c), opts(c));
  const other = authenticator();
  assert.throws(() => verifyAuthentication(other.get(c), k, opts(c)), /clé inconnue/, 'clé inconnue');
  assert.throws(() => verifyAuthentication(other.get(c, { useId: k.id }), k, opts(c)), /signature/, 'autre clé avec le même identifiant');
  assert.throws(() => verifyAuthentication(a.get(c, { origin: 'https://dropamine.app' }), k, opts(c)), /origin/, 'origin incorrecte');
  assert.throws(() => verifyAuthentication(a.get(c, { tamper: true }), k, opts(c)), /signature/);
  assert.throws(() => verifyAuthentication(a.get(c), { ...k, signCount: 99 }, opts(c)), /compteur/);
  assert.throws(() => verifyAuthentication(a.get(c, { flags: FLAGS.UP }), k, opts(c)), /vérification/);
  assert.throws(() => verifyAuthentication(a.get(c, { rp: 'dropamine.app' }), k, opts(c)), /RP ID/);
});

test('challenge : usage unique, durée courte, lié à l’usage et au compte', () => {
  let t = 1e12; const ch = makeChallenges({ ttl: 120e3, now: () => t });
  const c = ch.issue('login');
  assert.ok(ch.take(c, 'login')); assert.equal(ch.take(c, 'login'), null, 'challenge rejoué refusé');
  const c2 = ch.issue('login'); t += 121e3; assert.equal(ch.take(c2, 'login'), null, 'expiré');
  const c3 = ch.issue('reg', 'owner1'); assert.equal(ch.take(c3, 'login'), null, 'autre usage'); assert.equal(ch.take(c3, 'reg', 'owner1'), null, 'déjà retiré au premier essai');
  const c4 = ch.issue('reg', 'owner1'); assert.equal(ch.take(c4, 'reg', 'owner2'), null, 'autre compte');
  assert.equal(ch.take(null, 'login'), null); assert.equal(clientChallenge('!!'), null);
});

test('accès : enregistrement refusé sans session admin ; clé d’un compte qui n’est plus admin refusée', () => {
  const admins = new Set(['ray#1234']);
  assert.equal(canManagePasskeys(null, admins), false, 'sans session');
  assert.equal(canManagePasskeys({ battletag: 'Autre#1' }, admins), false, 'session non admin');
  assert.equal(canManagePasskeys({ battletag: 'Ray#1234' }, admins), true);
  assert.equal(isAdminTag('Ray#1234', new Set()), false, 'retiré de ADMIN_TAGS');
});

test('stockage des clés (.state) : ajout, liste sans clé publique, compteur, retrait par son propriétaire seulement', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'pk-')), 'passkeys.json');
  const st = makePasskeyStore(file);
  st.add({ id: 'k1', owner: 'o1', battletag: 'Ray#1', name: 'Téléphone', alg: -7, jwk: { kty: 'EC' }, signCount: 0, transports: ['internal'], createdAt: 'x' });
  assert.throws(() => st.add({ id: 'k1', owner: 'o1' }), /déjà/);
  assert.deepEqual(Object.keys(st.list('o1')[0]).sort(), ['createdAt', 'id', 'lastUsedAt', 'name', 'transports'], 'pas de clé publique ni de compteur dans la liste');
  st.touch('k1', 5);
  const again = makePasskeyStore(file); assert.equal(again.get('k1').signCount, 5, 'gardé sur disque');
  assert.equal(again.remove('k1', 'o2'), false, 'pas le propriétaire'); assert.equal(again.remove('k1', 'o1'), true); assert.equal(again.get('k1'), null);
});
