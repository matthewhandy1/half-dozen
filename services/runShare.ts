import { NuzlockeRun, RunPokemon, SharedRun, SharedRunMon } from '../types';
import { gameByKey, partyPokemon, boxPokemon, deadPokemon, runStats, RULE_LABELS } from './nuzlocke';
import { LEVEL_CAPS, currentCapIndex } from './nuzlockeCaps';

// Box and graveyard are capped so a long run still fits in one link.
const MAX_BOX = 60;
const MAX_DEAD = 80;

const mon = (p: RunPokemon): SharedRunMon => ({
  id: p.id,
  name: p.name,
  nickname: p.nickname && p.nickname !== p.name ? p.nickname : undefined,
  level: p.level && p.level !== 100 ? p.level : p.metLevel,
  shiny: p.shiny || undefined,
  types: (p.types || []).map(String),
  met: p.metLocation,
  item: p.selectedItem || undefined,
  death: p.death ? { cause: p.death.cause, location: p.death.location, level: p.death.level } : undefined,
});

export function buildSharedRun(run: NuzlockeRun): SharedRun {
  const caps = LEVEL_CAPS[run.game] || [];
  const cap = caps.length ? caps[currentCapIndex(run, caps)] : undefined;
  const { caught, alive, dead, encounters } = runStats(run);
  return {
    v: 1,
    name: run.name,
    game: run.game,
    gameName: gameByKey(run.game).name,
    status: run.status,
    badges: run.badges,
    rules: (Object.keys(RULE_LABELS) as (keyof typeof RULE_LABELS)[]).filter(k => run.rules[k]).map(k => RULE_LABELS[k].label),
    createdAt: run.createdAt,
    endedAt: run.endedAt,
    stats: { caught, alive, dead, encounters },
    cap: cap && run.status === 'active' ? { label: cap.label, level: cap.level } : undefined,
    party: partyPokemon(run).map(mon),
    box: boxPokemon(run).slice(0, MAX_BOX).map(mon),
    dead: deadPokemon(run).slice(0, MAX_DEAD).map(mon),
  };
}

export const runShareUrl = (id: string) => `${window.location.origin}/r/${id}`;

export const artworkUrl = (id: number, shiny?: boolean) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? 'shiny/' : ''}${id}.png`;

async function call(method: string, url: string, body?: object) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

export const createRunShare = (snapshot: SharedRun) => call('POST', '/api/run-share', { snapshot });
export const updateRunShare = (share: { id: string; token: string }, snapshot: SharedRun) => call('PUT', `/api/run-share/${share.id}`, { token: share.token, snapshot });
export const deleteRunShare = (share: { id: string; token: string }) => call('DELETE', `/api/run-share/${share.id}`, { token: share.token });
export const loadRunShare = (id: string) => call('GET', `/api/run-share/${id}`);
