// Connexion sur téléphone (02/12, urgent) : le retour de Battle.net s'ouvre parfois dans une autre fenêtre (onglet personnalisé,
// app installée) ; la page d'origine relit le compte à chaque retour, le retour ?bnet=ok insiste avant de conclure, un seul départ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');

test('connexion : /me jamais servi par un cache', () => {
  assert.ok(app.includes("fetch(API + '/me', { credentials: 'include', cache: 'no-store', ...tmo(10e3) })"));
});

test('connexion : retour sur la page (visible, focus, pageshow) → compte relu, pour tous les visiteurs', () => {
  assert.ok(app.includes("document.addEventListener('visibilitychange', bnBack); addEventListener('focus', bnBack);"));
  assert.ok(!app.includes('if (STANDALONE) { document.addEventListener'), 'plus seulement l\'app installée');
  assert.match(app, /addEventListener\('pageshow', e => \{\n  if \(!e\.persisted\) return;/);
  assert.ok(app.includes("localStorage.getItem('loginPending')") && app.includes('Date.now() - p.at < 10 * 60e3'), 'drapeau loginPending, 10 min');
  assert.ok(app.includes('if (document.hidden || !Bnet.ready() || (was && !p)) return;'), 'connecté sans connexion en cours : rien à relire');
});

test('connexion : ?bnet=ok et 401 → 3 nouveaux essais à 1 s, puis message clair avec Réessayer et « se reconnecter »', () => {
  assert.ok(app.includes("if (r.status === 401 && BNET_RET === 'ok' && !retDone) { for (let k = 0; k < 3 && r.status === 401; k++) { await pause(1e3); r = await fetchMe(); } lost = r.status === 401; }"));
  assert.ok(app.includes('data-bn="retry"') && app.includes("if (act === 'retry')"));
  for (const k of ['bnLost', 'bnRetry', 'bnRelog']) {
    assert.ok(new RegExp(`\\b${k}: \\['`).test(app), k + ' (EN/FR)');
    for (const l of ['de', 'es', 'it', 'pt', 'ru']) assert.ok(JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8')).ui?.[k] ?? JSON.parse(readFileSync(new URL(`../site/data/i18n/${l}.json`, import.meta.url), 'utf8'))[k], `${k} (${l})`);
  }
  assert.ok(app.includes("La connexion a réussi, mais ce navigateur n\\'a pas reçu ta session. Ferme les autres fenêtres Dropamine, puis touche Réessayer."));
});

test('connexion : « Sign in » dans le même onglet, un seul départ', () => {
  assert.ok(app.includes('bnGoing = true; location.assign(a.href);'));
  assert.ok(app.includes('if (a.dataset.wait || bnGoing) return;'));
  assert.ok(!/window\.open\(/.test(app), 'aucune fenêtre ouverte');
  assert.ok(!/href="\$\{API\}\/auth\/login"[^>]*target=/.test(app), 'aucun target sur le lien');
});

test('service worker : nouvelle version, skipWaiting et clients.claim, jamais relu du cache HTTP, rechargement doux', () => {
  assert.match(sw, /const SCHEMA = 'v7';/); assert.match(sw, /const VERSION = `\${SCHEMA}-\${BUILD}`;/);   // v7 (15/12) : version par publication
  assert.ok(sw.includes('self.skipWaiting()') && sw.includes('self.clients.claim()'));
  assert.ok(app.includes("register('sw.js', { updateViaCache: 'none' })"));
  assert.ok(app.includes("navigator.serviceWorker.addEventListener('controllerchange'"));
});
