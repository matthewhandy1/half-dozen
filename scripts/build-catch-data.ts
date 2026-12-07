/**
 * Adds catch-planner data to data/nuzlocke-areas/<game>.json (run after build-nuzlocke-areas.ts):
 *   mons:     { [pokemonId]: { t: types in that game, b: base stat total, f: family id, l?: legendary, e?: final evolutions } }
 *   families: { [familyId]: species names in the family }   (for the dupes clause)
 * Types follow the game's generation (PokéAPI past_types), and evolutions only count if the
 * evolved species exists in that game's generation.  npx tsx scripts/build-catch-data.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'fs';

const CACHE = '.scratch/pokeapi-cache';
const OUT = 'data/nuzlocke-areas';
mkdirSync(CACHE, { recursive: true });

async function get(url: string): Promise<any> {
  const f = `${CACHE}/${url.replace(/[^a-z0-9]+/gi, '_')}.json`;
  if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url);
    if (r.ok) { const j = await r.json(); writeFileSync(f, JSON.stringify(j)); return j; }
    await new Promise(res => setTimeout(res, 1000 * (i + 1)));
  }
  throw new Error(`Failed: ${url}`);
}
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
const idOf = (url: string) => Number(url.split('/').filter(Boolean).pop());
const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };
const genNo = (name: string) => ROMAN[name.replace('generation-', '')] || 99;

// Game key -> generation (for types and which evolutions exist). Let's Go only has Kanto's 151 + Meltan.
const GAME_GEN: Record<string, number> = { rby: 1, gsc: 2, rse: 3, frlg: 3, dppt: 4, hgss: 4, bw: 5, b2w2: 5, xy: 6, oras: 6, sm: 7, usum: 7, lgpe: 1, swsh: 8 };
const TYPE_GEN: Record<string, number> = { lgpe: 7 };
// ROM hacks (data/romhacks.json): their own generation, and their changed types/stats override PokéAPI's
for (const h of JSON.parse(readFileSync('data/romhacks.json', 'utf8'))) { GAME_GEN[h.key] = h.typeGen; TYPE_GEN[h.key] = h.typeGen; }
const bstOfStats = (s: Record<string, number>) => Object.values(s).reduce((n, v) => n + v, 0);

const typesIn = (p: any, gen: number): string[] => {
  // past_types: types a Pokémon had up to and including that generation
  const past = (p.past_types || []).map((x: any) => ({ g: genNo(x.generation.name), t: x.types })).filter((x: any) => x.g >= gen).sort((a: any, b: any) => a.g - b.g)[0];
  return (past ? past.t : p.types).sort((a: any, b: any) => a.slot - b.slot).map((t: any) => t.type.name);
};
const bstOf = (p: any) => p.stats.reduce((n: number, s: any) => n + s.base_stat, 0);

for (const file of readdirSync(OUT).filter(f => f.endsWith('.json'))) {
  const game = file.replace('.json', '');
  const gen = GAME_GEN[game];
  const data = JSON.parse(readFileSync(`${OUT}/${file}`, 'utf8'));
  const ids: number[] = [...new Set<number>(data.areas.flatMap((a: any) => a.pokemon || []))];
  if (!gen || !ids.length) { delete data.mons; delete data.families; writeFileSync(`${OUT}/${file}`, JSON.stringify(data)); console.log(game, 'skipped'); continue; }
  const typeGen = TYPE_GEN[game] || gen;
  const changes: Record<number, any> = data.changes || {};
  const withChanges = (id: number, t: string[], b: number) => ({ t: changes[id]?.t || t, b: changes[id]?.s ? bstOfStats(changes[id].s) : b });
  const mons: Record<number, any> = {};
  const families: Record<number, string[]> = {};
  await pool(ids, 12, async id => {
    const p = await get(`https://pokeapi.co/api/v2/pokemon/${id}/`);
    const species = await get(p.species.url);
    const chainId = species.evolution_chain ? idOf(species.evolution_chain.url) : -species.id;
    const m: any = { ...withChanges(id, typesIn(p, typeGen), bstOf(p)), f: chainId };
    if (species.is_legendary || species.is_mythical) m.l = 1;
    if (species.evolution_chain) {
      const chain = await get(species.evolution_chain.url);
      // Find this species' node, then the last stages below it that exist in this game's generation
      const exists = async (node: any) => {
        const sid = idOf(node.species.url);
        if (game === 'lgpe') return sid <= 151;
        const s = await get(`https://pokeapi.co/api/v2/pokemon-species/${sid}/`);
        return genNo(s.generation.name) <= gen;
      };
      const all: string[] = [];
      const walk = (n: any) => { all.push(n.species.name); n.evolves_to.forEach(walk); };
      walk(chain.chain);
      families[chainId] = all;
      const find = (n: any): any => n.species.name === species.name ? n : n.evolves_to.map(find).find(Boolean);
      const node = find(chain.chain);
      const finals: any[] = [];
      const down = async (n: any) => {
        const kids = [];
        for (const k of n.evolves_to) if (await exists(k)) kids.push(k);
        if (!kids.length) { if (n !== node) finals.push(n); return; }
        for (const k of kids) await down(k);
      };
      // Regional forms (ids over 10000) keep their own data: their evolutions are other forms
      if (node && id < 10000) await down(node);
      if (finals.length) {
        m.e = [];
        for (const f of finals) {
          const fp = await get(`https://pokeapi.co/api/v2/pokemon/${idOf(f.species.url)}/`);
          m.e.push({ i: fp.id, n: fp.name, ...withChanges(fp.id, typesIn(fp, typeGen), bstOf(fp)) });
        }
      }
    } else families[chainId] = [species.name];
    mons[id] = m;
  });
  data.mons = mons;
  data.families = families;
  writeFileSync(`${OUT}/${file}`, JSON.stringify(data));
  console.log(game, Object.keys(mons).length, 'Pokémon', (JSON.stringify(data).length / 1024).toFixed(0) + ' KB');
}
