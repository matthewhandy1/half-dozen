
export interface PokemonStat {
  name: string;
  value: number;
}

export interface PokemonType {
  name: string;
  color: string;
}

export interface PokemonAbility {
  name: string;
  description: string;
}

export interface MoveDetails {
  name: string;
  type: string;
  power: number | null;
  accuracy: number | null;
  pp: number;
  damageClass: string;
  effect: string;
}

export interface SelectedMove {
  name: string;
  type: string;
  damageClass: string;
  power: number | null;
}

export type StatKey = 'hp' | 'attack' | 'defense' | 'special-attack' | 'special-defense' | 'speed';
export type StatSpread = Partial<Record<StatKey, number>>;

export interface PokemonData {
  id: number;
  name: string;
  nickname?: string;
  sprite: string;
  types: PokemonType[];
  stats: PokemonStat[]; // Can be empty in storage
  abilities: PokemonAbility[]; // Can be empty in storage
  availableMoves?: string[]; // Optional in storage to save massive space
  selectedMoves: SelectedMove[]; 
  selectedAbility?: string;
  selectedNature?: string;
  selectedItem?: string;
  selectedItemDescription?: string;
  customTypes?: string[]; 
  // ROM hack edits (see services/romHack.ts): base stats and abilities that replace the official ones
  customStats?: StatSpread;
  customAbilities?: PokemonAbility[];
  // Competitive set (Showdown fields). Missing EVs count as 0, IVs as 31, level as 100.
  evs?: StatSpread;
  ivs?: StatSpread;
  level?: number;
  teraType?: string;
  gender?: 'M' | 'F';
  shiny?: boolean;
  speciesColor?: string;
  speciesName?: string;
  dominantColors?: string[];
}

export interface BoxPokemon extends PokemonData {
  instanceId: string;
}

export type PokemonTeam = (PokemonData | null)[];

export interface SavedTeam {
  id: string;
  name: string;
  pokemon: PokemonTeam;
  timestamp: number;
}

export interface SavedEnemyTeam {
  id: string;
  name: string;
  pokemon: (Partial<PokemonData> | null)[];
  timestamp: number;
  avatar?: string;
  region?: string;
  isLegacy?: boolean;
}

export interface UserProfile {
  name: string;
  trainerClass: string;
  joinedAt: number;
  trainerId: string;
  avatar: string;
}

// ---------- Nuzlocke tracker ----------

export interface NuzlockeDeath {
  level?: number;
  cause: string;      // e.g. "Crit from Whitney's Miltank"
  location?: string;  // where it fell
  at: number;         // timestamp
}

// A Pokemon caught during a run. Lives in that run's own Box, party or graveyard.
export interface RunPokemon extends PokemonData {
  uid: string;
  metLocation: string;
  metLevel?: number;
  caughtAt: number;
  death?: NuzlockeDeath; // set = in the graveyard
}

export type EncounterOutcome = 'caught' | 'failed' | 'missed';

export interface NuzlockeEncounter {
  id: string;
  location: string;
  outcome: EncounterOutcome;
  species?: string;     // what was found (also for failed encounters)
  pokemonUid?: string;  // the RunPokemon, when caught
  at: number;
}

export interface NuzlockeRules {
  firstEncounterOnly: boolean;
  dupesClause: boolean;
  shinyClause: boolean;
  nicknames: boolean;
}

export interface NuzlockeRun {
  id: string;
  name: string;
  game: string;        // key into NUZLOCKE_GAMES
  generation: number;  // GENERATIONS id used for moves and type chart
  rules: NuzlockeRules;
  status: 'active' | 'won' | 'wiped';
  badges: number;
  capIndex?: number; // level cap chosen by hand; unset = follow the badge count
  share?: { id: string; token: string }; // public link at /r/<id>; the token lets this run update it
  soulLink?: { id: string; role: 'host' | 'guest'; since: number; applied: string[] }; // applied = partner deaths already passed on
  createdAt: number;
  endedAt?: number;
  encounters: NuzlockeEncounter[];
  pokemon: RunPokemon[];
  party: string[];     // RunPokemon uids, up to 6, in order
}

export interface MasterSyncPackage {
  profile: UserProfile;
  team: PokemonTeam;
  box: BoxPokemon[];
  teams: SavedTeam[];
  enemyTeams: SavedEnemyTeam[];
  nuzlockes?: NuzlockeRun[];
  version: string;
}

export interface User {
  id: number;
  email: string;
  name?: string;
  avatar?: string;
  wrapped?: boolean; // Half Dozen Wrapped counts are kept (opt-out in the Vault)
}

// What the account can use (from /api/auth/me). Limits only apply once memberships launch.
export interface Access {
  full: boolean;
  founder: boolean;
  supporter: boolean;
  supporterUntil: string | null;
  kofiEmail: string | null;
  limitsLive: boolean;
  limits: { teams: number; nuzlockes: number };
  supportUrl: string;
}

export interface AuthState {
  user: User | null;
  loading: boolean;
}

// Public copy of a Nuzlocke run, shown at /r/<id>. Built by services/runShare.ts.
export interface SharedRunMon {
  id: number; // PokéAPI Pokemon id (for the sprite)
  name: string;
  nickname?: string;
  level?: number;
  shiny?: boolean;
  types: string[];
  met: string;
  item?: string;
  death?: { cause: string; location?: string; level?: number };
}
export interface SharedRun {
  v: 1;
  name: string;
  game: string;
  gameName: string;
  status: 'active' | 'won' | 'wiped';
  badges: number;
  rules: string[];
  createdAt: number;
  endedAt?: number;
  stats: { caught: number; alive: number; dead: number; encounters: number };
  cap?: { label: string; level: number };
  party: SharedRunMon[];
  box: SharedRunMon[];
  dead: SharedRunMon[];
}

// A run as sent to a Soul Link partner. Built by services/soulLink.ts.
export interface SoulMon {
  uid: string;
  id: number;
  name: string;
  nickname?: string;
  level?: number;
  types: string[];
  inParty?: boolean;
  death?: { cause: string; at?: number };
}
export interface SoulRun {
  v: 1;
  name: string;
  game: string;
  gameName: string;
  status: 'active' | 'won' | 'wiped';
  badges: number;
  mons: SoulMon[];
  encounters: { area: string; outcome: 'caught' | 'failed' | 'missed'; uid?: string }[];
}
export interface SoulLinkView {
  id: string;
  role: 'host' | 'guest';
  code?: string;
  partner: { name: string; run: SoulRun; updatedAt: number } | null;
}
