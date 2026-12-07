/// <reference types="vite/client" />
import { useEffect, useState } from 'react';

// Built by scripts/build-nuzlocke-areas.ts. Each game's file is its own chunk, loaded when a run opens.
export interface CatchMon {
  t: string[];  // types in this game
  b: number;    // base stat total
  f: number;    // evolution family id (see families)
  l?: 1;        // legendary or mythical
  e?: { i: number; n: string; t: string[]; b: number }[]; // last evolutions that exist in this game
}
export interface GameAreas {
  areas: { name: string; pokemon?: number[] }[];
  names: Record<number, string>; // Pokemon id -> PokéAPI name
  mons?: Record<number, CatchMon>; // catch-planner data (scripts/build-catch-data.ts)
  families?: Record<number, string[]>; // family id -> species names
  changes?: Record<number, HackChange>; // ROM hacks: Pokémon whose types, abilities or base stats differ
}
export interface HackChange { t?: string[]; a?: string[]; s?: Partial<Record<string, number>> }

const files = import.meta.glob<GameAreas>('../data/nuzlocke-areas/*.json', { import: 'default' });
const cache = new Map<string, Promise<GameAreas | null>>();

export function loadGameAreas(gameKey: string): Promise<GameAreas | null> {
  const load = files[`../data/nuzlocke-areas/${gameKey}.json`];
  if (!load) return Promise.resolve(null);
  if (!cache.has(gameKey)) cache.set(gameKey, load().catch(() => { cache.delete(gameKey); return null; }));
  return cache.get(gameKey)!;
}

/** The game's areas, or null while loading and for games without a list (ROM hacks). */
export function useGameAreas(gameKey: string): GameAreas | null {
  const [data, setData] = useState<GameAreas | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    loadGameAreas(gameKey).then(d => { if (live) setData(d); });
    return () => { live = false; };
  }, [gameKey]);
  return data;
}

/** Areas every run has besides the map: the starter and other gifts. */
export const EXTRA_AREAS = ['Starter'];
