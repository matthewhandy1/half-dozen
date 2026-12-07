import { NuzlockeRun, RunPokemon } from '../types';
import { GameAreas, CatchMon } from './nuzlockeAreas';
import { getChartForGen, getTypesForGen } from '../constants';
import { normalizeLocation, usedLocations } from './nuzlocke';
import { formatName } from './pokeApi';

// Catch planner: what can still be caught in a run's unused areas (free), and which of those
// would best patch the party's weak spots (Premium).

export interface Catchable {
  id: number;
  name: string;
  types: string[];
  bst: number;
  areas: string[];     // unused areas it can be found in, in area-list order
  family: number;
  legendary: boolean;
  firstArea: number;   // index of its first unused area, for sorting
  evolvesTo: { id: number; name: string; types: string[]; bst: number }[];
  alsoAs: string[];    // other members of its family found in unused areas (e.g. Metapod for Caterpie)
}

/** Pokémon found in areas without an encounter yet; with the dupes clause, families already caught are left out. */
export function catchableNow(run: NuzlockeRun, data: GameAreas): Catchable[] {
  if (!data.mons) return [];
  const used = usedLocations(run);
  const owned = new Set<number>();
  if (run.rules.dupesClause && data.families) {
    const caught = new Set(run.pokemon.map(p => p.speciesName).filter(Boolean) as string[]);
    for (const [fid, names] of Object.entries(data.families)) if (names.some(n => caught.has(n))) owned.add(Number(fid));
  }
  const byId = new Map<number, Catchable>();
  data.areas.forEach((a, idx) => {
    if (used.has(normalizeLocation(a.name))) return;
    for (const id of a.pokemon || []) {
      const m = data.mons![id];
      if (!m || owned.has(m.f)) continue;
      let c = byId.get(id);
      if (!c) {
        c = {
          id, name: formatName(data.names[id] || String(id)), types: m.t, bst: m.b, areas: [], firstArea: idx, family: m.f, legendary: !!m.l,
          evolvesTo: (m.e || []).map(e => ({ id: e.i, name: formatName(e.n), types: e.t, bst: e.b })), alsoAs: [],
        };
        byId.set(id, c);
      }
      c.areas.push(a.name);
    }
  });
  // One row per family: the earliest stage found, with the others' areas folded in
  const byFamily = new Map<number, Catchable>();
  for (const c of [...byId.values()].sort((x, y) => x.bst - y.bst || x.id - y.id)) {
    const head = byFamily.get(c.family);
    if (!head) { byFamily.set(c.family, c); continue; }
    head.alsoAs.push(c.name);
    for (const a of c.areas) if (!head.areas.includes(a)) head.areas.push(a);
    head.firstArea = Math.min(head.firstArea, c.firstArea);
  }
  const order = new Map(data.areas.map((a, i) => [a.name, i]));
  for (const c of byFamily.values()) c.areas.sort((a, b) => order.get(a)! - order.get(b)!);
  return [...byFamily.values()].sort((x, y) => x.firstArea - y.firstArea || x.id - y.id);
}

const typesOf = (p: RunPokemon) => (p.customTypes ? p.customTypes.filter(t => t && t !== 'none') : p.types.map(t => t.name));

export interface WeakSpot { type: string; weak: number; resist: number }

/** Attacking types that hit at least two party members (one, for a party of one or two) super-effectively and few resist. */
export function partyWeakSpots(party: RunPokemon[], generation: number, hack?: string): WeakSpot[] {
  if (!party.length) return [];
  const chart = getChartForGen(generation, hack);
  const types = getTypesForGen(generation);
  const need = party.length <= 2 ? 1 : 2;
  const mult = (atk: string, def: string[]) => def.reduce((m, d) => m * (chart[atk]?.[d] ?? 1), 1);
  return types.map(type => {
    let weak = 0, resist = 0;
    for (const p of party) { const m = mult(type, typesOf(p)); if (m > 1) weak++; else if (m < 1) resist++; }
    return { type, weak, resist };
  }).filter(s => s.weak >= need && s.weak > s.resist).sort((a, b) => b.weak - a.weak || a.resist - b.resist);
}

export interface Pick extends Catchable {
  score: number;
  as: { name: string; types: string[]; bst: number; evolved: boolean }; // the form it was judged as
  covers: string[];   // weak spots it resists
  worsens: string[];  // weak spots it is also weak to
  newHits: string[];  // types its own types hit super-effectively that the party's types don't
}

/** Catchable Pokémon ranked by how well they (or what they evolve into) patch the party's weak spots.
 *  Legendaries are left out (usually one-off, late-game catches), and each family appears once. */
export function rankPicks(catchable: Catchable[], party: RunPokemon[], generation: number, limit = 8, hack?: string): Pick[] {
  const chart = getChartForGen(generation, hack);
  const allTypes = getTypesForGen(generation);
  const mult = (atk: string, def: string[]) => def.reduce((m, d) => m * (chart[atk]?.[d] ?? 1), 1);
  const spots = partyWeakSpots(party, generation, hack);
  const partyTypes = party.map(typesOf);
  const typeCount = new Map<string, number>();
  partyTypes.flat().forEach(t => typeCount.set(t, (typeCount.get(t) || 0) + 1));
  const partyHits = new Set(allTypes.filter(def => partyTypes.some(ts => ts.some(a => (chart[a]?.[def] ?? 1) > 1))));

  const judge = (types: string[], bst: number) => {
    const covers = spots.filter(s => mult(s.type, types) < 1).map(s => s.type);
    const worsens = spots.filter(s => mult(s.type, types) > 1).map(s => s.type);
    const immune = spots.filter(s => mult(s.type, types) === 0).length;
    const newHits = allTypes.filter(def => !partyHits.has(def) && types.some(a => (chart[a]?.[def] ?? 1) > 1));
    const overlap = types.filter(t => (typeCount.get(t) || 0) >= 2).length;
    const score = covers.length * 2 + immune - worsens.length * 1.5 + Math.min(newHits.length, 4) * 0.75 - overlap * 0.5 + (bst - 450) / 60;
    return { score, covers, worsens, newHits };
  };

  return catchable.filter(c => !c.legendary).map(c => {
    const forms = [{ name: c.name, types: c.types, bst: c.bst, evolved: false }, ...c.evolvesTo.filter(e => e.name !== c.name).map(e => ({ name: e.name, types: e.types, bst: e.bst, evolved: true }))];
    const judged = forms.map(f => ({ f, j: judge(f.types, f.bst) })).sort((a, b) => b.j.score - a.j.score)[0];
    return { ...c, score: judged.j.score, as: judged.f, covers: judged.j.covers, worsens: judged.j.worsens, newHits: judged.j.newHits };
  }).sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
