/**
 * Builds data/nuzlocke-areas/<game>.json: the areas of each game in rough story
 * order, with the Pokémon that can be found in each. Run it again only if
 * PokéAPI's encounter data changes:  npx tsx scripts/build-nuzlocke-areas.ts
 *
 * Routes come first in number order, then every other place A-Z (in the
 * Johto games, all of Johto before Kanto). (Story order
 * can't be worked out from PokéAPI.) Areas are whole locations (Mt. Moon, not
 * Mt. Moon B1F), the usual Nuzlocke rule.
 * PokéAPI has no encounter data for BDSP or Scarlet/Violet, so those list the
 * region's locations (Diamond/Pearl's areas for BDSP) without Pokémon.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';

const CACHE = '.scratch/pokeapi-cache';
const OUT = 'data/nuzlocke-areas';
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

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
const enName = (o: any) => (o.names?.find((n: any) => n.language.name === 'en')?.name || o.name).replace(/’/g, "'");

// Game key -> PokéAPI versions with encounter data.
const GAMES: Record<string, string[]> = {
  rby: ['red', 'blue', 'yellow'],
  gsc: ['gold', 'silver', 'crystal'],
  rse: ['ruby', 'sapphire', 'emerald'],
  frlg: ['firered', 'leafgreen'],
  dppt: ['diamond', 'pearl', 'platinum'],
  hgss: ['heartgold', 'soulsilver'],
  bw: ['black', 'white'],
  b2w2: ['black-2', 'white-2'],
  xy: ['x', 'y'],
  oras: ['omega-ruby', 'alpha-sapphire'],
  sm: ['sun', 'moon'],
  usum: ['ultra-sun', 'ultra-moon'],
  lgpe: ['lets-go-pikachu', 'lets-go-eevee'],
  swsh: ['sword', 'shield', 'the-isle-of-armor-sword', 'the-isle-of-armor-shield', 'the-crown-tundra-sword', 'the-crown-tundra-shield'],
};

const list = await get('https://pokeapi.co/api/v2/location-area?limit=2000');
const areas = await pool(list.results, 12, (a: any) => get(a.url));
const locCache = new Map<string, any>();
for (const a of areas) if (!locCache.has(a.location.url)) locCache.set(a.location.url, await get(a.location.url));

// PokéAPI has a few placeholder names ("johto-pokemart", "Unknown; all bugs").
const isRealName = (n: string) => /^[A-Z0-9]/.test(n) && !n.includes(';') && !/^[a-z0-9-]+$/.test(n);
const routeNo = (n: string) => { const m = n.match(/^(?:Sea )?Route (\d+)/); return m ? Number(m[1]) : null; };
const byArea = (a: string, b: string) => {
  const ra = routeNo(a), rb = routeNo(b);
  if (ra !== null && rb !== null) return ra - rb || a.localeCompare(b);
  if (ra !== null) return -1;
  if (rb !== null) return 1;
  return a.localeCompare(b, 'en', { numeric: true });
};

const HOME_REGION: Record<string, string> = { gsc: 'johto', hgss: 'johto' };

type Loc = { name: string; region: string; ids: Set<number>; names: Map<number, string> };

for (const [game, versions] of Object.entries(GAMES)) {
  const locs = new Map<string, Loc>();
  for (const a of areas) {
    for (const pe of a.pokemon_encounters) {
      for (const vd of pe.version_details) {
        if (!versions.includes(vd.version.name)) continue;
        const loc = locCache.get(a.location.url);
        const name = enName(loc);
        const l = locs.get(name) || { name, region: loc.region?.name || '', ids: new Set(), names: new Map() };
        const id = idOf(pe.pokemon.url);
        l.ids.add(id); l.names.set(id, pe.pokemon.name);
        locs.set(name, l);
      }
    }
  }
  // Johto games: Johto first, then the Kanto post-game.
  const home = HOME_REGION[game];
  const rank = (l: Loc) => (home && l.region !== home ? 1 : 0);
  const sorted = [...locs.values()].filter(l => isRealName(l.name)).sort((x, y) => rank(x) - rank(y) || byArea(x.name, y.name));
  const names: Record<number, string> = {};
  for (const l of sorted) for (const [id, n] of l.names) names[id] = n;
  const out = { game, areas: sorted.map(l => ({ name: l.name, pokemon: [...l.ids].sort((a, b) => a - b) })), names };
  writeFileSync(`${OUT}/${game}.json`, JSON.stringify(out));
  console.log(game, sorted.length, 'areas');
}

// Region locations only (no encounter data in PokéAPI).
async function regionOnly(game: string, region: string, fromGame?: string) {
  let names: string[];
  if (fromGame) {
    names = JSON.parse(readFileSync(`${OUT}/${fromGame}.json`, 'utf8')).areas.map((a: any) => a.name);
  } else {
    const r = await get(`https://pokeapi.co/api/v2/region/${region}`);
    const locs = await pool(r.locations, 12, (l: any) => get(l.url));
    names = locs.map(enName).filter(isRealName).sort(byArea);
  }
  writeFileSync(`${OUT}/${game}.json`, JSON.stringify({ game, areas: names.map(name => ({ name })), names: {} }));
  console.log(game, names.length, 'areas (names only)');
}
await regionOnly('bdsp', 'sinnoh', 'dppt');
await regionOnly('sv', 'paldea');
