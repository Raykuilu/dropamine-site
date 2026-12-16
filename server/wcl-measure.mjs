// 16/12 (CHEF, go du user pour la page DPS) : mesure UNIQUE du prix des requêtes Warcraft Logs, avant d'écrire le lecteur DPS.
// Ne lit que des chiffres : jamais de nom de joueur, de guilde ou de royaume gardé ni renvoyé.
// Déroulé (une seule fois, résultat gardé dans .state/wcl-measure.json ; réglage admin wclMeasure = 0 → jamais) :
//   R0, R0b (quota seul, deux fois) → G (classes, spés, boss de la zone Hyjal) → R1 → A : 1 page (1 spé) → R2 → B : 2 pages groupées → R3
//   → C : table Threat d'un rapport sur un kill suivi de ce boss (menace des tanks) → R4 → R4b (quota seul)
// Prix = écart de pointsSpentThisHour entre deux relevés. Fiabilité (CHEF, après kit DEV PERF) :
//  - lancée juste APRÈS une passe du suivi WCL, et sautée si une passe tourne (busy) : sinon le suivi gonfle les prix ;
//  - rejetée (done false, nouvel essai plus tard) si un relevé du quota seul coûte plus de 0 au début (R0 → R0b) ou à la fin (R4 → R4b) ;
//  - boss introuvable dans la zone → done false, nouvel essai (jamais de repli sur le numéro du jeu, faux sur Forever) ;
//  - arrondi à la fin seulement.
export const WCL_MEASURE = { ENCOUNTER: 3337, OFFSET: 250000, REGION: 'EU', MAX_SHARE: 0.5, NEED: 80, NOISE: 0.05, MAX_TRIES: 10,
  WANT: [{ className: 'Mage', specName: 'Fire', metric: 'dps' }, { className: 'Priest', specName: 'Holy', metric: 'hps' }] };

const RATE = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }';
const spent = r => (Number.isFinite(+r?.pointsSpentThisHour) ? +r.pointsSpentThisHour : null);
const diff = (a, b) => (spent(a) != null && spent(b) != null ? spent(b) - spent(a) : null);
const round = x => (x == null ? null : Math.round(x * 100) / 100);
const slug = v => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '');

// classes de Forever → les deux spés voulues si elles existent, sinon d'autres spés trouvées
export function pickSpecs(classes, want = WCL_MEASURE.WANT) {
  const all = (classes ?? []).flatMap(c => (c?.specs ?? []).map(s => ({ className: slug(c.slug ?? c.name), specName: slug(s.slug ?? s.name) }))).filter(x => x.className && x.specName);
  const same = (a, b) => a.className.toLowerCase() === b.className.toLowerCase() && a.specName.toLowerCase() === b.specName.toLowerCase();
  const out = want.map(w => { const f = all.find(x => same(x, w)); return f ? { ...f, metric: w.metric } : null; });
  for (let i = 0; i < out.length; i++) if (!out[i]) { const f = all.find(x => !out.some(o => o && same(o, x))); out[i] = f ? { ...f, metric: want[i].metric } : null; }
  return out.filter(Boolean);
}

const rankQ = (alias, s, enc, region) => `${alias}: worldData { encounter(id: ${Number(enc)}) { characterRankings(className: "${slug(s.className)}", specName: "${slug(s.specName)}", metric: ${s.metric === 'hps' ? 'hps' : 'dps'}, serverRegion: "${slug(region)}") } }`;
// une page de classement → chiffres seulement (nombre de lignes, meilleur, moyenne, octets, noms des champs)
export function pageFacts(json) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const rows = Array.isArray(j?.rankings) ? j.rankings : [];
  const amounts = rows.map(r => +r?.amount).filter(Number.isFinite);
  return { rows: rows.length, hasMore: j?.hasMorePages ?? null, page: j?.page ?? null, best: amounts.length ? Math.max(...amounts) : null,
    avg: amounts.length ? Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length * 10) / 10 : null, bytes: JSON.stringify(j ?? null).length,
    keys: rows[0] ? Object.keys(rows[0]).slice(0, 30) : [] };
}
// une table Threat → forme seulement (nombre de lignes, octets, noms des champs, types d'acteurs) : jamais de nom
export function tableFacts(json) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const d = j?.data ?? j; const list = Array.isArray(d?.entries) ? d.entries : Array.isArray(d?.threat) ? d.threat : Array.isArray(d) ? d : [];
  return { rows: list.length, bytes: JSON.stringify(j ?? null).length, topKeys: d && typeof d === 'object' && !Array.isArray(d) ? Object.keys(d).slice(0, 20) : [],
    keys: list[0] && typeof list[0] === 'object' ? Object.keys(list[0]).slice(0, 30) : [], types: [...new Set(list.map(x => String(x?.type ?? '')).filter(Boolean))].slice(0, 12) };
}

export function makeWclMeasure({ client, zone = () => null, kills = () => [], busy = () => false, load = () => null, save = () => {}, settings = async () => ({}), log = () => {}, now = Date.now, opts = WCL_MEASURE }) {
  let result = load() ?? null, running = false;
  async function rate() { return (await client.gql(`query { ${RATE} }`))?.rateLimitData ?? null; }
  // remise à plus tard ; au bout de MAX_TRIES essais rejetés → done true avec l'erreur (plus de requêtes sans fin)
  // count false : simple attente du quota (pas un essai raté)
  const later = (out, why, count = true) => {
    out.tries = (+result?.tries || 0) + (count ? 1 : 0); out.error = why;
    out.done = out.tries >= (opts.MAX_TRIES ?? 10);
    result = out; if (out.done) { try { save(out); } catch { /* disque */ } }
    log(`Warcraft Logs (mesure) : ${out.done ? 'abandon après ' + out.tries + ' essais' : 'remise à plus tard'} : ${why}`); return out; };
  const still = (a, b) => diff(a, b) != null && diff(a, b) <= (opts.NOISE ?? 0);   // relevé du quota seul : bruit toléré
  async function run() {
    if (running || result?.done) return result;
    if ((await settings())?.wclMeasure === 0) return result;
    if (busy()) return result;
    const z = Number(zone()); if (!Number.isInteger(z) || z <= 0) return result;   // zone Hyjal pas encore connue : à la passe suivante
    running = true;
    const out = { done: true, at: new Date(now()).toISOString(), zone: z, encounter: null, region: opts.REGION, error: null };
    try {
      const r0 = await rate();
      // 16/12 : quota de 1 000/h, le suivi s'arrête à 80 % → la mesure attend juste NEED points libres (≈ 15 pour une passe), sans compter d'essai
      if (r0?.limitPerHour > 0 && r0.limitPerHour - spent(r0) < (opts.NEED ?? 80)) return later(out, 'quota déjà haut', false);
      const r0b = await rate();
      if (!still(r0, r0b)) return later(out, 'quota qui bouge pendant la mesure (début)');
      const g = await client.gql(`query { ${RATE} gameData { classes { id slug name specs { id slug name } } } worldData { zone(id: ${z}) { encounters { id } } } }`);
      const r1 = await rate();
      const ids = (g?.worldData?.zone?.encounters ?? []).map(x => +x?.id).filter(Number.isInteger);
      out.encounter = ids.find(id => id === opts.ENCOUNTER + opts.OFFSET) ?? ids.find(id => id === opts.ENCOUNTER) ?? null;
      if (out.encounter == null) return later(out, 'boss introuvable dans la zone');
      const specs = pickSpecs(g?.gameData?.classes); out.specs = specs;
      if (specs.length < 2) return later(out, 'moins de deux spés trouvées');
      const a = await client.gql(`query { ${rankQ('a', specs[0], out.encounter, opts.REGION)} }`);
      const r2 = await rate();
      const b = await client.gql(`query { ${rankQ('b0', specs[0], out.encounter, opts.REGION)} ${rankQ('b1', specs[1], out.encounter, opts.REGION)} }`);
      const r3 = await rate();
      // C : table Threat d'un rapport où ce boss a été tué (kills suivis, numéro du jeu = ENCOUNTER) ; sautée si aucun kill connu
      const k = (kills() ?? []).filter(x => +x?.e === opts.ENCOUNTER && x?.code).sort((x, y) => (+y.t || 0) - (+x.t || 0))[0];
      // un échec de C seul (rapport privé, table refusée) ne perd pas A, B et gameData : threat {error}, le reste gardé
      let c = null, r4 = r3, cErr = null;
      if (k) {
        try { c = await client.gql(`query { reportData { report(code: "${slug(k.code)}") { table(dataType: Threat, encounterID: ${out.encounter}, killType: Kills) } } }`); }
        catch (err) { cErr = String(err?.message ?? err).slice(0, 200); }
        r4 = await rate();
      }
      const r4b = await rate();
      if (!still(r4, r4b)) return later(out, 'quota qui bouge pendant la mesure (fin)');
      Object.assign(out, {
        limitPerHour: r0?.limitPerHour ?? null,
        cost: { rateOnly: round(diff(r0, r0b)), gameData: round(diff(r0b, r1)), pageA: round(diff(r1, r2)), groupedB2: round(diff(r2, r3)), threatTable: k && !cErr ? round(diff(r3, r4)) : null },
        pageA: pageFacts(a?.a?.encounter?.characterRankings), pageB: [pageFacts(b?.b0?.encounter?.characterRankings), pageFacts(b?.b1?.encounter?.characterRankings)],
        threat: !k ? null : cErr ? { error: cErr } : tableFacts(c?.reportData?.report?.table),
        resetCrossed: [r0, r0b, r1, r2, r3, r4, r4b].some((r, i, arr) => i && spent(r) != null && spent(arr[i - 1]) != null && spent(r) < spent(arr[i - 1])),
      });
      if (out.resetCrossed) return later(out, 'heure du quota passée pendant la mesure');
    } catch (err) { out.error = String(err?.message ?? err).slice(0, 200); }
    finally { running = false; }
    result = out; try { save(out); } catch { /* disque : la mesure reste en mémoire */ }
    log(`Warcraft Logs (mesure du prix) : ${out.error ? 'échec : ' + out.error : `page ${out.cost.pageA} pt, 2 pages groupées ${out.cost.groupedB2} pt, table Threat ${out.cost.threatTable} pt`}`);
    return out;
  }
  return { run, result: () => result };
}
