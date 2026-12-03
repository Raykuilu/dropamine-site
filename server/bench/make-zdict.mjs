// Dictionnaire zlib des fiches (03/12) : fiches réelles de toutes les classes, sans nom (noms, clés, guildes, adresses d'images
// remplacés). Fait UNE fois : server/zdict-v1.txt ne doit plus jamais changer (les fiches compressées en v1 en dépendent) ;
// un autre dictionnaire = une autre version (octet de tête 2).
//   node server/bench/make-zdict.mjs <export.gz> server/zdict-v1.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [src, out] = process.argv.slice(2);
const players = JSON.parse(gunzipSync(readFileSync(src))).players;
const anon = (p, i) => {
  const { history, fetched, score, fromSite, ...d } = p;
  const slug = `nom${i}-famille${i}`;
  return { ...d, key: `${d.region}/${slug}`, slug, name: `Nom${i}`, surname: `Famille${i}`, ...(d.guild ? { guild: { name: `Guilde ${i}`, slug: `guilde-${i}` } } : {}),
    ...(d.avatar ? { avatar: d.avatar.replace(/\/[^/]*$/, `/0${i}-avatar.jpg`) } : {}), ...(d.inset ? { inset: d.inset.replace(/\/[^/]*$/, `/0${i}-inset.jpg`) } : {}),
    ...(d.render ? { render: d.render.replace(/\/[^/]*$/, `/0${i}-main-raw.png`) } : {}) };
};
// une fiche complète par classe et par région, les plus riches (le plus de champs) d'abord
const pickd = [], seen = new Set();
for (const p of [...players].sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)) {
  const k = `${p.region}/${p.classId}/${p.level >= 60}`; if (seen.has(k)) continue; seen.add(k); pickd.push(p);
}
let text = '';
for (let i = 0; i < pickd.length && text.length < 30000; i++) text = JSON.stringify(anon(pickd[i], i)) + text;   // les plus utiles à la fin (plus proches)
writeFileSync(out, text.slice(-32768));
console.log(`${pickd.length} fiches types, dictionnaire de ${Math.min(text.length, 32768)} caractères`);
