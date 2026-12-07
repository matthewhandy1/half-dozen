// Pokemon Showdown team text: reading it in and writing it out.
//
//   Nickname (Species) (F) @ Item
//   Ability: Intimidate
//   Level: 50
//   Tera Type: Fairy
//   EVs: 252 HP / 4 Atk / 252 SpD
//   Careful Nature
//   IVs: 0 Spe
//   - Move One
//
// Showdown matches moves, items and abilities loosely (it ignores case, spaces and
// punctuation), so those pass through as written. Species and form names differ
// between Showdown and PokeAPI, so those are translated both ways here.

import { PokemonData, PokemonTeam, SelectedMove, StatKey, StatSpread } from '../types';
import { NATURES } from '../constants';
import { getJson, fetchPokemon, fetchMoveDetails, fetchItemDescription } from './pokeApi';

export const STAT_KEYS: StatKey[] = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
export const STAT_LABELS: Record<StatKey, string> = {
  hp: 'HP', attack: 'Atk', defense: 'Def', 'special-attack': 'SpA', 'special-defense': 'SpD', speed: 'Spe',
};
const STAT_FROM_LABEL: Record<string, StatKey> = {
  hp: 'hp', atk: 'attack', def: 'defense', spa: 'special-attack', spd: 'special-defense', spe: 'speed',
};

export const MAX_EV = 252;
export const MAX_EV_TOTAL = 510;
export const TERA_TYPES = ['normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy', 'stellar'];

export const evOf = (p: Pick<PokemonData, 'evs'>, k: StatKey) => p.evs?.[k] ?? 0;
export const ivOf = (p: Pick<PokemonData, 'ivs'>, k: StatKey) => p.ivs?.[k] ?? 31;
export const evTotal = (evs?: StatSpread) => STAT_KEYS.reduce((sum, k) => sum + (evs?.[k] ?? 0), 0);

export const natureMultiplier = (nature: string | undefined, stat: StatKey) => {
  const n = nature ? NATURES[nature] : undefined;
  if (!n) return 1;
  if (n.increased === stat) return 1.1;
  if (n.decreased === stat) return 0.9;
  return 1;
};

// Final stat as the games work it out (Gen 3 onward)
export const calcStat = (stat: StatKey, base: number, p: Pick<PokemonData, 'evs' | 'ivs' | 'level' | 'selectedNature'>) => {
  const level = p.level || 100;
  const core = Math.floor(((2 * base + ivOf(p, stat) + Math.floor(evOf(p, stat) / 4)) * level) / 100);
  if (stat === 'hp') return base === 1 ? 1 : core + level + 10; // Shedinja always has 1 HP
  return Math.floor((core + 5) * natureMultiplier(p.selectedNature, stat));
};

const titleCase = (slug: string) => slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

// "Farfetch’d" -> "farfetchd", "Mr. Mime" -> "mr-mime", "Type: Null" -> "type-null", "Flabébé" -> "flabebe"
export const slugify = (name: string) => name
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/♀/g, '-f').replace(/♂/g, '-m')
  .replace(/['’.:%,]/g, '')
  .replace(/[\s_]+/g, '-')
  .replace(/[^a-z0-9-]/g, '')
  .replace(/-+/g, '-').replace(/^-|-$/g, '');

// ---------- Reading Showdown text ----------

export interface ShowdownSet {
  species: string;
  nickname?: string;
  gender?: 'M' | 'F';
  item?: string;
  ability?: string;
  level?: number;
  shiny?: boolean;
  teraType?: string;
  nature?: string;
  evs: StatSpread;
  ivs: StatSpread;
  moves: string[];
}

export interface ShowdownTeam {
  name?: string;
  format?: string;
  sets: ShowdownSet[];
}

const parseSpread = (text: string): StatSpread => {
  const out: StatSpread = {};
  for (const part of text.split('/')) {
    const m = part.trim().match(/^(\d+)\s+([A-Za-z]+)$/);
    const key = m && STAT_FROM_LABEL[m[2].toLowerCase()];
    if (m && key) out[key] = Number(m[1]);
  }
  return out;
};

const parseFirstLine = (line: string): ShowdownSet => {
  const set: ShowdownSet = { species: '', evs: {}, ivs: {}, moves: [] };
  const at = line.lastIndexOf(' @ ');
  if (at >= 0) { set.item = line.slice(at + 3).trim(); line = line.slice(0, at).trim(); }
  const g = line.match(/\s\((M|F)\)$/);
  if (g) { set.gender = g[1] as 'M' | 'F'; line = line.slice(0, -g[0].length).trim(); }
  const nick = line.match(/^(.*\S)\s+\(([^()]+)\)$/);
  if (nick) { set.nickname = nick[1]; set.species = nick[2].trim(); }
  else set.species = line.trim();
  return set;
};

/** Reads one or more sets; "=== [format] Name ===" lines start a new team. */
export function parseShowdown(text: string): ShowdownTeam[] {
  const teams: ShowdownTeam[] = [];
  let team: ShowdownTeam = { sets: [] };
  let set: ShowdownSet | null = null;

  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    const header = line.match(/^===\s*(?:\[([^\]]*)\]\s*)?(.*?)\s*===$/);
    if (header) {
      if (team.sets.length) teams.push(team);
      team = { format: header[1] || undefined, name: header[2] || undefined, sets: [] };
      set = null;
      continue;
    }
    if (!line) { set = null; continue; }
    if (!set) { set = parseFirstLine(line); team.sets.push(set); continue; }

    if (/^[-~]\s*/.test(line)) {
      let move = line.replace(/^[-~]\s*/, '').split(' / ')[0].trim();
      move = move.replace(/^Hidden Power\s*\[.*\]$/i, 'Hidden Power');
      if (move && set.moves.length < 4) set.moves.push(move);
      continue;
    }
    const nature = line.match(/^(\w+)\s+Nature$/i);
    if (nature) { set.nature = nature[1].charAt(0).toUpperCase() + nature[1].slice(1).toLowerCase(); continue; }
    const kv = line.match(/^([^:]+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, value] = kv;
    switch (key.trim().toLowerCase()) {
      case 'ability': set.ability = value.trim(); break;
      case 'level': { const n = parseInt(value, 10); if (n >= 1 && n <= 100) set.level = n; break; }
      case 'shiny': set.shiny = /^yes$/i.test(value.trim()); break;
      case 'tera type': set.teraType = value.trim().toLowerCase(); break;
      case 'evs': set.evs = parseSpread(value); break;
      case 'ivs': set.ivs = parseSpread(value); break;
    }
  }
  if (team.sets.length) teams.push(team);
  return teams.filter(t => t.sets.some(s => s.species));
}

// Showdown form name -> PokeAPI name, where they differ
const SPECIES_IN: Record<string, string> = {
  'indeedee-f': 'indeedee-female', 'meowstic-f': 'meowstic-female',
  'basculegion-f': 'basculegion-female', 'oinkologne-f': 'oinkologne-female',
  'tauros-paldea-combat': 'tauros-paldea-combat-breed', 'tauros-paldea-blaze': 'tauros-paldea-blaze-breed',
  'tauros-paldea-aqua': 'tauros-paldea-aqua-breed',
  'ogerpon-wellspring': 'ogerpon-wellspring-mask', 'ogerpon-hearthflame': 'ogerpon-hearthflame-mask',
  'ogerpon-cornerstone': 'ogerpon-cornerstone-mask',
  'necrozma-dusk-mane': 'necrozma-dusk', 'necrozma-dawn-wings': 'necrozma-dawn',
  'squawkabilly-blue': 'squawkabilly-blue-plumage', 'squawkabilly-yellow': 'squawkabilly-yellow-plumage',
  'squawkabilly-white': 'squawkabilly-white-plumage',
  'maushold-four': 'maushold-family-of-four',
  'greninja-bond': 'greninja-battle-bond',
};
// PokeAPI form ending -> Showdown form ending
const FORM_OUT: [RegExp, string][] = [
  [/^female$/, 'f'], [/^male$/, ''], [/-breed$/, ''], [/-mask$/, ''], [/-plumage$/, ''],
  [/^dusk$/, 'dusk-mane'], [/^dawn$/, 'dawn-wings'], [/^family-of-four$/, 'four'], [/^family-of-three$/, ''],
  [/^battle-bond$/, 'bond'],
];

const speciesIdFrom = (url: string) => url.split('/').filter(Boolean).pop();

/** Finds the PokeAPI name for a Showdown species name, or null. */
export async function resolveSpecies(name: string): Promise<string | null> {
  const slug = slugify(name);
  if (!slug) return null;
  const candidates = [SPECIES_IN[slug], slug].filter(Boolean) as string[];
  for (const c of candidates) {
    if (await getJson(`https://pokeapi.co/api/v2/pokemon/${c}`)) return c;
  }
  // Base species (e.g. "Urshifu", "Landorus") or a looks-only form (e.g. "Gastrodon-East"):
  // use the species' default form
  const bases = [slug, slug.split('-')[0]];
  for (const b of bases) {
    const species = await getJson(`https://pokeapi.co/api/v2/pokemon-species/${b}`);
    const def = species?.varieties?.find((v: any) => v.is_default)?.pokemon?.name;
    if (def) return def;
  }
  return null;
}

const blankMove = (): SelectedMove => ({ name: '', type: '', damageClass: '', power: null });

/** Turns one parsed set into a full team-slot Pokemon. Throws if the species isn't found. */
export async function pokemonFromSet(set: ShowdownSet, generation: number): Promise<PokemonData> {
  const id = await resolveSpecies(set.species);
  if (!id) throw new Error(`Unknown Pokemon "${set.species}"`);
  const base = await fetchPokemon(id, generation);

  const moves: SelectedMove[] = await Promise.all(set.moves.slice(0, 4).map(async name => {
    try {
      const d = await fetchMoveDetails(name);
      return { name: d.name, type: d.type, damageClass: d.damageClass, power: d.power };
    } catch {
      return { name, type: '', damageClass: '', power: null };
    }
  }));
  while (moves.length < 4) moves.push(blankMove());

  const abilitySlug = set.ability ? slugify(set.ability) : '';
  const nature = set.nature && NATURES[set.nature] ? set.nature : '';

  return {
    ...base,
    nickname: set.nickname && slugify(set.nickname) !== slugify(set.species) ? set.nickname : undefined,
    selectedAbility: abilitySlug || base.selectedAbility,
    selectedItem: set.item || '',
    selectedItemDescription: set.item ? await fetchItemDescription(set.item) : '',
    selectedNature: nature,
    selectedMoves: moves,
    evs: Object.keys(set.evs).length ? set.evs : undefined,
    ivs: Object.keys(set.ivs).length ? set.ivs : undefined,
    level: set.level && set.level !== 100 ? set.level : undefined,
    teraType: set.teraType && TERA_TYPES.includes(set.teraType) ? set.teraType : undefined,
    gender: set.gender,
    shiny: set.shiny || undefined,
  };
}

export interface ImportResult {
  teams: { name?: string; pokemon: PokemonData[] }[];
  failed: string[];
}

/** Reads Showdown text into teams of up to six. Sets that can't be read are listed in `failed`. */
export async function importShowdown(text: string, generation: number): Promise<ImportResult> {
  const parsed = parseShowdown(text);
  const failed: string[] = [];
  const teams: ImportResult['teams'] = [];
  for (const t of parsed) {
    // A pasted list without team headers is split into teams of six
    for (let i = 0; i < t.sets.length; i += 6) {
      const chunk = t.sets.slice(i, i + 6);
      const results = await Promise.allSettled(chunk.map(s => pokemonFromSet(s, generation)));
      const pokemon: PokemonData[] = [];
      results.forEach((r, j) => r.status === 'fulfilled' ? pokemon.push(r.value) : failed.push(chunk[j].species || '(blank)'));
      if (pokemon.length) teams.push({ name: t.name, pokemon });
    }
  }
  return { teams, failed };
}

// ---------- Writing Showdown text ----------

/** The species name Showdown expects, e.g. "Landorus-Therian", "Urshifu", "Indeedee-F". */
export async function showdownSpeciesName(p: PokemonData): Promise<string> {
  const data = await getJson(`https://pokeapi.co/api/v2/pokemon/${p.id}`);
  if (!data) return p.name;
  const species = await getJson(data.species.url);
  const speciesSlug: string = data.species.name;
  let display: string = species?.names?.find((n: any) => n.language.name === 'en')?.name || titleCase(speciesSlug);
  if (speciesSlug === 'nidoran-f') display = 'Nidoran-F';
  if (speciesSlug === 'nidoran-m') display = 'Nidoran-M';

  const pokemonSlug: string = data.name;
  if (data.is_default || !pokemonSlug.startsWith(speciesSlug + '-')) return display;
  let form = pokemonSlug.slice(speciesSlug.length + 1);
  if (form === 'gmax') return display; // Gigantamax is a flag in Showdown, not a form
  for (const [re, rep] of FORM_OUT) form = form.replace(re, rep);
  if (!form) return display;
  const formDisplay = form.split('-').map(w => w.length <= 1 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join('-');
  return `${display}-${formDisplay}`;
}

const spreadText = (p: PokemonData, kind: 'evs' | 'ivs') => STAT_KEYS
  .map(k => [k, kind === 'evs' ? evOf(p, k) : ivOf(p, k)] as const)
  .filter(([, v]) => (kind === 'evs' ? v !== 0 : v !== 31))
  .map(([k, v]) => `${v} ${STAT_LABELS[k]}`)
  .join(' / ');

export async function exportSet(p: PokemonData): Promise<string> {
  const species = await showdownSpeciesName(p);
  const nick = p.nickname && p.nickname.trim() && slugify(p.nickname) !== slugify(species) ? p.nickname.trim() : '';
  let first = nick ? `${nick} (${species})` : species;
  if (p.gender) first += ` (${p.gender})`;
  if (p.selectedItem) first += ` @ ${p.selectedItem}`;

  const lines = [first];
  if (p.selectedAbility) lines.push(`Ability: ${titleCase(p.selectedAbility)}`);
  if (p.level && p.level !== 100) lines.push(`Level: ${p.level}`);
  if (p.shiny) lines.push('Shiny: Yes');
  if (p.teraType) lines.push(`Tera Type: ${titleCase(p.teraType)}`);
  const evs = spreadText(p, 'evs');
  if (evs) lines.push(`EVs: ${evs}`);
  if (p.selectedNature) lines.push(`${p.selectedNature} Nature`);
  const ivs = spreadText(p, 'ivs');
  if (ivs) lines.push(`IVs: ${ivs}`);
  (p.selectedMoves || []).filter(m => m.name).forEach(m => lines.push(`- ${m.name}`));
  return lines.join('\n');
}

export async function exportTeam(team: PokemonTeam | PokemonData[]): Promise<string> {
  const members = (team as (PokemonData | null)[]).filter((p): p is PokemonData => !!p);
  const sets = await Promise.all(members.map(exportSet));
  return sets.join('\n\n') + (sets.length ? '\n' : '');
}

// ---------- Share-link fields ----------

/** Competitive fields for share links and codes (kept short). */
export const competitiveDNA = (p: PokemonData) => ({
  nt: p.selectedNature || null,
  e: p.evs || null,
  iv: p.ivs || null,
  l: p.level || null,
  tt: p.teraType || null,
  g: p.gender || null,
  s: p.shiny || null,
  bs: p.customStats || null,
  ca: p.customAbilities?.map(a => a.name) || null,
});

export const fromCompetitiveDNA = (dna: any): Partial<PokemonData> => ({
  selectedNature: dna.nt || '',
  evs: dna.e || undefined,
  ivs: dna.iv || undefined,
  level: dna.l || undefined,
  teraType: dna.tt || undefined,
  gender: dna.g || undefined,
  shiny: dna.s || undefined,
  customStats: dna.bs || undefined,
  customAbilities: Array.isArray(dna.ca) && dna.ca.length ? dna.ca.map((name: string) => ({ name: String(name), description: '' })) : undefined,
});
