import { NuzlockeRun, RunPokemon, SoulMon, SoulRun, SoulLinkView } from '../types';
import { gameByKey, normalizeLocation } from './nuzlocke';

// Soul Link: two trainers' runs, paired by area. When a Pokémon falls, its partner falls too.

export function buildSoulRun(run: NuzlockeRun): SoulRun {
  return {
    v: 1,
    name: run.name,
    game: run.game,
    gameName: gameByKey(run.game).name,
    status: run.status,
    badges: run.badges,
    mons: run.pokemon.map(p => ({
      uid: p.uid,
      id: p.id,
      name: p.name,
      nickname: p.nickname && p.nickname !== p.name ? p.nickname : undefined,
      level: p.level && p.level !== 100 ? p.level : p.metLevel,
      types: (p.types || []).map(String),
      inParty: run.party.includes(p.uid) || undefined,
      death: p.death ? { cause: p.death.cause, at: p.death.at } : undefined,
    })),
    encounters: run.encounters.map(e => ({ area: e.location, outcome: e.outcome, uid: e.pokemonUid })),
  };
}

export interface SoulPair {
  area: string;
  mine?: RunPokemon;
  myOutcome?: 'caught' | 'failed' | 'missed';
  theirs?: SoulMon;
  theirOutcome?: 'caught' | 'failed' | 'missed';
}

/** Every area either trainer has an encounter in, with both sides' results. */
export function soulPairs(run: NuzlockeRun, partner: SoulRun): SoulPair[] {
  const pairs = new Map<string, SoulPair>();
  const get = (area: string) => {
    const k = normalizeLocation(area);
    if (!pairs.has(k)) pairs.set(k, { area });
    return pairs.get(k)!;
  };
  for (const e of [...run.encounters].reverse()) { // oldest first, so the first encounter in an area wins
    const p = get(e.location);
    if (p.myOutcome) continue;
    p.myOutcome = e.outcome;
    p.mine = e.pokemonUid ? run.pokemon.find(m => m.uid === e.pokemonUid) : undefined;
  }
  for (const e of partner.encounters) {
    const p = get(e.area);
    if (p.theirOutcome) continue;
    p.theirOutcome = e.outcome;
    p.theirs = e.uid ? partner.mons.find(m => m.uid === e.uid) : undefined;
  }
  return [...pairs.values()];
}

/** The partner's Pokémon linked to one of mine (same area), if any. */
export function partnerOf(run: NuzlockeRun, partner: SoulRun, uid: string): SoulMon | undefined {
  const mine = run.encounters.find(e => e.pokemonUid === uid);
  if (!mine) return undefined;
  const theirs = partner.encounters.find(e => normalizeLocation(e.area) === normalizeLocation(mine.location) && e.uid);
  return theirs ? partner.mons.find(m => m.uid === theirs.uid) : undefined;
}

const monName = (m: { nickname?: string; name: string }) => m.nickname || m.name;

/**
 * Pass on the partner's new deaths: each linked Pokémon of mine that is still alive goes to the
 * graveyard. Deaths from before the link started, and ones already passed on, are skipped.
 */
export function applyPartnerDeaths(run: NuzlockeRun, partner: SoulRun, partnerName: string): { run: NuzlockeRun; fallen: string[] } {
  const link = run.soulLink;
  if (!link) return { run, fallen: [] };
  const applied = new Set(link.applied);
  const fallen: string[] = [];
  let pokemon = run.pokemon;
  let party = run.party;
  for (const theirs of partner.mons) {
    if (!theirs.death || applied.has(theirs.uid)) continue;
    applied.add(theirs.uid);
    if ((theirs.death.at || 0) < link.since) continue;
    const enc = partner.encounters.find(e => e.uid === theirs.uid);
    if (!enc) continue;
    const myEnc = [...run.encounters].reverse().find(e => normalizeLocation(e.location) === normalizeLocation(enc.area) && e.pokemonUid);
    const mine = myEnc ? pokemon.find(p => p.uid === myEnc.pokemonUid) : undefined;
    if (!mine || mine.death) continue;
    const cause = `Soul Link: ${partnerName}'s ${monName(theirs)} fell${theirs.death.cause ? ` (${theirs.death.cause})` : ''}`.slice(0, 140);
    pokemon = pokemon.map(p => p.uid === mine.uid ? { ...p, death: { cause, level: p.level && p.level !== 100 ? p.level : undefined, at: Date.now() } } : p);
    party = party.filter(u => u !== mine.uid);
    fallen.push(mine.nickname || mine.name);
  }
  if (applied.size === link.applied.length) return { run, fallen };
  return { run: { ...run, pokemon, party, soulLink: { ...link, applied: [...applied] } }, fallen };
}

async function call(method: string, url: string, body?: object) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}
export const startSoulLink = (run: NuzlockeRun) => call('POST', '/api/soul-link', { snapshot: buildSoulRun(run) });
export const joinSoulLink = (run: NuzlockeRun, code: string) => call('POST', '/api/soul-link/join', { code, snapshot: buildSoulRun(run) });
export const syncSoulLink = (run: NuzlockeRun, id: string) => call('PUT', `/api/soul-link/${id}`, { snapshot: buildSoulRun(run) });
export const endSoulLink = (id: string) => call('DELETE', `/api/soul-link/${id}`);
export type { SoulLinkView };
