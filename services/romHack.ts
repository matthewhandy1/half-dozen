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

/** Warning for Showdown text, which has no place for edited stats or types (null if nothing is edited). */
export const showdownEditNote = (team: (PokemonData | null)[]): string | null => {
  const edited = team.filter((p): p is PokemonData => !!p && hasRomEdits(p));
  if (!edited.length) return null;
  const names = edited.map(p => p.nickname || p.name).join(', ');
  const statsOrTypes = edited.some(p => (p.customStats && Object.keys(p.customStats).length) || p.customTypes);
  const abilities = edited.some(p => p.customAbilities?.length);
  return [
    `ROM hack edits on ${names}.`,
    statsOrTypes && "Showdown text can't hold edited base stats or types, so Showdown and damage calculators will use the official ones; change them by hand in the calculator.",
    abilities && "Edited abilities are included and work in damage calculators, but Showdown's Teambuilder may say they aren't legal.",
  ].filter(Boolean).join(' ');
};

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

/** A ROM hack's own types, abilities and base stats for this species, as edits (keeps the player's own picks). */
export const applyHackChange = <T extends PokemonData>(p: T, change?: { t?: string[]; a?: string[]; s?: Partial<Record<string, number>> }): T => {
  if (!change) return p;
  const out: T = { ...p };
  if (change.t?.length) out.customTypes = change.t;
  if (change.s) out.customStats = change.s as StatSpread;
  if (change.a?.length) {
    out.customAbilities = change.a.map(name => ({ name, description: p.abilities?.find(x => x.name === name)?.description || '' }));
    if (!change.a.includes(out.selectedAbility || '')) out.selectedAbility = change.a[0];
  }
  return out;
};
