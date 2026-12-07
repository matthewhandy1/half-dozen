import { PokemonData, PokemonAbility, PokemonStat, StatSpread } from '../types';
import { STAT_KEYS } from './showdown';

// ROM hack edits: a Pokémon's own base stats and abilities, kept apart from the PokéAPI data
// (which is re-fetched on load), the same way customTypes overrides its types.

export const abilitySlug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');

/** Base stats with any edits applied. */
export const effectiveStats = (p: PokemonData): PokemonStat[] => {
  const edits = p.customStats;
  if (!edits || !Object.keys(edits).length) return p.stats || [];
  const base = p.stats || [];
  return STAT_KEYS.map(k => ({ name: k, value: edits[k] ?? base.find(s => s.name === k)?.value ?? 0 }));
};

/** The abilities this Pokémon can pick from: the edited list if it has one. */
export const effectiveAbilities = (p: PokemonData): PokemonAbility[] =>
  p.customAbilities?.length ? p.customAbilities : (p.abilities || []);

export const hasRomEdits = (p: PokemonData) =>
  !!(p.customStats && Object.keys(p.customStats).length) || !!p.customAbilities?.length || !!p.customTypes;

/** Drops edits that match the real data, so a "reset" by hand leaves nothing behind. */
export const cleanStatEdits = (p: PokemonData, edits: StatSpread): StatSpread | undefined => {
  const out: StatSpread = {};
  for (const k of STAT_KEYS) {
    const v = edits[k];
    if (v === undefined || Number.isNaN(v)) continue;
    if (p.stats?.length && p.stats.find(s => s.name === k)?.value === v) continue;
    out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
};
