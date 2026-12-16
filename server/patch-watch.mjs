// 16/12 (CHEF, go du user « page DPS », étape 3) : veilleur des notes de patch de WoW: Forever.
// Source : forum Blizzard, catégorie « WoW: Forever » (id 346), JSON public. Seuls les sujets dont le PREMIER message est du staff
// (staff = true) sont lus. Les classes et spés citées deviennent des propositions « à valider » ; rien n'est affiché au public
// sans validation d'un admin, qui fixe le % estimé (le % d'un sort n'est pas celui du DPS : jamais deviné ici).
// Coût : 1 lecture de la liste toutes les EVERY_MS, puis 1 lecture par nouveau sujet du staff (au plus TOPICS_PER_RUN par passe).
export const PATCH_WATCH = { LIST: 'https://us.forums.blizzard.com/en/wow/c/wow-forever/346/l/latest.json', TOPIC: 'https://us.forums.blizzard.com/en/wow/t/',
  EVERY_MS: 30 * 60e3, TOPICS_PER_RUN: 5, KEEP: 200, SNIPPETS: 6, TIMEOUT: 15e3 };

export const CLASS_SPECS = { Warrior: ['Arms', 'Fury', 'Protection'], Paladin: ['Holy', 'Protection', 'Retribution'], Hunter: ['BeastMastery', 'Marksmanship', 'Survival'],
  Rogue: ['Assassination', 'Combat', 'Subtlety'], Priest: ['Discipline', 'Holy', 'Shadow'], Shaman: ['Elemental', 'Enhancement', 'Restoration'],
  Mage: ['Arcane', 'Fire', 'Frost'], Warlock: ['Affliction', 'Demonology', 'Destruction'], Druid: ['Balance', 'Feral', 'Restoration'] };
const SPEC_TEXT = s => (s === 'BeastMastery' ? 'Beast Mastery' : s);
const CLASS_RE = new RegExp(`\\b(${Object.keys(CLASS_SPECS).join('|')})s?\\b`, 'g');

// HTML du message → lignes de texte (titres, paragraphes, puces)
export function htmlLines(html) {
  return String(html ?? '').replace(/<\/(p|li|h\d|div|blockquote)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
    .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// lignes → { classe: { specs:Set, lines:[] } } : une ligne qui n'est qu'un nom de classe ouvre sa section ; une spé n'est retenue
// que sous la forme « Spé Classe » (ex. « Shadow Priest ») ou en tête de ligne dans la section de sa classe (« Holy: … »)
export function detect(lines) {
  const out = {}; let cur = null;
  const add = (c, line) => { const o = (out[c] ??= { specs: new Set(), lines: [] }); if (line && o.lines.length < PATCH_WATCH.SNIPPETS && !o.lines.includes(line)) o.lines.push(line.slice(0, 220)); return o; };
  for (const line of lines) {
    const head = line.replace(/[:\s]+$/, '');
    if (CLASS_SPECS[head] || CLASS_SPECS[head.replace(/s$/, '')]) { cur = CLASS_SPECS[head] ? head : head.replace(/s$/, ''); add(cur); continue; }
    const named = [...new Set([...line.matchAll(CLASS_RE)].map(m => m[1]))];
    for (const c of named) { const o = add(c, line); for (const s of CLASS_SPECS[c]) if (new RegExp(`\\b${SPEC_TEXT(s)} ${c}`, 'i').test(line)) o.specs.add(s); }
    if (cur && !named.length) { const o = add(cur, /\d+\s*%/.test(line) ? line : null); for (const s of CLASS_SPECS[cur]) if (new RegExp(`^${SPEC_TEXT(s)}\\b\\s*[:\\-–]`, 'i').test(line)) o.specs.add(s); }
  }
  return out;
}

export function makePatchWatch({ fetchImpl = fetch, load = () => null, save = () => {}, log = () => {}, now = Date.now, opts = PATCH_WATCH }) {
  const st = { v: 1, at: null, err: null, seen: [], items: [], ...(load() ?? {}) };
  let running = false;
  const persist = () => { try { save(st); } catch (err) { log('Notes de patch (disque) : ' + err.message, 'warn'); } };
  const get = async url => { const r = await fetchImpl(url, { signal: AbortSignal.timeout(opts.TIMEOUT), headers: { 'User-Agent': 'Dropamine (dropamine.app)', Accept: 'application/json' } }); if (!r.ok) throw new Error(`forum : HTTP ${r.status}`); return r.json(); };
  async function run() {
    if (running) return; running = true;
    try {
      const list = await get(opts.LIST);
      const fresh = (list?.topic_list?.topics ?? []).filter(t => Number.isInteger(t?.id) && !st.seen.includes(t.id))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).slice(0, opts.TOPICS_PER_RUN);
      for (const t of fresh) {
        const j = await get(opts.TOPIC + t.id + '.json');
        st.seen.push(t.id);
        const p = j?.post_stream?.posts?.[0];
        if (p?.staff !== true) continue;
        const date = String(j.created_at ?? t.created_at ?? '').slice(0, 10);
        for (const [cls, o] of Object.entries(detect(htmlLines(p.cooked)))) {
          const specs = o.specs.size ? [...o.specs] : [null];
          for (const spec of specs) st.items.push({ id: `${t.id}-${cls}${spec ? '-' + spec : ''}`, topic: t.id, title: String(j.title ?? t.title ?? '').slice(0, 140),
            url: opts.TOPIC + t.id, patchDate: date, class: cls, spec, snippets: o.lines, status: 'pending', pct: null, at: new Date(now()).toISOString() });
        }
      }
      st.seen = st.seen.slice(-1000); st.items = st.items.slice(-opts.KEEP); st.at = new Date(now()).toISOString(); st.err = null;
    } catch (err) { st.err = String(err?.message ?? err).slice(0, 200); log('Notes de patch : ' + st.err, 'warn'); }
    finally { running = false; persist(); }
  }
  // admin : valider (avec un % et, si besoin, la spé) ou rejeter une proposition
  function decide(id, { action, pct, spec, by = null } = {}) {
    const it = st.items.find(x => x.id === id); if (!it) return { error: 'inconnue' };
    if (action === 'reject') Object.assign(it, { status: 'rejected', decidedAt: new Date(now()).toISOString(), by });
    else if (action === 'validate') {
      const n = Number(pct); if (!Number.isFinite(n) || n < -90 || n > 300) return { error: 'pct' };
      const sp = spec ?? it.spec; if (!sp || !CLASS_SPECS[it.class].includes(sp)) return { error: 'spec' };
      Object.assign(it, { status: 'validated', pct: Math.round(n * 10) / 10, spec: sp, decidedAt: new Date(now()).toISOString(), by });
    } else return { error: 'action' };
    persist(); return { item: it };
  }
  // public : estimations validées seulement ; measuredPct = écart mesuré par le lecteur DPS (fourni par l'appelant)
  const estimates = (measured = () => null) => st.items.filter(x => x.status === 'validated')
    .map(x => ({ class: x.class, spec: x.spec, pct: x.pct, patchDate: x.patchDate, source: x.url, measuredPct: measured(x) ?? null }));
  return { run, decide, estimates, list: () => ({ at: st.at, err: st.err, items: st.items }) };
}
