// 16/12 (CHEF, « les erreurs continuent ») : 429 des robots sur les pages partagées comptés à part ; marques du relevé pour les gels
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const srv = readFileSync(new URL('./server.mjs', import.meta.url), 'utf8'), crawl = readFileSync(new URL('./crawl.mjs', import.meta.url), 'utf8');

test('429 : robot sur /w/ ou /wrapped/ → compté (robots429), navigateur → erreur', () => {
  const bot = new RegExp(/BOT_UA = \/(.+?)\/i;/.exec(srv)[1], 'i');
  for (const ua of ['Twitterbot/1.0', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Discordbot/2.0)', 'WhatsApp/2.23', 'TelegramBot (like TwitterBot)', 'Slackbot-LinkExpanding 1.0', 'Googlebot', 'Yahoo! Slurp', 'SkypeUriPreview', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)']) assert.ok(bot.test(ua), ua);
  for (const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', 'Mozilla/5.0 (Linux; Android 10; CUBOT_X30) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', '']) assert.ok(!bot.test(ua), ua);
  assert.match(srv, /if \(\/\^\\\/\(w\|wrapped\)\\\/\/\.test\(url\.pathname\) && \(!String/);
  assert.match(srv, /\n\s+else if \(lim\.first\) ERRORS\.record\('warn', 'http', `429/, 'le navigateur garde l erreur');
  assert.match(srv, /return send\(res, 429/, 'toujours refusé');
  assert.match(srv, /robots429: \{ \.\.\.ROBOTS429 \}, info: /, 'dans /admin/health');
});

test('relevé : marques file / lecture / repos et heapUsed dans les gels', () => {
  assert.match(crawl, /const sleep = ms => \{ try \{ mark\('repos'\); \} catch/); assert.match(crawl, /setTimeout\(\(\) => \{ try \{ mark\('repos \(fini\)'\); \}/, 'marque au réveil');
  assert.equal(crawl.split("mark('lecture : début')").length - 1, 2);
  assert.match(crawl, /j = sched\.next\(\);\n\s+if \(j\) mark\('file : tâche ' \+ j\.kind\);/);
  assert.match(crawl, /lastAgoMs: now - activity\.at - gap, heapUsed: process\.memoryUsage\(\)\.heapUsed,/);
});

test('E1 (16/12, « admin avec le moins d erreurs ») : ua vide = robot, délais isolés et infos de démarrage hors erreurs, libellé « après X »', () => {
  assert.match(srv, /\(!String\(req\.headers\['user-agent'\] \|\| ''\)\.trim\(\) \|\| BOT_UA\.test/);
  assert.match(srv, /READ_TIMEOUT_BURST = 3/); assert.match(srv, /else noteInfo\('lecture : délai isolé'\)/);
  assert.match(srv, /\^WAL : recopie par un fil à part\|\^démarrage : réglage relay = /);
  const g = /const g = \/(.+?)\/\.exec\(msg\);/.exec(srv); assert.ok(g);
  const re = new RegExp(g[1]);
  assert.ok(re.test('fil du relevé figé 1300 ms (dernière étape : repos, marquée 5 ms avant le gel, tas 80 Mo) {}'));
  assert.ok(!re.test('fil du relevé figé 1300 ms (dernière étape : repos (fini), marquée 5 ms avant le gel, tas 80 Mo)'), 'repos (fini) = notre code → erreur');
  assert.ok(!re.test('fil du relevé figé 1300 ms (dernière étape : pendant file : remplissage, marquée 5 ms après le début du gel, tas 80 Mo)'));
  assert.match(srv, /rising = REST_HEAP\.length >= 2 && REST_HEAP\[1\] > REST_HEAP\[0\] && heap > REST_HEAP/, 'tas en hausse sur 3 gels → erreur');
  assert.match(srv, /info: JSON\.parse\(JSON\.stringify\(INFO\)\) \};/);
  assert.match(crawl, /when = lab \? \(e\.lastAgoMs < 0 \? 'pendant ' : 'après '\) \+ lab\[1\] : activity\.label/, 'pendant X si le gel est dans le bloc');
  assert.match(crawl, /if \(ms > 1000\) log\.warn\(`tâche lente \$\{name\}/);
  for (const n of ['dueGuilds', 'raidWatchPick', 'sonde : lot']) assert.ok(crawl.includes(`sync('${n}', () =>`), n);
  assert.match(crawl, /pendant: trail\.filter\(\(\[, at\]\) => at > prev\)/);
});

test('E2 (16/12, DEV PERF) : sonde par lots de 25, budget FILL_MS avant chaque requête, veille des raids jamais affamée', () => {
  assert.match(crawl, /export function makeGuildProbe\(db, region, batch = 25,/);
  assert.match(crawl, /const left = \(\) => performance\.now\(\) - t0 < FILL_MS;/);
  assert.match(crawl, /if \(!left\(\)\) break;\n\s+if \(src === 0\)/);
  assert.match(crawl, /if \(raidDue && !left\(\) && \(raidWatch\.skipped = \(raidWatch\.skipped \?\? 0\) \+ 1\) <= 4\) return;/);
});
