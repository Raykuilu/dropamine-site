// Essai du service worker (site/sw.js) dans Edge sans fenêtre :  node scripts/sw-edge.mjs [dossier des captures]
// https://dropamine.app et https://api.dropamine.app sont détournés (profil Edge jetable, --host-resolver-rules) vers un serveur
// local à certificat d'essai (openssl de Git pour Windows, créé dans %TEMP%, jamais installé) qui sert site/ du dépôt et relaie
// le reste en lecture (GET seulement, rien n'est écrit) vers la production. Puis le site, l'API, ou les deux sont coupés :
// l'accueil et une fiche doivent s'afficher depuis le cache, avec « X-Dropamine-Cache » ; API lente : copie après 3 s.
// Code de sortie : 0 bon, 1 échec. Rien ne s'ouvre à l'écran.
import { createServer } from 'node:https';
import { readFileSync, existsSync, mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const SITE = join(fileURLToPath(new URL('..', import.meta.url)), 'site'), OUT = process.argv[2] || mkdtempSync(join(tmpdir(), 'dropamine-sw-shots-'));
const TLS = mkdtempSync(join(tmpdir(), 'dropamine-sw-tls-'));
const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(TLS, 'key.pem'), '-out', join(TLS, 'cert.pem'), '-days', '1', '-subj', '/CN=dropamine.app', '-addext', 'subjectAltName=DNS:dropamine.app,DNS:api.dropamine.app'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
if (made.status !== 0) { console.log('openssl introuvable (Git pour Windows)'); process.exit(2); }
const state = { site: 'up', api: 'up' }, log = [];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const relay = async (req, res, base) => {
  try {
    const h = { 'user-agent': 'dropamine-sw-test', accept: req.headers.accept || '*/*' }; if (req.headers.origin) h.origin = req.headers.origin;
    const r = await fetch(base + req.url, { headers: h, redirect: 'manual' });
    const out = {}; for (const [k, v] of r.headers) if (!/^(content-encoding|content-length|transfer-encoding|connection)$/i.test(k)) out[k] = v;
    res.writeHead(r.status, out); res.end(Buffer.from(await r.arrayBuffer()));
  } catch { res.writeHead(502); res.end(); }
};
const srv = createServer({ key: readFileSync(join(TLS, 'key.pem')), cert: readFileSync(join(TLS, 'cert.pem')) }, async (req, res) => {
  const host = (req.headers.host || '').split(':')[0], api = host === 'api.dropamine.app';
  log.push(`${api ? 'api' : 'site'} ${req.method} ${req.url.slice(0, 80)} ${state[api ? 'api' : 'site']}`);
  const s = state[api ? 'api' : 'site'];
  if (s === 'down') return req.socket.destroy();
  if (s === 'slow') await new Promise(r => setTimeout(r, 15e3));
  if (req.method !== 'GET' && req.method !== 'OPTIONS') { res.writeHead(403); return res.end(); }   // rien d'écrit nulle part
  if (api) return relay(req, res, 'https://api.dropamine.app');
  const p = decodeURIComponent(req.url.split('?')[0]), f = join(SITE, p.endsWith('/') ? p + 'index.html' : p);
  if (f.startsWith(SITE) && existsSync(f) && statSync(f).isFile()) { res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' }); return res.end(readFileSync(f)); }
  return relay(req, res, 'https://dropamine.app');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
const prof = mkdtempSync(join(tmpdir(), 'dropamine-sw-edge-')), dbg = 9300 + Math.floor(Math.random() * 500);
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--remote-debugging-port=${dbg}`, `--user-data-dir=${prof}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  `--host-resolver-rules=MAP dropamine.app 127.0.0.1:${port},MAP api.dropamine.app 127.0.0.1:${port}`, '--ignore-certificate-errors', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const wait = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 50 && !ws; i++) { await wait(300); try { const l = await (await fetch(`http://127.0.0.1:${dbg}/json`)).json(); const t = l.find(x => x.type === 'page'); if (t) ws = t.webSocketDebuggerUrl; } catch {} }
const sock = new WebSocket(ws); await new Promise(r => sock.onopen = r);
let id = 0; const pend = new Map(); sock.onmessage = m => { const j = JSON.parse(m.data); if (j.id && pend.has(j.id)) { pend.get(j.id)(j); pend.delete(j.id); } };
const cdp = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); sock.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
const shot = async name => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64')); };
const go = async (url, ms = 9000) => { await cdp('Page.navigate', { url }); await wait(ms); };
const look = () => ev(`({ sw: !!navigator.serviceWorker && !!navigator.serviceWorker.controller, title: document.title, text: (document.querySelector('main') || document.body).innerText.replace(/\\s+/g, ' ').slice(0, 220), app: typeof Hs !== 'undefined' })`);
const cacheNames = () => ev(`caches.keys().then(k => k.join(', '))`);
let bad = 0; const ok = (c, what, d) => { if (!c) bad++; console.log((c ? 'OK     ' : 'ÉCHEC  ') + what + (c ? '' : ' : ' + JSON.stringify(d))); };
await cdp('Page.enable'); await cdp('Runtime.enable');
const CHAR = '/?p=char&c=eu%2Fray-kuilu&lang=en';
try {
  await go('https://dropamine.app/?lang=en', 12000);
  let v = await look(); console.log('1er chargement', JSON.stringify(v));
  await go('https://dropamine.app/?lang=en', 12000); v = await look(); ok(v.sw, 'service worker aux commandes au 2e chargement', v);
  await go('https://dropamine.app' + CHAR, 14000); v = await look(); ok(v.text.length > 40, 'fiche affichée (en ligne)', v); await shot('1-fiche-en-ligne');
  console.log('caches :', await cacheNames());
  state.site = 'down';
  await go('https://dropamine.app/?lang=en', 12000); v = await look(); ok(v.app && v.text.length > 40, 'site hors ligne : la dernière version s\'affiche', v); await shot('2-site-hors-ligne-accueil');
  state.site = 'up'; state.api = 'down';
  await go('https://dropamine.app/?lang=en', 12000); v = await look(); ok(v.app && v.text.length > 40, 'API coupée : l\'accueil s\'affiche', v); await shot('3-api-coupee-accueil');
  await go('https://dropamine.app' + CHAR, 14000); v = await look(); ok(v.app && /Ray/i.test(v.text), 'API coupée : la fiche s\'affiche depuis le cache', v); await shot('4-api-coupee-fiche');
  const mark = await ev(`fetch('https://api.dropamine.app/hs/raids?r=eu').then(r => r.headers.get('X-Dropamine-Cache')).catch(e => 'erreur ' + e)`); ok(/^\d{4}-/.test(mark || ''), 'en-tête X-Dropamine-Cache lisible par la page', mark);
  state.api = 'slow';
  const t0 = Date.now(); const m2 = await ev(`fetch('https://api.dropamine.app/hs/raids?r=eu&nc=1').then(r => r.headers.get('X-Dropamine-Cache'))`); const dt = Date.now() - t0;
  ok(/^\d{4}-/.test(m2 || '') && dt < 5000, `API lente : copie servie après ${dt} ms`, m2);
  state.api = 'down'; state.site = 'down';
  await go('https://dropamine.app' + CHAR, 14000); v = await look(); ok(v.app && /Ray/i.test(v.text), 'site ET API coupés : la fiche s\'affiche', v); await shot('5-tout-coupe-fiche');
} finally {
  console.log(bad ? `${bad} échec(s)` : 'tout est bon');
  writeFileSync(join(OUT, 'journal.txt'), log.join('\n'));
  try { await cdp('Browser.close'); } catch {} await wait(1500); try { edge.kill(); } catch {} srv.close(); srv.closeAllConnections?.();
  for (const d of [prof, TLS]) try { rmSync(d, { recursive: true, force: true }); } catch {}
  console.log('captures : ' + OUT);
  process.exit(bad ? 1 : 0);
}
