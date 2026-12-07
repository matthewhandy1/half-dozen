/**
 * Turns the ROM hack source files in data/romhacks/<key>.json (gathered from each hack's own
 * documentation; see "sources" in each) into what the app uses:
 *   data/nuzlocke-areas/<key>.json  areas + Pokémon ids (same format as the official games),
 *                                    plus "changes": the hack's own types/abilities/base stats
 *   data/romhacks.json              game list entries: name, version, level caps, notes, sources
 * It then runs scripts/build-catch-data.ts, which adds the catch planner data back.
 *   npx tsx scripts/build-romhacks.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'fs';

const CACHE = '.scratch/pokeapi-cache';
mkdirSync(CACHE, { recursive: true });
async function get(url: string): Promise<any | null> {
  const f = `${CACHE}/${url.replace(/[^a-z0-9]+/gi, '_')}.json`;
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url);
    if (r.status === 404) return null;
    if (r.ok) { const j = await r.json(); writeFileSync(f, JSON.stringify(j)); return j; }
    await new Promise(res => setTimeout(res, 1000 * (i + 1)));
  }
  throw new Error(`Failed: ${url}`);
}

// Base game -> the app's GENERATIONS id (moves, Pokémon list, type chart). Modern hacks use Gen 9.
const GEN_ID: Record<string, number> = { modern: 9, gen1: 1, gen2: 2, gen3: 3, gen4: 4, gen5: 5 };
const BASE_GEN_ID: Record<string, number> = { red: 1, blue: 1, yellow: 1, gold: 2, silver: 2, crystal: 2, firered: 10, leafgreen: 10, emerald: 3, ruby: 3, sapphire: 3, platinum: 4, diamond: 4, pearl: 4, heartgold: 11, soulsilver: 11, black: 5, white: 5, 'black 2': 5, 'white 2': 5 };

const slugOf = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[♀]/g, '-f').replace(/[♂]/g, '-m').replace(/[.'’:]/g, '').replace(/\s+/g, '-');
const idCache = new Map<string, { id: number; name: string } | null>();
async function resolve(name: string) {
  const slug = slugOf(name);
  if (idCache.has(slug)) return idCache.get(slug)!;
  let p = await get(`https://pokeapi.co/api/v2/pokemon/${slug}/`);
  if (!p) { const s = await get(`https://pokeapi.co/api/v2/pokemon-species/${slug}/`); if (s) p = await get(s.varieties.find((v: any) => v.is_default).pokemon.url); }
  const out = p ? { id: p.id as number, name: p.name as string } : null;
  idCache.set(slug, out);
  return out;
}

const meta: any[] = [];
for (const file of readdirSync('data/romhacks').filter(f => f.endsWith('.json')).sort()) {
  const src = JSON.parse(readFileSync(`data/romhacks/${file}`, 'utf8'));
  const key: string = src.key;
  const missing = new Set<string>();
  const names: Record<number, string> = {};
  const areas = [];
  for (const a of src.areas || []) {
    const ids: number[] = [];
    for (const n of a.pokemon || []) {
      const r = await resolve(n);
      if (!r) { missing.add(n); continue; }
      if (!ids.includes(r.id)) ids.push(r.id);
      names[r.id] = r.name;
    }
    areas.push(ids.length ? { name: a.name, pokemon: ids.sort((x, y) => x - y) } : { name: a.name });
  }
  const changes: Record<number, any> = {};
  for (const c of src.speciesChanges || []) {
    const r = await resolve(c.species);
    if (!r) { missing.add(c.species); continue; }
    if (changes[r.id]) continue; // a second entry is a gender form (e.g. female Pyroar): keep the main one
    const ch: any = {};
    if (c.types?.length) ch.t = c.types.map((t: string) => t.toLowerCase());
    if (c.abilities?.length) ch.a = c.abilities.map((x: string) => slugOf(x));
    if (c.stats && Object.keys(c.stats).length) ch.s = c.stats;
    if (Object.keys(ch).length) changes[r.id] = ch;
  }
  writeFileSync(`data/nuzlocke-areas/${key}.json`, JSON.stringify({ game: key, areas, names, ...(Object.keys(changes).length ? { changes } : {}) }));
  const generation = src.mechanics === 'modern' ? 9 : BASE_GEN_ID[String(src.baseGame).toLowerCase()] || GEN_ID[src.mechanics] || 9;
  meta.push({
    key, name: src.name, version: src.version, base: src.baseGame, generation, typeGen: src.mechanics === 'modern' ? 9 : Number(String(src.mechanics).replace('gen', '')) || 9,
    slug: src.slug || key, caps: src.caps || [], capNotes: src.capNotes || '', sources: src.sources || [],
    // Type matchups the hack changes from its base game's chart: { attacking: { defending: multiplier } }
    ...(src.typeChartChanges?.length ? { chart: Object.fromEntries([...new Set<string>(src.typeChartChanges.map((c: any) => c.attack))].map(atk => [atk, Object.fromEntries(src.typeChartChanges.filter((c: any) => c.attack === atk).map((c: any) => [c.defend, c.multiplier]))])) } : {}),
  });
  console.log(key, `${areas.length} areas, ${Object.keys(names).length} Pokémon, ${Object.keys(changes).length} changed, ${(src.caps || []).length} caps`, missing.size ? `UNRESOLVED: ${[...missing].join(', ')}` : '');
}
meta.sort((a, b) => a.name.localeCompare(b.name));
writeFileSync('data/romhacks.json', JSON.stringify(meta, null, 1));

// The area files were just rewritten without catch-planner data: rebuild it (it reads them back)
await import('./build-catch-data');
