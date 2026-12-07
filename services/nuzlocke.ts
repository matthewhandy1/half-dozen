import { NuzlockeRun, NuzlockeRules, RunPokemon, PokemonData } from '../types';
import { getJson } from './pokeApi';
import ROM_HACKS from '../data/romhacks.json';

export interface NuzlockeGame {
  key: string;
  name: string;
  generation: number; // GENERATIONS id (moves, type chart, Pokemon list)
  slug?: string; // guide page at /nuzlocke/<slug> (games with area and cap data)
  hack?: { version: string; base: string; sources: string[] }; // ROM hacks, from data/romhacks.json
}

export interface RomHackMeta { key: string; name: string; version: string; base: string; generation: number; slug: string; caps: { label: string; level: number; badge: number }[]; capNotes: string; sources: string[] }
export const ROM_HACK_LIST = ROM_HACKS as RomHackMeta[];

export const NUZLOCKE_GAMES: NuzlockeGame[] = [
  { key: 'rby', name: 'Red / Blue / Yellow', generation: 1, slug: 'red-blue-yellow' },
  { key: 'gsc', name: 'Gold / Silver / Crystal', generation: 2, slug: 'gold-silver-crystal' },
  { key: 'rse', name: 'Ruby / Sapphire / Emerald', generation: 3, slug: 'ruby-sapphire-emerald' },
  { key: 'frlg', name: 'FireRed / LeafGreen', generation: 10, slug: 'firered-leafgreen' },
  { key: 'dppt', name: 'Diamond / Pearl / Platinum', generation: 4, slug: 'diamond-pearl-platinum' },
  { key: 'hgss', name: 'HeartGold / SoulSilver', generation: 11, slug: 'heartgold-soulsilver' },
  { key: 'bw', name: 'Black / White', generation: 5, slug: 'black-white' },
  { key: 'b2w2', name: 'Black 2 / White 2', generation: 5, slug: 'black-2-white-2' },
  { key: 'xy', name: 'X / Y', generation: 6, slug: 'x-y' },
  { key: 'oras', name: 'Omega Ruby / Alpha Sapphire', generation: 12, slug: 'omega-ruby-alpha-sapphire' },
  { key: 'sm', name: 'Sun / Moon', generation: 7, slug: 'sun-moon' },
  { key: 'usum', name: 'Ultra Sun / Ultra Moon', generation: 7, slug: 'ultra-sun-ultra-moon' },
  { key: 'lgpe', name: "Let's Go Pikachu / Eevee", generation: 13, slug: 'lets-go-pikachu-eevee' },
  { key: 'swsh', name: 'Sword / Shield', generation: 8, slug: 'sword-shield' },
  { key: 'bdsp', name: 'Brilliant Diamond / Shining Pearl', generation: 14, slug: 'brilliant-diamond-shining-pearl' },
  { key: 'sv', name: 'Scarlet / Violet', generation: 9, slug: 'scarlet-violet' },
  ...ROM_HACK_LIST.map(h => ({ key: h.key, name: h.name, generation: h.generation, slug: h.slug, hack: { version: h.version, base: h.base, sources: h.sources } })),
  { key: 'other', name: 'Other / ROM hack', generation: 9 },
];

export const gameBySlug = (slug: string) => NUZLOCKE_GAMES.find(g => g.slug === slug) || null;
export const GUIDE_GAMES = NUZLOCKE_GAMES.filter(g => g.slug);

export const gameByKey = (key: string) => NUZLOCKE_GAMES.find(g => g.key === key) || NUZLOCKE_GAMES[NUZLOCKE_GAMES.length - 1];

export const DEFAULT_RULES: NuzlockeRules = {
  firstEncounterOnly: true,
  dupesClause: true,
  shinyClause: true,
  nicknames: true,
};

export const RULE_LABELS: Record<keyof NuzlockeRules, { label: string; help: string }> = {
  firstEncounterOnly: { label: 'First encounter only', help: 'Only the first Pokémon you meet in each area can be caught.' },
  dupesClause: { label: 'Dupes clause', help: "If the first encounter is from an evolution line you already have, you may keep looking in that area." },
  shinyClause: { label: 'Shiny clause', help: 'Shinies can always be caught, even outside the first encounter.' },
  nicknames: { label: 'Nickname everything', help: 'Every caught Pokémon gets a nickname.' },
};

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function createRun(name: string, gameKey: string, rules: NuzlockeRules): NuzlockeRun {
  const game = gameByKey(gameKey);
  return {
    id: newId(),
    name: name.trim() || `${game.name} Nuzlocke`,
    game: game.key,
    generation: game.generation,
    rules,
    status: 'active',
    badges: 0,
    createdAt: Date.now(),
    encounters: [],
    pokemon: [],
    party: [],
  };
}

export function toRunPokemon(p: PokemonData, metLocation: string, nickname?: string, metLevel?: number): RunPokemon {
  return {
    ...p,
    nickname: nickname?.trim() || p.nickname,
    level: metLevel && metLevel !== 100 ? metLevel : p.level,
    uid: newId(),
    metLocation,
    metLevel,
    caughtAt: Date.now(),
  };
}

export const isDead = (p: RunPokemon) => !!p.death;
export const alivePokemon = (run: NuzlockeRun) => run.pokemon.filter(p => !p.death);
export const deadPokemon = (run: NuzlockeRun) => run.pokemon.filter(p => p.death).sort((a, b) => (b.death!.at - a.death!.at));
export const partyPokemon = (run: NuzlockeRun) =>
  run.party.map(uid => run.pokemon.find(p => p.uid === uid && !p.death)).filter((p): p is RunPokemon => !!p);
export const boxPokemon = (run: NuzlockeRun) => alivePokemon(run).filter(p => !run.party.includes(p.uid));

export const runStats = (run: NuzlockeRun) => ({
  caught: run.pokemon.length,
  alive: alivePokemon(run).length,
  dead: deadPokemon(run).length,
  encounters: run.encounters.length,
  failed: run.encounters.filter(e => e.outcome !== 'caught').length,
});

/** Every species name in a Pokemon's evolution family (for the dupes clause). */
export async function evolutionFamily(speciesName: string): Promise<string[]> {
  const species = await getJson(`https://pokeapi.co/api/v2/pokemon-species/${speciesName}`);
  if (!species?.evolution_chain?.url) return [speciesName];
  const chain = await getJson(species.evolution_chain.url);
  if (!chain) return [speciesName];
  const names: string[] = [];
  const walk = (node: any) => { names.push(node.species.name); node.evolves_to.forEach(walk); };
  walk(chain.chain);
  return names;
}

/** Caught Pokemon (alive or dead) from the same evolution family, if any. */
export async function findDupe(run: NuzlockeRun, speciesName: string): Promise<RunPokemon | null> {
  const family = await evolutionFamily(speciesName);
  return run.pokemon.find(p => p.speciesName && family.includes(p.speciesName)) || null;
}

export const normalizeLocation = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Areas already used in this run (by caught, failed or missed encounters). */
export const usedLocations = (run: NuzlockeRun) => new Set(run.encounters.map(e => normalizeLocation(e.location)));

/** Stored copy: without the move list, stats and abilities, which are re-fetched when shown. */
export function miniaturizeRunPokemon<T extends PokemonData>(p: T): T {
  const { availableMoves, ...rest } = p;
  return { ...rest, stats: [], abilities: [] } as unknown as T;
}
