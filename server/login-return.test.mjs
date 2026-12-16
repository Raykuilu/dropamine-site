// Retour de la connexion Battle.net vers son origine (29/11) : un login lancé depuis /admin revient sur /admin,
// y compris quand Battle.net est indisponible (disjoncteur, relais en pause) ou que le compte n'est pas admin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loginOrigin, loginReturn, blizzardWaitMin, loginState, loginStateRead, loginNonces, loginNoncesAdd, LOGIN_NONCES } from './lib.mjs';
import { createHmac } from 'node:crypto';

const U = { siteUrl: 'https://dropamine.app', publicUrl: 'https://api.dropamine.app' };
const q = s => new URLSearchParams(s);

test('origine : liste fermée (admin ou site), pas de redirection ouverte', () => {
  assert.equal(loginOrigin(q('to=admin')), 'admin');
  assert.equal(loginOrigin(q('return=admin')), 'admin');
  for (const s of ['', 'to=https://evil.test', 'return=//evil.test', 'to=Admin', 'return=/admin']) assert.equal(loginOrigin(q(s)), '', s);
  assert.equal(loginOrigin(null), '');
});

test('depuis le site : comportement inchangé', () => {
  assert.equal(loginReturn('', 'ok', U), 'https://dropamine.app/?p=join&bnet=ok');
  assert.equal(loginReturn('', 'blocked', { ...U, waitMin: 12 }), 'https://dropamine.app/?p=join&bnet=blocked');
  assert.equal(loginReturn('', 'error', U), 'https://dropamine.app/?p=join&bnet=error');
  assert.equal(loginReturn('', 'n’importe quoi', U), 'https://dropamine.app/?p=join&bnet=error');
});

test('depuis /admin : succès admin, accès refusé, Battle.net indisponible, erreur', () => {
  assert.equal(loginReturn('admin', 'ok', { ...U, admin: true }), 'https://api.dropamine.app/admin/');
  assert.equal(loginReturn('admin', 'ok', { ...U, admin: false }), 'https://api.dropamine.app/admin/?login=acces-refuse');
  assert.equal(loginReturn('admin', 'blocked', U), 'https://api.dropamine.app/admin/?login=blizzard-indisponible');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: 14.2 }), 'https://api.dropamine.app/admin/?login=blizzard-indisponible&wait=15');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: 500 }), 'https://api.dropamine.app/admin/?login=blizzard-indisponible&wait=60', 'plafonné à 60 min');
  assert.equal(loginReturn('admin', 'blocked', { ...U, waitMin: -3 }), 'https://api.dropamine.app/admin/?login=blizzard-indisponible');
  assert.equal(loginReturn('admin', 'error', U), 'https://api.dropamine.app/admin/?login=erreur');
  for (const o of ['ok', 'blocked', 'error']) assert.ok(loginReturn('admin', o, U).startsWith('https://api.dropamine.app/admin/'), o);
});

test('attente annoncée : fin de la pause la plus tardive (disjoncteur, sonde, jeton)', () => {
  const now = Date.parse('2026-11-29T20:05:00Z');
  // cas du 29/11 : 2 réponses 429 à 20:04 UTC, relais en pause jusqu'à 20:19:08
  assert.equal(Math.ceil(blizzardWaitMin({ until: Date.parse('2026-11-29T20:19:08Z') }, now)), 15);
  assert.equal(Math.ceil(blizzardWaitMin({ until: '2026-11-29T20:10:00Z', tokenBackoff: { nextAt: '2026-11-29T20:20:00Z' } }, now)), 15);
  assert.equal(Math.ceil(blizzardWaitMin({ until: null, pause: { nextProbeAt: '2026-11-29T20:07:00Z' } }, now)), 2);
  assert.equal(blizzardWaitMin({ until: Date.parse('2026-11-29T20:00:00Z') }, now), null, 'pause passée');
  assert.equal(blizzardWaitMin({ until: null }, now), null);
  assert.equal(blizzardWaitMin(null, now), null);
});

test('server.mjs : chaque sortie du callback passe par l’origine mémorisée', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(!/\bback\('/.test(src), 'plus aucun retour codé en dur vers le site');
  assert.match(src, /const to = loginOrigin\(url\.searchParams\)/);
  assert.match(src, /loginBack\(url, 'ok', \{ admin: isAdmin\(/);
  assert.match(src, /loginBack\(url, err\.bnetDown \? 'blocked' : 'error', \{ waitMin \}\)/);
  assert.match(src, /loginBack\(url, 'error'\)/, 'state invalide : retour à l’origine aussi');
  assert.doesNotMatch(src, /\.dto === 'admin'/, 'plus aucune origine lue dans le cookie dto');
});

// 30/11 : origine dans le state OAuth scellé (renvoyé par Battle.net), plus dans un cookie commun
const sign = v => createHmac('sha256', 'secret-de-test').update(v).digest('base64url');
const seal = v => `${v}.${sign(v)}`;
const unseal = s => { const i = String(s ?? '').lastIndexOf('.'); if (i < 1) return null; const v = s.slice(0, i); return sign(v) === s.slice(i + 1) ? v : null; };
// le serveur, réduit à son aller-retour de connexion : /auth/login → Battle.net → /auth/callback (cookies du navigateur partagés)
function browser() {
  let dstate = null;
  return {
    login(params) { const nonce = Math.random().toString(36).slice(2).padEnd(20, 'x'); const state = loginState(nonce, loginOrigin(q(params)), seal); dstate = seal(JSON.stringify(loginNoncesAdd(loginNonces(dstate, unseal), nonce))); return state; },
    callback(state) {
      const st = loginStateRead(state, unseal), nonces = loginNonces(dstate, unseal);
      if (!st.nonce || !nonces.includes(st.nonce)) return loginReturn(st.to, 'error', U);
      const left = nonces.filter(x => x !== st.nonce); dstate = left.length ? seal(JSON.stringify(left)) : null;
      return loginReturn(st.to, 'ok', { ...U, admin: true });
    },
  };
}

test('deux connexions croisées, site puis admin : chacune revient à sa propre origine', () => {
  const b = browser();
  const site = b.login(''), admin = b.login('to=admin');      // l'admin installée relance une connexion pendant celle du site
  assert.equal(b.callback(site), 'https://dropamine.app/?p=join&bnet=ok', 'la connexion du site revient sur le site (bug du 30/11 : /admin)');
  assert.equal(b.callback(admin), 'https://api.dropamine.app/admin/');
  const b2 = browser(); const a2 = b2.login('to=admin'), s2 = b2.login('');
  assert.equal(b2.callback(a2), 'https://api.dropamine.app/admin/'); assert.equal(b2.callback(s2), 'https://dropamine.app/?p=join&bnet=ok', 'dans l’autre ordre aussi');
});

test('state : origine en liste fermée, falsifié ou rejoué → erreur sur le site, jamais sur /admin', () => {
  const b = browser(); const s = b.login('to=admin');
  assert.deepEqual(loginStateRead(s, unseal).to, 'admin');
  assert.equal(b.callback(s.replace(':admin', ':site')), 'https://dropamine.app/?p=join&bnet=error', 'falsifié : signature fausse');
  assert.equal(b.callback(seal('abcdefghijklmnopqrstu:https://evil.test')), 'https://dropamine.app/?p=join&bnet=error', 'origine hors liste');
  assert.equal(b.callback('n’importe quoi'), 'https://dropamine.app/?p=join&bnet=error');
  assert.equal(b.callback(s), 'https://api.dropamine.app/admin/');
  assert.equal(b.callback(s), 'https://api.dropamine.app/admin/?login=erreur', 'rejoué : nonce déjà utilisée');
  const other = browser(); other.login('');
  assert.equal(other.callback(b.login('')), 'https://dropamine.app/?p=join&bnet=error', 'state d’un autre navigateur : refusé');
  let list = []; for (let i = 0; i < 10; i++) list = loginNoncesAdd(list, 'n' + i);
  assert.equal(list.length, LOGIN_NONCES); assert.deepEqual(loginNonces('pas scellé', unseal), []);
});

test('scope de l’app admin (02/12) : retours vers /admin/ (barre finale) ; /admin → 301 /admin/', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(url\.pathname === '\/admin' && \(req\.method === 'GET' \|\| req\.method === 'HEAD'\)\) return send\(res, 301, '', \{ Location: '\/admin\/' \+ url\.search/);
  assert.ok(src.indexOf("return send(res, 301, '', { Location: '/admin/'") < src.indexOf('if (internal && await internal(req, res, url)) return;'), 'avant le routeur de l’admin');
  assert.match(src, /Location: `\$\{CFG\.publicUrl\}\/admin\/`/, 'lien admin de secours');
  assert.match(src, /to: '\/admin\/' \}/, 'clé d’accès');
  assert.ok(!/publicUrl\}\/admin`/.test(src) && !/to: '\/admin' \}/.test(src), 'plus aucun retour sans barre finale');
});

test('retour de connexion refusé (02/12) : raison notée au journal, sans BattleTag ni adresse', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.match(src, /AUDIT\.log\('login-fail', '', `\$\{why\} · \$\{st\.to \|\| '\?'\} · /);
  assert.match(src, /'nonce inconnue' : 'cookie dstate absent'/);
});

test('02/12 : journal et sessions écrits avant de quitter sur signal ; /me refusé avec cookie noté au journal (sans BattleTag)', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  // 16/12 : arrêt passé par shutdown() (signal ou parent disparu) — journal et sessions toujours écrits avant de quitter
  assert.match(src, /try \{ EXITS\.record\(why, \{ mem: memNow\(\) \}\); \} catch \{[^}]*\}\n  try \{ AUDIT\.save\(\); \} catch \{[^}]*\} try \{ sessions\.save\(\); \}/);
  assert.match(src, /process\.on\(sig, \(\) => shutdown\('signal ' \+ sig/);
  assert.ok(src.includes("(dsid || recent) && me401.ok()"));
  assert.match(src, /AUDIT\.log\('me-401', '', /);
});

test('02/12 : me-401 distingue cookie absent après connexion / illisible / session inconnue ou expirée, avec appareil et Sec-Fetch-Site', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  for (const w of ['cookie absent après connexion', 'cookie présent mais illisible', 'session inconnue', 'session expirée']) assert.ok(src.includes(w), w);
  assert.ok(src.includes("if (url.pathname === '/me' && (dsid || recent) && me401.ok())"));
  assert.ok(src.includes("LOGIN_OK_AT.set(deviceFamily(req.headers['user-agent'] || ''), Date.now());"));
  assert.ok(src.includes('sec-fetch-site'));
  const i = src.indexOf("AUDIT.log('me-401'"); assert.ok(i > 0 && !src.slice(i, i + 300).includes('battletag'), 'ni BattleTag');
});

test('02/12 : req-diag note /me et /health des téléphones (statut, durée, taille cookie, IPv4/IPv6), 30/h, sans adresse ni BattleTag', () => {
  const src = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes("AUDIT.log('req-diag'"));
  assert.ok(src.includes('if (!reqDiag.ok()) return;'));
  const i = src.indexOf("AUDIT.log('req-diag'"), line = src.slice(i, src.indexOf('\n', i));
  assert.ok(line.includes('ipFamily(xff)') && !/\$\{xff\}|battletag/.test(line), 'ni adresse ni BattleTag');
  const fam = new Function('return ' + src.match(/const ipFamily = (ip => [^\n]+);/)[1])();
  assert.equal(fam('185.1.2.3'), 'IPv4'); assert.equal(fam('::ffff:10.0.0.1'), 'IPv4'); assert.equal(fam('2001:db8::1'), 'IPv6'); assert.equal(fam('?'), '?');
});
