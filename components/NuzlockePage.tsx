import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from './Modal';
import { notify, confirmAction } from './Notice';
import { PokemonCard } from './PokemonCard';
import { PokemonPickerModal } from './PokemonPickerModal';
import { BoxPokemon, NuzlockeRun, NuzlockeRules, PokemonData, RunPokemon, EncounterOutcome } from '../types';
import { fetchPokemon, formatName, fetchAbilityDescription } from '../services/pokeApi';
import { useGameAreas, EXTRA_AREAS, GameAreas } from '../services/nuzlockeAreas';
import { LEVEL_CAPS, currentCapIndex } from '../services/nuzlockeCaps';
import { buildSharedRun, createRunShare, updateRunShare, deleteRunShare, runShareUrl } from '../services/runShare';
import { buildSoulRun, soulPairs, partnerOf, applyPartnerDeaths, startSoulLink, joinSoulLink, syncSoulLink, endSoulLink } from '../services/soulLink';
import { SoulLinkView } from '../types';
import { CatchPlanner } from './CatchPlanner';
import { applyHackChange } from '../services/romHack';
import {
  NUZLOCKE_GAMES, GUIDE_GAMES, DEFAULT_RULES, RULE_LABELS, gameByKey, createRun, toRunPokemon, partyPokemon, boxPokemon,
  deadPokemon, runStats, findDupe, usedLocations, normalizeLocation, miniaturizeRunPokemon,
} from '../services/nuzlocke';
import {
  ArrowLeft, ChevronLeft, ChevronRight, Gauge, Plus, Skull, Trophy, Flag, Trash2, MapPin, Swords, Package, Heart, Loader2, Search, X, RotateCcw, Award, Minus, Compass, Check, Share2, Copy, Link2, HeartHandshake, Crown, Crosshair,
} from 'lucide-react';

interface NuzlockePageProps {
  runs: NuzlockeRun[];
  setRuns: React.Dispatch<React.SetStateAction<NuzlockeRun[]>>;
  mainBox: BoxPokemon[];
  pokemonList: { name: string; id: number }[];
  allMovesList: string[];
  allItemsList: string[];
  onGenerationChange: (gen: number) => void;
  onSendToTeam: (party: PokemonData[], gameKey?: string) => void;
  onBack: () => void;
  runLimit: number | null; // null = no limit
  signedIn: boolean;
  canHostSoulLink: boolean; // Premium or Founding Trainer
  onSignIn: () => void;
  supportUrl: string;
  startGame?: string | null; // open the New Run window set to this game (from a guide page)
  onStartGameHandled?: () => void;
  onOpenGuide?: (href: string) => void;
}

const OPEN_KEY = 'half-dozen-nuzlocke-open';
const card = 'bg-slate-900 border border-slate-800 rounded-[1.5rem] sm:rounded-[2rem]';
const label = 'text-[10px] font-black uppercase tracking-widest text-slate-500';
const input = 'w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-sm text-white outline-none focus:ring-2 focus:ring-indigo-500/50';
const displayName = (p: RunPokemon) => p.nickname || p.name;
const STATUS_STYLE: Record<NuzlockeRun['status'], string> = {
  active: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  won: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
  wiped: 'bg-red-500/10 text-red-400 border-red-500/30',
};
const STATUS_LABEL: Record<NuzlockeRun['status'], string> = { active: 'In progress', won: 'Won', wiped: 'Wiped' };

export const NuzlockePage: React.FC<NuzlockePageProps> = (props) => {
  const { runs, setRuns, onGenerationChange, runLimit } = props;
  const [openId, setOpenId] = useState<string | null>(() => localStorage.getItem(OPEN_KEY));
  const [creating, setCreating] = useState<false | { game?: string }>(false);
  const run = runs.find(r => r.id === openId) || null;

  useEffect(() => {
    if (openId) localStorage.setItem(OPEN_KEY, openId); else localStorage.removeItem(OPEN_KEY);
  }, [openId]);

  // Moves, Pokemon list and type chart follow the open run's game
  useEffect(() => { if (run) onGenerationChange(run.generation); }, [run?.id, run?.generation]);

  const atLimit = runLimit !== null && runs.length >= runLimit;
  const startNew = () => {
    if (atLimit) {
      notify(`Free accounts can keep ${runLimit} Nuzlocke runs. Premium members get unlimited runs.`, 'info',
        { label: 'Get Premium',onClick: () => window.open(props.supportUrl, '_blank', 'noopener') });
      return;
    }
    setCreating({});
  };

  useEffect(() => {
    if (!props.startGame) return;
    setOpenId(null);
    if (atLimit) startNew(); else setCreating({ game: props.startGame });
    props.onStartGameHandled?.();
  }, [props.startGame]);

  return (
    <main className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            onClick={run ? () => setOpenId(null) : props.onBack}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors"
            aria-label={run ? 'All runs' : 'Back to the team builder'}
            title={run ? 'All runs' : 'Back to the team builder'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="text-xl sm:text-3xl font-black text-white uppercase italic tracking-tight leading-none">
              {run ? run.name : 'Nuzlocke Tracker'}
            </h2>
            <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">
              {run ? gameByKey(run.game).name : 'Encounters, deaths and the graveyard for every run'}
            </p>
          </div>
        </div>
        {!run && (
          <button onClick={startNew} className="flex items-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black uppercase italic text-xs shadow-lg active:scale-95 transition-all">
            <Plus className="w-4 h-4" /> New Run
          </button>
        )}
      </div>

      {run ? <RunView run={run} {...props} onClose={() => setOpenId(null)} /> : (
        <>
          <RunList runs={runs} onOpen={setOpenId} onNew={startNew} />
          <section className="pt-2">
            <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-3">Level caps and areas by game</h2>
            <div className="flex flex-wrap gap-2">
              {GUIDE_GAMES.map(g => (
                <a key={g.key} href={`/nuzlocke/${g.slug}`} onClick={e => { if (props.onOpenGuide && !e.metaKey && !e.ctrlKey) { e.preventDefault(); props.onOpenGuide(`/nuzlocke/${g.slug}`); } }}
                  className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-indigo-500/50 text-xs font-bold text-slate-300 hover:text-white">{g.name}</a>
              ))}
            </div>
          </section>
        </>
      )}

      {creating && (
        <NewRunModal
          initialGame={creating.game}
          onClose={() => setCreating(false)}
          onCreate={(r) => { setRuns(prev => [r, ...prev]); setOpenId(r.id); setCreating(false); }}
        />
      )}
    </main>
  );
};

// ---------- Run list ----------

const RunList: React.FC<{ runs: NuzlockeRun[]; onOpen: (id: string) => void; onNew: () => void }> = ({ runs, onOpen, onNew }) => {
  if (!runs.length) {
    return (
      <div className={`${card} p-10 sm:p-16 text-center`}>
        <Skull className="w-12 h-12 text-slate-700 mx-auto mb-4" />
        <h3 className="text-lg font-black text-white uppercase italic mb-2">No runs yet</h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto mb-6">
          Start a run to log each area's encounter, keep your party and Box, and send the fallen to the graveyard.
          Your party can go straight to the team builder to check its type coverage.
        </p>
        <button onClick={onNew} className="inline-flex items-center gap-2 px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black uppercase italic text-xs shadow-lg">
          <Plus className="w-4 h-4" /> Start your first run
        </button>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {runs.map(r => {
        const s = runStats(r);
        const party = partyPokemon(r);
        return (
          <button key={r.id} onClick={() => onOpen(r.id)} className={`${card} p-5 text-left hover:border-indigo-500/50 transition-all group`}>
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h3 className="text-base font-black text-white uppercase italic truncate">{r.name}</h3>
                <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">{gameByKey(r.game).name}</p>
              </div>
              <span className={`shrink-0 px-2.5 py-1 rounded-lg border text-[9px] font-black uppercase tracking-widest ${STATUS_STYLE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
            </div>
            <div className="flex gap-1 mb-4 h-12">
              {party.length ? party.map(p => <img key={p.uid} src={p.sprite} alt={displayName(p)} loading="lazy" className="w-12 h-12 object-contain" />)
                : <span className="text-xs text-slate-600 self-center">No party yet</span>}
            </div>
            <div className="flex gap-4 text-[10px] font-black uppercase tracking-widest text-slate-400">
              <span><Award className="w-3 h-3 inline -mt-0.5 text-amber-400" /> {r.badges} badges</span>
              <span><MapPin className="w-3 h-3 inline -mt-0.5 text-indigo-400" /> {s.encounters} areas</span>
              <span><Skull className="w-3 h-3 inline -mt-0.5 text-red-400" /> {s.dead} fallen</span>
            </div>
          </button>
        );
      })}
    </div>
  );
};

// ---------- New run ----------

const NewRunModal: React.FC<{ initialGame?: string; onClose: () => void; onCreate: (r: NuzlockeRun) => void }> = ({ initialGame, onClose, onCreate }) => {
  const [name, setName] = useState('');
  const [game, setGame] = useState(initialGame && NUZLOCKE_GAMES.some(g => g.key === initialGame) ? initialGame : 'sv');
  const [rules, setRules] = useState<NuzlockeRules>(DEFAULT_RULES);
  return (
    <Modal label="Start a Nuzlocke run" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-black text-white uppercase italic">New Run</h3>
          <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <div className="space-y-2">
          <label htmlFor="run-game" className={label}>Game</label>
          <select id="run-game" value={game} onChange={e => setGame(e.target.value)} className={input}>
            <optgroup label="Pokémon games">
              {NUZLOCKE_GAMES.filter(g => !g.hack && g.key !== 'other').map(g => <option key={g.key} value={g.key}>{g.name}</option>)}
            </optgroup>
            {NUZLOCKE_GAMES.some(g => g.hack) && (
              <optgroup label="ROM hacks">
                {NUZLOCKE_GAMES.filter(g => g.hack).map(g => <option key={g.key} value={g.key}>{g.name} ({g.hack!.version})</option>)}
              </optgroup>
            )}
            <optgroup label="Anything else">
              <option value="other">Other / ROM hack</option>
            </optgroup>
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor="run-name" className={label}>Run name</label>
          <input id="run-name" value={name} onChange={e => setName(e.target.value)} placeholder={`${gameByKey(game).name} Nuzlocke`} className={input} maxLength={60} />
        </div>
        <fieldset className="space-y-2">
          <legend className={`${label} mb-2`}>Rules</legend>
          {(Object.keys(RULE_LABELS) as (keyof NuzlockeRules)[]).map(k => (
            <label key={k} className="flex items-start gap-3 p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
              <input type="checkbox" checked={rules[k]} onChange={e => setRules({ ...rules, [k]: e.target.checked })} className="mt-1 accent-indigo-500" />
              <span>
                <span className="block text-sm font-bold text-white">{RULE_LABELS[k].label}</span>
                <span className="block text-xs text-slate-400">{RULE_LABELS[k].help}</span>
              </span>
            </label>
          ))}
          <p className="text-[11px] text-slate-500 pt-1">Always on: a Pokémon that faints is dead.</p>
        </fieldset>
        <button onClick={() => onCreate(createRun(name, game, rules))} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase italic text-sm shadow-xl">
          Start Run
        </button>
      </div>
    </Modal>
  );
};

// ---------- One run ----------

type RunViewProps = NuzlockePageProps & { run: NuzlockeRun; onClose: () => void };

const RunView: React.FC<RunViewProps> = ({ run, setRuns, mainBox, pokemonList, allMovesList, allItemsList, onSendToTeam, onClose, signedIn, canHostSoulLink, onSignIn, supportUrl }) => {
  const [logging, setLogging] = useState<false | { area: string }>(false);
  const [dying, setDying] = useState<RunPokemon | null>(null);
  const [hydrated, setHydrated] = useState<Record<string, PokemonData>>({});
  const [tab, setTab] = useState<'box' | 'graveyard' | 'log' | 'areas' | 'soul' | 'plan'>('box');
  const updateRun = useCallback((fn: (r: NuzlockeRun) => NuzlockeRun) => {
    setRuns(prev => prev.map(r => r.id === run.id ? fn(r) : r));
  }, [run.id, setRuns]);
  const gameAreas = useGameAreas(run.game);
  const caps = LEVEL_CAPS[run.game] || [];
  const capIdx = caps.length ? currentCapIndex(run, caps) : -1;
  const cap = capIdx >= 0 ? caps[capIdx] : null;
  const [sharing, setSharing] = useState(false);
  const [soulOpen, setSoulOpen] = useState(false);
  const [soul, setSoul] = useState<SoulLinkView | null>(null);

  // Soul Link: send this run and get the partner's every few seconds while the run is open.
  // New partner deaths take the linked Pokémon here to the graveyard too.
  const soulJson = run.soulLink ? JSON.stringify(buildSoulRun(run)) : '';
  const runRef = useRef(run);
  runRef.current = run;
  const syncSoul = useCallback(async () => {
    const link = runRef.current.soulLink;
    if (!link || !signedIn) return;
    const r = await syncSoulLink(runRef.current, link.id).catch(() => null);
    if (!r) return;
    if (r.status === 404) {
      updateRun(x => ({ ...x, soulLink: undefined }));
      setSoul(null);
      notify('This Soul Link has ended.', 'info');
      return;
    }
    if (!r.ok) return;
    const view = r.json as SoulLinkView;
    setSoul(prev => {
      if (prev && !prev.partner && view.partner) notify(`${view.partner.name} joined your Soul Link!`, 'success');
      return view;
    });
    if (view.partner) {
      const { run: next, fallen } = applyPartnerDeaths(runRef.current, view.partner.run, view.partner.name);
      if (next !== runRef.current) updateRun(x => applyPartnerDeaths(x, view.partner!.run, view.partner!.name).run);
      if (fallen.length) notify(`Soul Link: ${fallen.join(', ')} fell with ${view.partner.name}'s Pokémon.`, 'info');
    }
  }, [signedIn, updateRun]);
  useEffect(() => {
    if (!run.soulLink || !signedIn) return;
    const t = setTimeout(syncSoul, 1500);
    return () => clearTimeout(t);
  }, [soulJson, run.soulLink?.id, signedIn]);
  useEffect(() => {
    if (!run.soulLink || !signedIn) return;
    const i = setInterval(() => { if (document.visibilityState === 'visible') syncSoul(); }, 15000);
    return () => clearInterval(i);
  }, [run.soulLink?.id, signedIn, syncSoul]);
  const partner = soul?.partner || null;

  // A shared run's public page follows the run: send the new copy a few seconds after each change
  const shareJson = run.share ? JSON.stringify(buildSharedRun(run)) : '';
  const lastSentShare = useRef('');
  useEffect(() => {
    if (!run.share || shareJson === lastSentShare.current) return;
    const share = run.share;
    const t = setTimeout(async () => {
      const r = await updateRunShare(share, JSON.parse(shareJson)).catch(() => null);
      if (r?.ok) lastSentShare.current = shareJson;
      else if (r?.status === 404) updateRun(x => ({ ...x, share: undefined })); // link was removed elsewhere
    }, 4000);
    return () => clearTimeout(t);
  }, [shareJson, run.share?.id]);

  const overCap = (p: RunPokemon) => !!cap && !!p.level && p.level !== 100 && p.level > cap.level;
  const used = useMemo(() => usedLocations(run), [run]);


  const party = partyPokemon(run);
  const box = boxPokemon(run);
  const dead = deadPokemon(run);
  const stats = runStats(run);

  // Party cards need the full move and stat lists, which aren't stored: fetch them once per Pokemon
  useEffect(() => {
    let cancelled = false;
    party.forEach(async p => {
      const have = hydrated[p.uid];
      if (have && have.id === p.id) return;
      try {
        const full = await fetchPokemon(p.id, run.generation);
        if (!cancelled) setHydrated(h => ({ ...h, [p.uid]: { ...full, ...p, stats: full.stats, abilities: full.abilities, availableMoves: full.availableMoves } }));
      } catch { /* the card still shows the stored data */ }
    });
    return () => { cancelled = true; };
  }, [run.party.join(','), party.map(p => p.id).join(','), run.generation]);

  // Edits from a party card (moves, item, nickname, evolving...) keep the run's own fields
  const handleCardChange = useCallback((index: number, next: PokemonData | null) => {
    // In a ROM hack, evolving swaps the old species' hack changes for the new one's
    const before = run.pokemon.find(p => p.uid === run.party[index]);
    if (next && before && next.id !== before.id && gameAreas?.changes) {
      next = applyHackChange({ ...next, customTypes: undefined, customStats: undefined, customAbilities: undefined }, gameAreas.changes[next.id]);
    }
    updateRun(r => {
      const uid = r.party[index];
      if (!uid) return r;
      if (!next) return { ...r, party: r.party.filter(u => u !== uid) }; // to the run's Box
      const old = r.pokemon.find(p => p.uid === uid)!;
      const merged: RunPokemon = { ...old, ...miniaturizeRunPokemon(next as RunPokemon), uid, metLocation: old.metLocation, metLevel: old.metLevel, caughtAt: old.caughtAt, death: old.death };
      return { ...r, pokemon: r.pokemon.map(p => p.uid === uid ? merged : p) };
    });
    if (next) {
      const uid = run.party[index];
      setHydrated(h => ({ ...h, [uid]: { ...(h[uid] || {}), ...next } as PokemonData }));
    }
  }, [updateRun, run.party, run.pokemon, gameAreas]);

  const toParty = (uid: string) => {
    if (run.party.length >= 6) { notify('Your party is full. Move someone to the Box first.'); return; }
    updateRun(r => ({ ...r, party: [...r.party, uid] }));
  };
  const toBox = (uid: string) => updateRun(r => ({ ...r, party: r.party.filter(u => u !== uid) }));
  const release = async (p: RunPokemon) => {
    if (!(await confirmAction(`Release ${displayName(p)}? It leaves the run without going to the graveyard.`, { confirmLabel: 'Release', danger: true }))) return;
    updateRun(r => ({ ...r, pokemon: r.pokemon.filter(x => x.uid !== p.uid), party: r.party.filter(u => u !== p.uid) }));
  };
  const revive = async (p: RunPokemon) => {
    if (!(await confirmAction(`Bring ${displayName(p)} back from the graveyard? Use this to undo a mistake.`, { confirmLabel: 'Undo death' }))) return;
    updateRun(r => ({ ...r, pokemon: r.pokemon.map(x => x.uid === p.uid ? { ...x, death: undefined } : x) }));
  };
  const setStatus = async (status: NuzlockeRun['status']) => {
    if (status === 'wiped' && !(await confirmAction('Mark this run as wiped? You can reopen it later.', { confirmLabel: 'Mark as wiped', danger: true }))) return;
    updateRun(r => ({ ...r, status, endedAt: status === 'active' ? undefined : Date.now() }));
    if (status === 'won') notify(`Congratulations on finishing ${run.name}!`, 'success');
  };
  const deleteRun = async () => {
    if (!(await confirmAction(`Delete "${run.name}" and everything in it? This can't be undone.`, { confirmLabel: 'Delete run', danger: true }))) return;
    if (run.share) deleteRunShare(run.share).catch(() => {});
    if (run.soulLink) endSoulLink(run.soulLink.id).catch(() => {});
    onClose();
    setRuns(prev => prev.filter(r => r.id !== run.id));
  };
  const deleteEncounter = async (id: string) => {
    const e = run.encounters.find(x => x.id === id);
    const caught = e?.pokemonUid ? run.pokemon.find(p => p.uid === e.pokemonUid) : null;
    const msg = caught ? `Remove the ${e!.location} encounter? ${displayName(caught)} is removed from the run too.` : `Remove the ${e?.location} encounter?`;
    if (!(await confirmAction(msg, { confirmLabel: 'Remove', danger: true }))) return;
    updateRun(r => ({
      ...r,
      encounters: r.encounters.filter(x => x.id !== id),
      pokemon: caught ? r.pokemon.filter(p => p.uid !== caught.uid) : r.pokemon,
      party: caught ? r.party.filter(u => u !== caught.uid) : r.party,
    }));
  };

  const sendToTeam = () => {
    if (!party.length) { notify('Your party is empty.'); return; }
    onSendToTeam(party.map(p => hydrated[p.uid] || p), run.game);
  };

  const tabClass = (t: typeof tab) => `flex items-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${tab === t ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`;

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Status bar */}
      <div className={`${card} p-4 sm:p-5 flex flex-wrap items-center gap-3 sm:gap-6`}>
        <span className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest ${STATUS_STYLE[run.status]}`}>{STATUS_LABEL[run.status]}</span>
        <div className="flex items-center gap-2" aria-label="Badges">
          <button aria-label="One badge fewer" onClick={() => updateRun(r => ({ ...r, badges: Math.max(0, r.badges - 1), capIndex: undefined }))} className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"><Minus className="w-3 h-3" /></button>
          <span className="text-sm font-black text-amber-300 min-w-[72px] text-center"><Award className="w-4 h-4 inline -mt-0.5" /> {run.badges} badges</span>
          <button aria-label="One more badge" onClick={() => updateRun(r => ({ ...r, badges: Math.min(16, r.badges + 1), capIndex: undefined }))} className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"><Plus className="w-3 h-3" /></button>
        </div>
        {cap && (
          <div className="flex items-center gap-1" aria-label="Level cap">
            <button aria-label="Previous level cap" disabled={capIdx === 0} onClick={() => updateRun(r => ({ ...r, capIndex: capIdx - 1 }))} className="p-1 rounded-lg text-slate-500 hover:text-white disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>
            <span className="text-xs font-bold text-slate-300 text-center" title="The highest level on the next boss's team. Most Nuzlockes keep the party at or below it.">
              <Gauge className="w-3.5 h-3.5 inline -mt-0.5 text-sky-400" /> Cap <span className="font-black text-sky-300">Lv {cap.level}</span> <span className="text-slate-500">· {cap.label}</span>
            </span>
            <button aria-label="Next level cap" disabled={capIdx === caps.length - 1} onClick={() => updateRun(r => ({ ...r, capIndex: capIdx + 1 }))} className="p-1 rounded-lg text-slate-500 hover:text-white disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
        <span className="text-xs font-bold text-slate-400"><MapPin className="w-3.5 h-3.5 inline -mt-0.5 text-indigo-400" /> {stats.encounters} areas ({stats.caught} caught)</span>
        <span className="text-xs font-bold text-slate-400"><Skull className="w-3.5 h-3.5 inline -mt-0.5 text-red-400" /> {stats.dead} fallen</span>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {run.status === 'active' ? (
            <>
              <button onClick={() => setStatus('won')} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase tracking-widest"><Trophy className="w-3.5 h-3.5" /> Won</button>
              <button onClick={() => setStatus('wiped')} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-red-500/20 text-red-400 text-[10px] font-black uppercase tracking-widest"><Flag className="w-3.5 h-3.5" /> Wiped</button>
            </>
          ) : (
            <button onClick={() => setStatus('active')} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-black uppercase tracking-widest"><RotateCcw className="w-3.5 h-3.5" /> Reopen</button>
          )}
          <button onClick={() => setSoulOpen(true)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${run.soulLink ? 'bg-pink-600/20 text-pink-300 hover:bg-pink-600/30' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'}`}><HeartHandshake className="w-3.5 h-3.5" /> {run.soulLink ? (partner ? `Linked: ${partner.name}` : 'Soul Link') : 'Soul Link'}</button>
          <button onClick={() => setSharing(true)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest ${run.share ? 'bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'}`}><Share2 className="w-3.5 h-3.5" /> {run.share ? 'Shared' : 'Share'}</button>
          <button aria-label="Delete run" title="Delete run" onClick={deleteRun} className="p-2 rounded-xl bg-slate-800 hover:bg-red-950/50 text-slate-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
        </div>
      </div>

      {/* Party */}
      <section>
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <h3 className="text-lg sm:text-xl font-black text-white uppercase italic flex items-center gap-2"><Heart className="w-5 h-5 text-red-400" /> Party <span className="text-slate-500 text-sm">{party.length}/6</span></h3>
          <div className="flex gap-2">
            <button onClick={() => setLogging({ area: '' })} className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black uppercase italic text-[10px] tracking-widest shadow-lg"><Plus className="w-3.5 h-3.5" /> Log Encounter</button>
            <button onClick={sendToTeam} disabled={!party.length} className="flex items-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl font-black uppercase italic text-[10px] tracking-widest border border-slate-700" title="Load your party into the team builder to see its matchups"><Swords className="w-3.5 h-3.5" /> Check Matchups</button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-4 items-stretch">
          {Array.from({ length: 6 }, (_, i) => {
            const p = party[i];
            if (!p) {
              return (
                <div key={`empty-${i}`} className="min-h-[200px] rounded-[1.5rem] border-2 border-dashed border-slate-800 flex items-center justify-center text-[10px] font-black uppercase tracking-widest text-slate-700 text-center p-4">
                  {box.length ? 'Add from the Box below' : 'Empty'}
                </div>
              );
            }
            return (
              <div key={p.uid} className="flex flex-col gap-2">
                <PokemonCard
                  index={i}
                  pokemon={hydrated[p.uid] || p}
                  onSelect={handleCardChange}
                  pokemonList={pokemonList}
                  allMovesList={allMovesList}
                  allItemsList={allItemsList}
                  generation={run.generation}
                  removeLabel="Move to Box"
                />
                {partner && (() => { const linked = partnerOf(run, partner.run, p.uid); return (
                  <p className={`text-center text-[10px] font-bold truncate px-1 ${linked?.death ? 'text-red-400' : 'text-pink-300'}`} title="Soul Link partner">
                    <HeartHandshake className="w-3 h-3 inline -mt-0.5" /> {linked ? `${linked.nickname || linked.name}${linked.death ? ' (fallen)' : ''}` : 'No partner yet'}
                  </p>); })()}
                {overCap(p) && <p className="text-center text-[10px] font-black uppercase tracking-widest text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-lg py-1">Over the Lv {cap!.level} cap</p>}
                <button onClick={() => setDying(p)} className="flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:bg-red-950/40 hover:border-red-500/40 text-slate-500 hover:text-red-400 text-[10px] font-black uppercase tracking-widest transition-all">
                  <Skull className="w-3.5 h-3.5" /> Fainted
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Box / graveyard / log */}
      <section className={`${card} p-4 sm:p-6`}>
        <div className="flex gap-2 mb-5 flex-wrap" role="tablist">
          <button role="tab" aria-selected={tab === 'box'} className={tabClass('box')} onClick={() => setTab('box')}><Package className="w-3.5 h-3.5" /> Run Box ({box.length})</button>
          <button role="tab" aria-selected={tab === 'graveyard'} className={tabClass('graveyard')} onClick={() => setTab('graveyard')}><Skull className="w-3.5 h-3.5" /> Graveyard ({dead.length})</button>
          <button role="tab" aria-selected={tab === 'log'} className={tabClass('log')} onClick={() => setTab('log')}><MapPin className="w-3.5 h-3.5" /> Encounters ({run.encounters.length})</button>
          {partner && <button role="tab" aria-selected={tab === 'soul'} className={tabClass('soul')} onClick={() => setTab('soul')}><HeartHandshake className="w-3.5 h-3.5" /> Soul Link</button>}
          {gameAreas?.mons && <button role="tab" aria-selected={tab === 'plan'} className={tabClass('plan')} onClick={() => setTab('plan')}><Crosshair className="w-3.5 h-3.5" /> Catch planner</button>}
          {gameAreas && <button role="tab" aria-selected={tab === 'areas'} className={tabClass('areas')} onClick={() => setTab('areas')}><Compass className="w-3.5 h-3.5" /> Areas ({gameAreas.areas.filter(a => used.has(normalizeLocation(a.name))).length}/{gameAreas.areas.length})</button>}
        </div>

        {tab === 'soul' && partner && (() => {
          const pairs = soulPairs(run, partner.run);
          const label = (o?: string) => o === 'failed' ? 'Fled / fainted' : o === 'missed' ? 'No encounter' : '—';
          const cell = (m: { name: string; nickname?: string; level?: number; death?: unknown; id: number } | undefined, outcome?: string) => m ? (
            <span className={`flex items-center gap-2 ${m.death ? 'opacity-50' : ''}`}>
              <img src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${m.id}.png`} alt="" loading="lazy" className={`w-8 h-8 object-contain ${m.death ? 'grayscale' : ''}`} />
              <span className="font-bold text-white">{m.nickname || m.name}</span>{m.death ? <Skull className="w-3.5 h-3.5 text-red-400" /> : null}
            </span>
          ) : <span className="text-xs text-slate-500">{label(outcome)}</span>;
          return (
            <div className="space-y-4">
              <p className="text-xs text-slate-500">Linked with <span className="text-pink-300 font-bold">{partner.name}</span> ({partner.run.gameName || partner.run.name}, {partner.run.badges} badges). Pokémon from the same area are a pair: if one falls, so does the other.</p>
              {pairs.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className={`${label} text-left`}><th className="py-2 pr-4">Area</th><th className="py-2 pr-4">You</th><th className="py-2 pr-4">{partner.name}</th></tr></thead>
                    <tbody>
                      {pairs.map(pr => (
                        <tr key={pr.area} className="border-t border-slate-800">
                          <td className="py-2 pr-4 font-bold text-slate-300">{pr.area}</td>
                          <td className="py-2 pr-4">{cell(pr.mine, pr.myOutcome)}</td>
                          <td className="py-2 pr-4">{cell(pr.theirs, pr.theirOutcome)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-center text-sm text-slate-500 py-6">No encounters yet on either side.</p>}
            </div>
          );
        })()}

        {tab === 'plan' && gameAreas && (
          <CatchPlanner run={run} data={gameAreas} party={party} premium={canHostSoulLink} signedIn={signedIn} onSignIn={onSignIn} supportUrl={supportUrl} onLog={area => setLogging({ area })} />
        )}

        {tab === 'areas' && gameAreas && (() => {
          const left = gameAreas.areas.filter(a => !used.has(normalizeLocation(a.name)));
          const done = gameAreas.areas.filter(a => used.has(normalizeLocation(a.name)));
          return (
            <div className="space-y-5">
              <p className="text-xs text-slate-500">{left.length ? `${left.length} areas left with no encounter yet. Tap one to log it.` : 'Every area has an encounter.'} Routes come first, then every other place A–Z.</p>
              {left.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
                  {left.map(a => (
                    <button key={a.name} onClick={() => setLogging({ area: a.name })} className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-indigo-500/50 hover:bg-indigo-950/30 text-left text-xs font-bold text-slate-200 transition-all">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-indigo-400" /><span className="truncate">{a.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {done.length > 0 && (
                <div>
                  <p className={`${label} mb-2`}>Done</p>
                  <div className="flex flex-wrap gap-2">
                    {done.map(a => <span key={a.name} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/60 text-[11px] text-slate-500 line-through decoration-slate-700"><Check className="w-3 h-3 text-emerald-500" />{a.name}</span>)}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {tab === 'box' && (box.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {box.map(p => (
              <div key={p.uid} className="flex items-center gap-3 p-3 rounded-2xl bg-slate-950 border border-slate-800">
                <img src={p.sprite} alt="" loading="lazy" className="w-14 h-14 object-contain shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-white truncate">{displayName(p)}</p>
                  <p className="text-[10px] text-slate-500 font-bold uppercase truncate">{p.nickname ? `${p.name} · ` : ''}{p.level && p.level !== 100 ? `Lv ${p.level} · ` : ''}{p.metLocation}</p>
                  <div className="flex gap-1.5 mt-2">
                    <button onClick={() => toParty(p.uid)} className="px-2.5 py-1 rounded-lg bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/40 text-[9px] font-black uppercase tracking-widest">To Party</button>
                    <button onClick={() => setDying(p)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-400 hover:text-red-400 text-[9px] font-black uppercase tracking-widest">Fainted</button>
                    <button onClick={() => release(p)} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-500 hover:text-white text-[9px] font-black uppercase tracking-widest">Release</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm text-slate-500 py-10">Pokémon caught after your party is full wait here.</p>)}

        {tab === 'graveyard' && (dead.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {dead.map(p => (
              <div key={p.uid} className="relative rounded-t-[3rem] rounded-b-xl bg-gradient-to-b from-slate-800 to-slate-900 border border-slate-700 p-4 pt-6 text-center group">
                <img src={p.sprite} alt="" loading="lazy" className="w-16 h-16 object-contain mx-auto grayscale opacity-60" />
                <p className="text-sm font-black text-white uppercase italic truncate mt-2">{displayName(p)}</p>
                <p className="text-[10px] text-slate-500 font-bold uppercase truncate">{p.nickname ? p.name : ''}{p.death?.level ? ` Lv ${p.death.level}` : ''}</p>
                <p className="text-xs text-slate-300 mt-3 leading-snug line-clamp-3" title={p.death?.cause}>{p.death?.cause || 'Fainted'}</p>
                {p.death?.location && <p className="text-[10px] text-slate-500 mt-1 truncate">{p.death.location}</p>}
                <p className="text-[9px] text-slate-600 mt-2 uppercase tracking-widest">Caught at {p.metLocation}</p>
                <button aria-label={`Undo ${displayName(p)}'s death`} title="Undo (mistake)" onClick={() => revive(p)} className="absolute top-2 right-2 p-1.5 rounded-lg text-slate-600 hover:text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"><RotateCcw className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm text-slate-500 py-10">Nobody has fallen. Yet.</p>)}

        {tab === 'log' && (run.encounters.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className={`${label} text-left`}><th className="py-2 pr-4">Area</th><th className="py-2 pr-4">Pokémon</th><th className="py-2 pr-4">Result</th><th className="py-2 w-10"><span className="sr-only">Remove</span></th></tr></thead>
              <tbody>
                {run.encounters.map(e => {
                  const p = e.pokemonUid ? run.pokemon.find(x => x.uid === e.pokemonUid) : null;
                  const result = e.outcome === 'caught' ? (p?.death ? 'Caught, fallen' : 'Caught') : e.outcome === 'failed' ? 'Fled / fainted' : 'No encounter';
                  const color = e.outcome === 'caught' ? (p?.death ? 'text-red-400' : 'text-emerald-400') : 'text-slate-500';
                  return (
                    <tr key={e.id} className="border-t border-slate-800">
                      <td className="py-2.5 pr-4 font-bold text-white">{e.location}</td>
                      <td className="py-2.5 pr-4 text-slate-300">{p ? displayName(p) + (p.nickname ? ` (${p.name})` : '') : (e.species || '—')}</td>
                      <td className={`py-2.5 pr-4 text-xs font-black uppercase tracking-widest ${color}`}>{result}</td>
                      <td className="py-2.5"><button aria-label={`Remove the ${e.location} encounter`} onClick={() => deleteEncounter(e.id)} className="p-1.5 text-slate-600 hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-center text-sm text-slate-500 py-10">Log the first Pokémon you meet in each area.</p>)}
      </section>

      {logging && (
        <EncounterModal
          run={run}
          gameAreas={gameAreas}
          initialLocation={logging.area}
          mainBox={mainBox}
          pokemonList={pokemonList}
          onClose={() => setLogging(false)}
          onSave={(encounter, pokemon) => {
            updateRun(r => ({
              ...r,
              encounters: [encounter, ...r.encounters],
              pokemon: pokemon ? [...r.pokemon, pokemon] : r.pokemon,
              party: pokemon && r.party.length < 6 ? [...r.party, pokemon.uid] : r.party,
            }));
            if (pokemon) notify(run.party.length < 6 ? `${displayName(pokemon)} joined your party.` : `${displayName(pokemon)} went to the Box (party full).`, 'success');
            setLogging(false);
          }}
        />
      )}

      {soulOpen && (
        <SoulLinkModal
          run={run}
          view={soul}
          signedIn={signedIn}
          canHost={canHostSoulLink}
          supportUrl={supportUrl}
          onSignIn={() => { setSoulOpen(false); onSignIn(); }}
          onClose={() => setSoulOpen(false)}
          onLinked={(view) => {
            setSoul(view);
            const since = Date.now();
            // Deaths from before the link don't carry over
            updateRun(r => ({ ...r, soulLink: { id: view.id, role: view.role, since, applied: view.partner ? view.partner.run.mons.filter(m => m.death).map(m => m.uid) : [] } }));
          }}
          onEnded={() => { setSoul(null); updateRun(r => ({ ...r, soulLink: undefined })); if (tab === 'soul') setTab('box'); }}
        />
      )}

      {sharing && (
        <ShareRunModal
          run={run}
          onClose={() => setSharing(false)}
          onShared={(share, sentJson) => { lastSentShare.current = sentJson; updateRun(r => ({ ...r, share })); }}
          onUnshared={() => updateRun(r => ({ ...r, share: undefined }))}
        />
      )}

      {dying && (
        <DeathModal
          pokemon={dying}
          onClose={() => setDying(null)}
          onConfirm={(death) => {
            updateRun(r => ({
              ...r,
              pokemon: r.pokemon.map(p => p.uid === dying.uid ? { ...p, death } : p),
              party: r.party.filter(u => u !== dying.uid),
            }));
            setDying(null);
            setTab('graveyard');
          }}
        />
      )}
    </div>
  );
};

// ---------- Log an encounter ----------

const EncounterModal: React.FC<{
  run: NuzlockeRun;
  gameAreas: GameAreas | null;
  initialLocation: string;
  mainBox: BoxPokemon[];
  pokemonList: { name: string; id: number }[];
  onClose: () => void;
  onSave: (e: NuzlockeRun['encounters'][number], p: RunPokemon | null) => void;
}> = ({ run, gameAreas, initialLocation, mainBox, pokemonList, onClose, onSave }) => {
  const [location, setLocation] = useState(initialLocation);
  const [outcome, setOutcome] = useState<EncounterOutcome>('caught');
  const [species, setSpecies] = useState<{ id: number; name: string } | null>(null);
  const [fromBox, setFromBox] = useState<string>(''); // instanceId from the main Box
  const [nickname, setNickname] = useState('');
  const [level, setLevel] = useState('');
  const [shiny, setShiny] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const used = useMemo(() => usedLocations(run), [run]);
  // Suggestions: the game's unused areas first, then areas typed in earlier runs of this one
  const knownAreas = useMemo(() => {
    const fromGame = [...EXTRA_AREAS, ...(gameAreas?.areas.map(a => a.name) || [])].filter(a => !used.has(normalizeLocation(a)));
    return Array.from(new Set([...fromGame, ...run.encounters.map(e => e.location)]));
  }, [run, gameAreas, used]);
  // Pokemon that can be found in the chosen area (games with PokéAPI encounter data)
  const foundHere = useMemo(() => {
    const area = gameAreas?.areas.find(a => normalizeLocation(a.name) === normalizeLocation(location));
    return (area?.pokemon || []).map(id => ({ id, name: formatName(gameAreas!.names[id] || String(id)) }));
  }, [gameAreas, location]);
  const boxPick = mainBox.find(b => b.instanceId === fromBox) || null;
  const speciesLabel = boxPick ? (boxPick.nickname || boxPick.name) : species ? species.name.replace(/-/g, ' ') : null;

  const save = async () => {
    const loc = location.trim();
    if (!loc) { notify('Enter the area (route, cave, town...).'); return; }
    if (outcome === 'caught' && !species && !boxPick) { notify('Choose the Pokémon you caught.'); return; }
    const shinyException = shiny && run.rules.shinyClause;
    if (run.rules.firstEncounterOnly && used.has(normalizeLocation(loc)) && !shinyException) {
      if (!(await confirmAction(`You already logged an encounter in ${loc}. Under first-encounter rules you only get one per area. Log another anyway?`, { confirmLabel: 'Log it anyway' }))) return;
    }
    setBusy(true);
    try {
      let pokemon: RunPokemon | null = null;
      if (outcome === 'caught') {
        let base: PokemonData;
        if (boxPick) {
          const { instanceId, ...rest } = boxPick;
          base = rest as PokemonData;
        } else {
          base = applyHackChange(await fetchPokemon(species!.id, run.generation), gameAreas?.changes?.[species!.id]);
          if (base.customAbilities?.some(a => !a.description)) {
            base.customAbilities = await Promise.all(base.customAbilities.map(async a => a.description ? a : { ...a, description: await fetchAbilityDescription(a.name) }));
          }
        }
        if (run.rules.dupesClause && !shinyException) {
          const dupe = await findDupe(run, base.speciesName || base.name.toLowerCase()).catch(() => null);
          if (dupe && !(await confirmAction(`${base.name} is in the same evolution line as ${displayName(dupe)}. The dupes clause lets you skip it and keep looking in this area. Log it as caught anyway?`, { confirmLabel: 'Log it anyway' }))) return;
        }
        pokemon = toRunPokemon(miniaturizeRunPokemon({ ...base, shiny: shiny || base.shiny } as RunPokemon), loc, nickname, level ? Number(level) : undefined);
      }
      onSave({
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        location: loc,
        outcome,
        species: speciesLabel || undefined,
        pokemonUid: pokemon?.uid,
        at: Date.now(),
      }, pokemon);
    } catch (e) {
      console.error('Encounter save failed', e);
      notify("Couldn't load that Pokémon. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const outcomeBtn = (o: EncounterOutcome, text: string) => (
    <button type="button" onClick={() => setOutcome(o)} aria-pressed={outcome === o}
      className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${outcome === o ? 'bg-indigo-600 text-white' : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'}`}>{text}</button>
  );

  return (
    <>
      <Modal label="Log an encounter" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
        <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xl font-black text-white uppercase italic">Log Encounter</h3>
            <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white"><X className="w-5 h-5" /></button>
          </div>

          <div className="space-y-2">
            <label htmlFor="enc-area" className={label}>Area</label>
            <input id="enc-area" autoFocus={!initialLocation} list="enc-areas" value={location} onChange={e => setLocation(e.target.value)} placeholder="Route 1, Viridian Forest, Gift..." className={input} maxLength={60} />
            <datalist id="enc-areas">{knownAreas.map(a => <option key={a} value={a} />)}</datalist>
            {location.trim() && used.has(normalizeLocation(location)) && (
              <p className="text-[11px] text-amber-400">Already used in this run.</p>
            )}
          </div>

          <div className="flex gap-2">
            {outcomeBtn('caught', 'Caught')}
            {outcomeBtn('failed', 'Fled / fainted')}
            {outcomeBtn('missed', 'None')}
          </div>

          {outcome !== 'missed' && (
            <div className="space-y-2">
              <span className={label}>{outcome === 'caught' ? 'Pokémon caught' : 'Pokémon (optional)'}</span>
              <button type="button" onClick={() => { setFromBox(''); setPicking(true); }} className={`${input} flex items-center gap-2 text-left capitalize`}>
                <Search className="w-4 h-4 text-slate-500" /> {speciesLabel || <span className="text-slate-500 normal-case">Choose a Pokémon</span>}
              </button>
              {foundHere.length > 0 && (
                <div>
                  <p className="text-[10px] text-slate-500 mb-1.5">Found in {location.trim()}:</p>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                    {foundHere.map(p => (
                      <button key={p.id} type="button" onClick={() => { setFromBox(''); setSpecies(p); }} aria-pressed={species?.id === p.id}
                        className={`flex items-center gap-1 pl-1 pr-2.5 py-1 rounded-lg border text-[11px] font-bold transition-all ${species?.id === p.id ? 'bg-indigo-600 border-indigo-500 text-white' : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-indigo-500/50'}`}>
                        <img src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${p.id}.png`} alt="" loading="lazy" className="w-6 h-6 object-contain" />{p.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {outcome === 'caught' && mainBox.length > 0 && (
                <select aria-label="Or bring one from your Box" value={fromBox} onChange={e => { setFromBox(e.target.value); setSpecies(null); }} className={input}>
                  <option value="">…or bring a build from your Box</option>
                  {mainBox.map(b => <option key={b.instanceId} value={b.instanceId}>{b.nickname ? `${b.nickname} (${b.name})` : b.name}</option>)}
                </select>
              )}
            </div>
          )}

          {outcome === 'caught' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-2">
                <label htmlFor="enc-nick" className={label}>Nickname{run.rules.nicknames ? '' : ' (optional)'}</label>
                <input id="enc-nick" value={nickname} onChange={e => setNickname(e.target.value)} className={input} maxLength={20} />
              </div>
              <div className="space-y-2">
                <label htmlFor="enc-level" className={label}>Level</label>
                <input id="enc-level" type="number" min={1} max={100} value={level} onChange={e => setLevel(e.target.value)} className={input} />
              </div>
            </div>
          )}

          {outcome !== 'missed' && (
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input type="checkbox" checked={shiny} onChange={e => setShiny(e.target.checked)} className="accent-amber-400" /> Shiny
              {run.rules.shinyClause && <span className="text-slate-500">(shiny clause: doesn't use up the area)</span>}
            </label>
          )}

          <button onClick={save} disabled={busy} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-2xl font-black uppercase italic text-sm shadow-xl flex items-center justify-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Save Encounter
          </button>
        </div>
      </Modal>
      {picking && (
        <PokemonPickerModal
          isOpen={picking}
          onClose={() => setPicking(false)}
          pokemonList={pokemonList}
          onSelect={(id) => { const m = pokemonList.find(p => p.id === id); setSpecies({ id, name: m?.name || String(id) }); setPicking(false); }}
        />
      )}
    </>
  );
};

// ---------- Soul Link ----------

const SoulLinkModal: React.FC<{
  run: NuzlockeRun;
  view: SoulLinkView | null;
  signedIn: boolean;
  canHost: boolean;
  supportUrl: string;
  onSignIn: () => void;
  onClose: () => void;
  onLinked: (v: SoulLinkView) => void;
  onEnded: () => void;
}> = ({ run, view, signedIn, canHost, supportUrl, onSignIn, onClose, onLinked, onEnded }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const linked = !!run.soulLink;

  const start = async () => {
    setBusy(true);
    try {
      const r = await startSoulLink(run);
      if (r.status === 403) { notify('Starting a Soul Link is a Premium perk. Your partner can join for free.', 'info', { label: 'Get Premium', onClick: () => window.open(supportUrl, '_blank', 'noopener') }); return; }
      if (!r.ok) { notify(r.json.error || "Couldn't start the Soul Link. Please try again."); return; }
      onLinked(r.json);
    } catch { notify("Couldn't start the Soul Link. Check your connection and try again."); }
    finally { setBusy(false); }
  };
  const join = async () => {
    setBusy(true);
    try {
      const r = await joinSoulLink(run, code);
      if (!r.ok) { notify(r.json.error || "Couldn't join. Please try again."); return; }
      onLinked(r.json);
      notify(`Linked with ${r.json.partner?.name || 'your partner'}!`, 'success');
    } catch { notify("Couldn't join. Check your connection and try again."); }
    finally { setBusy(false); }
  };
  const end = async () => {
    if (!run.soulLink) return;
    if (!(await confirmAction("End this Soul Link? It ends for both of you. Your run and graveyard stay as they are.", { confirmLabel: 'End Soul Link', danger: true }))) return;
    setBusy(true);
    try {
      const r = await endSoulLink(run.soulLink.id);
      if (!r.ok && r.status !== 404) { notify(r.json.error || "Couldn't end the link. Please try again."); return; }
      onEnded();
      notify('The Soul Link has ended.', 'success');
    } catch { notify("Couldn't end the link. Check your connection and try again."); }
    finally { setBusy(false); }
  };
  const copyCode = async (c: string) => { try { await navigator.clipboard.writeText(c); notify('Code copied.', 'success'); } catch { /* shown on screen */ } };

  return (
    <Modal label="Soul Link" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-black text-white uppercase italic flex items-center gap-2"><HeartHandshake className="w-5 h-5 text-pink-400" /> Soul Link</h3>
          <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">Play a Nuzlocke with a friend. Pokémon you each catch in the same area are a pair, and when one falls, its partner falls too. Each of you tracks your own run here.</p>

        {!signedIn ? (
          <button onClick={onSignIn} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase italic text-sm">Sign in to Soul Link</button>
        ) : linked ? (
          view?.code ? (
            <div className="space-y-3 text-center">
              <p className="text-xs text-slate-400">Send this code to your partner. They open their run, tap Soul Link and enter it.</p>
              <button onClick={() => copyCode(view.code!)} className="w-full py-4 rounded-2xl bg-slate-950 border border-pink-500/30 text-3xl font-black tracking-[0.4em] text-pink-300" title="Copy code">{view.code}</button>
              <p className="text-[11px] text-slate-500 flex items-center justify-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Waiting for your partner to join…</p>
              <button onClick={end} disabled={busy} className="text-[10px] font-black uppercase tracking-widest text-slate-500 hover:text-red-400">Cancel</button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800">
                <p className={label}>Linked with</p>
                <p className="text-lg font-black text-pink-300 mt-1">{view?.partner?.name || '…'}</p>
                {view?.partner && <p className="text-xs text-slate-500 mt-0.5">{view.partner.run.name} · {view.partner.run.gameName} · {view.partner.run.badges} badges · last update {new Date(view.partner.updatedAt).toLocaleString()}</p>}
              </div>
              <button onClick={end} disabled={busy} className="w-full py-3 bg-slate-800 hover:bg-red-950/50 text-slate-400 hover:text-red-400 rounded-2xl font-black uppercase text-[10px] tracking-widest">End Soul Link</button>
            </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className={label}>Start a link</p>
              <button onClick={start} disabled={busy} className="w-full py-4 bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white rounded-2xl font-black uppercase italic text-sm shadow-xl flex items-center justify-center gap-2">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : canHost ? <HeartHandshake className="w-4 h-4" /> : <Crown className="w-4 h-4" />} Get an invite code
              </button>
              {!canHost && <p className="text-[11px] text-slate-500">Starting a Soul Link is a Premium perk. Joining one is free.</p>}
            </div>
            <div className="space-y-2">
              <p className={label}>Or join your partner's link</p>
              <div className="flex gap-2">
                <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="6-letter code" maxLength={8} aria-label="Invite code" className={`${input} tracking-[0.3em] font-black uppercase`} />
                <button onClick={join} disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length !== 6} className="px-5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl font-black uppercase text-[10px]">Join</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

// ---------- Share a run ----------

const ShareRunModal: React.FC<{
  run: NuzlockeRun;
  onClose: () => void;
  onShared: (share: { id: string; token: string }, sentJson: string) => void;
  onUnshared: () => void;
}> = ({ run, onClose, onShared, onUnshared }) => {
  const [busy, setBusy] = useState(false);
  const url = run.share ? runShareUrl(run.share.id) : '';

  const copy = async (link: string) => {
    try { await navigator.clipboard.writeText(link); notify('Link copied.', 'success'); }
    catch { notify('Copy the link from the box.'); }
  };
  const create = async () => {
    setBusy(true);
    try {
      const snapshot = buildSharedRun(run);
      const r = await createRunShare(snapshot);
      if (!r.ok) { notify(r.json.error || "Couldn't create the link. Please try again."); return; }
      onShared({ id: r.json.id, token: r.json.token }, JSON.stringify(snapshot));
      copy(runShareUrl(r.json.id));
    } catch { notify("Couldn't create the link. Check your connection and try again."); }
    finally { setBusy(false); }
  };
  const stop = async () => {
    if (!run.share) return;
    if (!(await confirmAction('Stop sharing this run? The link stops working. You can make a new one later.', { confirmLabel: 'Stop sharing', danger: true }))) return;
    setBusy(true);
    try {
      const r = await deleteRunShare(run.share);
      if (!r.ok && r.status !== 404) { notify(r.json.error || "Couldn't remove the link. Please try again."); return; }
      onUnshared();
      notify('The link no longer works.', 'success');
    } catch { notify("Couldn't remove the link. Check your connection and try again."); }
    finally { setBusy(false); }
  };

  return (
    <Modal label="Share this run" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-md p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-black text-white uppercase italic flex items-center gap-2"><Share2 className="w-5 h-5 text-indigo-400" /> Share Run</h3>
          <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">Anyone with the link can see this run's party, Box and graveyard. It can't be edited from the link, and it updates as you play. Posting it on Discord or Reddit shows a picture of your party.</p>
        {run.share ? (
          <>
            <div className="flex gap-2">
              <input readOnly value={url} onFocus={e => e.target.select()} aria-label="Share link" className={`${input} text-xs`} />
              <button onClick={() => copy(url)} className="px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-black uppercase text-[10px] flex items-center gap-1.5"><Copy className="w-3.5 h-3.5" /> Copy</button>
            </div>
            <div className="flex gap-3">
              <a href={url} target="_blank" rel="noopener" className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-2xl font-black uppercase text-[10px] tracking-widest flex items-center justify-center gap-1.5"><Link2 className="w-3.5 h-3.5" /> Open page</a>
              <button onClick={stop} disabled={busy} className="flex-1 py-3 bg-slate-800 hover:bg-red-950/50 text-slate-400 hover:text-red-400 rounded-2xl font-black uppercase text-[10px] tracking-widest">Stop sharing</button>
            </div>
          </>
        ) : (
          <button onClick={create} disabled={busy} className="w-full py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-2xl font-black uppercase italic text-sm shadow-xl flex items-center justify-center gap-2">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} Create link
          </button>
        )}
      </div>
    </Modal>
  );
};

// ---------- Record a death ----------

const DeathModal: React.FC<{ pokemon: RunPokemon; onClose: () => void; onConfirm: (d: NonNullable<RunPokemon['death']>) => void }> = ({ pokemon, onClose, onConfirm }) => {
  const [cause, setCause] = useState('');
  const [level, setLevel] = useState(pokemon.level && pokemon.level !== 100 ? String(pokemon.level) : '');
  const [location, setLocation] = useState('');
  return (
    <Modal label={`${displayName(pokemon)} fainted`} onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-red-900/50 rounded-[2rem] shadow-2xl w-full max-w-md p-6 sm:p-8 space-y-5">
        <div className="text-center">
          <img src={pokemon.sprite} alt="" className="w-24 h-24 object-contain mx-auto grayscale" />
          <h3 className="text-xl font-black text-white uppercase italic mt-2">Rest in peace, {displayName(pokemon)}</h3>
          <p className="text-xs text-slate-500 mt-1">It moves to the graveyard. You can undo this there if it was a mistake.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="death-cause" className={label}>What happened?</label>
          <input id="death-cause" autoFocus value={cause} onChange={e => setCause(e.target.value)} placeholder="Crit from Whitney's Miltank" className={input} maxLength={100} />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2 space-y-2">
            <label htmlFor="death-where" className={label}>Where</label>
            <input id="death-where" value={location} onChange={e => setLocation(e.target.value)} placeholder="Goldenrod Gym" className={input} maxLength={60} />
          </div>
          <div className="space-y-2">
            <label htmlFor="death-level" className={label}>Level</label>
            <input id="death-level" type="number" min={1} max={100} value={level} onChange={e => setLevel(e.target.value)} className={input} />
          </div>
        </div>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-4 bg-slate-800 text-slate-300 rounded-2xl font-black uppercase text-xs">Cancel</button>
          <button
            onClick={() => onConfirm({ cause: cause.trim(), location: location.trim() || undefined, level: level ? Number(level) : undefined, at: Date.now() })}
            className="flex-1 py-4 bg-red-600 hover:bg-red-500 text-white rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2"
          >
            <Skull className="w-4 h-4" /> To the Graveyard
          </button>
        </div>
      </div>
    </Modal>
  );
};
