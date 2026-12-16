// 16/12 (CHEF, go du user pour la page DPS) : mesure UNIQUE du prix des classements Warcraft Logs (characterRankings), avant d'écrire
// le lecteur DPS. Ne lit que des chiffres : jamais de nom de joueur gardé ni renvoyé.
// Déroulé (une seule fois, résultat gardé dans .state/wcl-measure.json ; réglage admin wclMeasure = 0 → jamais) :
//   R0 quota seul → G liste des classes et spés (gameData) → R1 → A : 1 page (1 spé, 1 région) → R2 → B : 2 pages groupées (2 alias) → R3
// Prix = écart de pointsSpentThisHour entre deux relevés (un relevé de quota seul compte pour ce qu'il coûte : mesuré aussi, R0 → R0b).
// Sécurité : rien si le quota a déjà dépassé MAX_SHARE ; une erreur arrête la mesure, est notée, et ne touche à rien d'autre.
export const WCL_MEASURE = { ENCOUNTER: 3337, REGION: 'EU', MAX_SHARE: 0.5,
  WANT: [{ className: 'Mage', specName: 'Fire', metric: 'dps' }, { className: 'Priest', specName: 'Holy', metric: 'hps' }] };

const RATE = 'rateLimitData { limitPerHour pointsSpentThisHour pointsResetIn }';
const spent = r => (Number.isFinite(+r?.pointsSpentThisHour) ? +r.pointsSpentThisHour : null);
const diff = (a, b) => (spent(a) != null && spent(b) != null ? Math.round((spent(b) - spent(a)) * 100) / 100 : null);
const slug = v => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '');

// classes de Forever → les deux spés voulues si elles existent, sinon les deux premières trouvées (une dps, une autre)
export function pickSpecs(classes, want = WCL_MEASURE.WANT) {
  const all = (classes ?? []).flatMap(c => (c?.specs ?? []).map(s => ({ className: slug(c.slug ?? c.name), specName: slug(s.slug ?? s.name) }))).filter(x => x.className && x.specName);
  const same = (a, b) => a.className.toLowerCase() === b.className.toLowerCase() && a.specName.toLowerCase() === b.specName.toLowerCase();
  const out = want.map(w => { const f = all.find(x => same(x, w)); return f ? { ...f, metric: w.metric } : null; });
  for (let i = 0; i < out.length; i++) if (!out[i]) { const f = all.find(x => !out.some(o => o && same(o, x))); out[i] = f ? { ...f, metric: want[i].metric } : null; }
  return out.filter(Boolean);
}

const rankQ = (alias, s, enc, region) => `${alias}: worldData { encounter(id: ${Number(enc)}) { characterRankings(className: "${slug(s.className)}", specName: "${slug(s.specName)}", metric: ${s.metric === 'hps' ? 'hps' : 'dps'}, serverRegion: "${slug(region)}") } }`;
// une page de classement → chiffres seulement (nombre de lignes, page suivante, meilleur et moyenne), jamais les noms
export function pageFacts(json) {
  let j = json; if (typeof j === 'string') { try { j = JSON.parse(j); } catch { j = null; } }
  const rows = Array.isArray(j?.rankings) ? j.rankings : [];
  const amounts = rows.map(r => +r?.amount).filter(Number.isFinite);
  return { rows: rows.length, hasMore: j?.hasMorePages ?? null, page: j?.page ?? null, best: amounts.length ? Math.max(...amounts) : null,
    avg: amounts.length ? Math.round(amounts.reduce((a, b) => a + b, 0) / amounts.length * 10) / 10 : null, bytes: JSON.stringify(j ?? null).length,
    keys: rows[0] ? Object.keys(rows[0]).slice(0, 30) : [] };
}

export function makeWclMeasure({ client, zone = () => null, load = () => null, save = () => {}, settings = async () => ({}), log = () => {}, now = Date.now, opts = WCL_MEASURE }) {
  let result = load() ?? null, running = false;
  async function rate() { return (await client.gql(`query { ${RATE} }`))?.rateLimitData ?? null; }
  async function run() {
    if (running || result?.done) return result;
    if ((await settings())?.wclMeasure === 0) return result;
    running = true;
    const out = { done: true, at: new Date(now()).toISOString(), encounter: opts.ENCOUNTER, region: opts.REGION, error: null };
    try {
      const r0 = await rate();
      if (r0?.limitPerHour > 0 && spent(r0) >= r0.limitPerHour * opts.MAX_SHARE) { out.done = false; out.error = 'quota déjà haut, mesure remise à plus tard'; return (result = out); }
      const r0b = await rate();
      // numéro WCL du boss : lu dans la zone (sur Forever, WCL ajoute 250000 au numéro du jeu, ex. Onyxia 251084) ; repli : opts.ENCOUNTER
      const z = Number(zone()); const zq = Number.isInteger(z) && z > 0 ? ` worldData { zone(id: ${z}) { encounters { id } } }` : '';
      const g = await client.gql(`query { ${RATE} gameData { classes { id slug name specs { id slug name } } }${zq} }`);
      const ids = (g?.worldData?.zone?.encounters ?? []).map(x => +x?.id).filter(Number.isInteger);
      out.encounter = ids.find(id => id === opts.ENCOUNTER || id - 250000 === opts.ENCOUNTER) ?? ids[0] ?? opts.ENCOUNTER; out.zone = zq ? z : null;
      const r1 = await rate();
      const specs = pickSpecs(g?.gameData?.classes);
      out.classes = (g?.gameData?.classes ?? []).map(c => ({ c: slug(c.slug ?? c.name), specs: (c.specs ?? []).map(s => slug(s.slug ?? s.name)) }));
      out.specs = specs;
      if (specs.length < 2) throw new Error('moins de deux spés trouvées dans gameData');
      const a = await client.gql(`query { ${rankQ('a', specs[0], out.encounter, opts.REGION)} }`);
      const r2 = await rate();
      const b = await client.gql(`query { ${rankQ('b0', specs[0], out.encounter, opts.REGION)} ${rankQ('b1', specs[1], out.encounter, opts.REGION)} }`);
      const r3 = await rate();
      Object.assign(out, {
        limitPerHour: r0?.limitPerHour ?? null, spentBefore: spent(r0), spentAfter: spent(r3),
        cost: { rateOnly: diff(r0, r0b), gameData: diff(r0b, r1) != null ? diff(r0b, r1) - (diff(r0, r0b) ?? 0) : null,
          pageA: diff(r1, r2) != null ? diff(r1, r2) - (diff(r0, r0b) ?? 0) : null, groupedB2: diff(r2, r3) != null ? diff(r2, r3) - (diff(r0, r0b) ?? 0) : null },
        pageA: pageFacts(a?.a?.encounter?.characterRankings), pageB: [pageFacts(b?.b0?.encounter?.characterRankings), pageFacts(b?.b1?.encounter?.characterRankings)],
        resetCrossed: [r0, r0b, r1, r2, r3].some((r, i, arr) => i && spent(r) != null && spent(arr[i - 1]) != null && spent(r) < spent(arr[i - 1])),
      });
    } catch (err) { out.error = String(err?.message ?? err).slice(0, 200); }
    finally { running = false; }
    result = out; try { save(out); } catch { /* disque : la mesure reste en mémoire */ }
    log(`Warcraft Logs (mesure du prix des classements) : ${out.error ? 'échec : ' + out.error : `page ${out.cost?.pageA} pt, 2 pages groupées ${out.cost?.groupedB2} pt, gameData ${out.cost?.gameData} pt`}`);
    return out;
  }
  return { run, result: () => result };
}
