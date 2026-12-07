import React, { useMemo, useState } from 'react';
import { NuzlockeRun, RunPokemon } from '../types';
import { GameAreas } from '../services/nuzlockeAreas';
import { catchableNow, partyWeakSpots, rankPicks } from '../services/catchPlanner';
import { TYPE_COLORS, getTypesForGen } from '../constants';
import { Crosshair, Sparkles, Crown, Lock, MapPin, Search, ArrowRight, ShieldAlert } from 'lucide-react';

// Run tab: what's still catchable in unused areas (free) and the best picks for the party's
// weak spots (Premium).
const label = 'text-[10px] font-black uppercase tracking-widest text-slate-500';
const sprite = (id: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const Type: React.FC<{ t: string; small?: boolean }> = ({ t, small }) => (
  <span className={`inline-flex items-center justify-center rounded-md font-black uppercase tracking-widest text-white ${small ? 'px-1.5 h-3.5 text-[7px]' : 'px-2 h-4 text-[8px]'}`} style={{ backgroundColor: TYPE_COLORS[t] || '#64748b' }}>{t}</span>
);
const list = (xs: string[]) => xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const CatchPlanner: React.FC<{
  run: NuzlockeRun;
  data: GameAreas;
  party: RunPokemon[];
  premium: boolean;
  signedIn: boolean;
  onSignIn: () => void;
  supportUrl: string;
  onLog: (area: string) => void;
}> = ({ run, data, party, premium, signedIn, onSignIn, supportUrl, onLog }) => {
  const [type, setType] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(false);
  const catchable = useMemo(() => catchableNow(run, data), [run.encounters, run.pokemon, run.rules.dupesClause, data]);
  const alive = party.filter(p => !p.death);
  const spots = useMemo(() => partyWeakSpots(alive, run.generation, run.game), [alive.map(p => p.uid + (p.customTypes || p.types.map(t => t.name)).join()).join(), run.generation]);
  const picks = useMemo(() => premium && alive.length ? rankPicks(catchable, alive, run.generation, 6, run.game) : [], [premium, catchable, spots]);

  if (!data.mons) {
    return <p className="text-center text-sm text-slate-500 py-10">The catch planner needs encounter data, which isn't available for this game yet. The Areas tab still lists every place to log.</p>;
  }

  const q = query.trim().toLowerCase();
  const filtered = catchable.filter(c =>
    (!type || c.types.includes(type) || c.evolvesTo.some(e => e.types.includes(type))) &&
    (!q || c.name.toLowerCase().includes(q) || c.alsoAs.some(n => n.toLowerCase().includes(q)) || c.evolvesTo.some(e => e.name.toLowerCase().includes(q)) || c.areas.some(a => a.toLowerCase().includes(q))));
  const shown = showAll ? filtered : filtered.slice(0, 60);

  return (
    <div className="space-y-6">
      {/* Weak spots + Premium picks */}
      <section className="rounded-2xl bg-slate-950 border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h4 className="text-sm font-black text-white uppercase italic flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-300" /> Fill my gaps</h4>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[9px] font-black uppercase tracking-widest text-amber-300"><Crown className="w-3 h-3" /> Premium</span>
        </div>
        {!alive.length ? (
          <p className="text-xs text-slate-500">Add Pokémon to your party to see its weak spots and the catches that cover them.</p>
        ) : (
          <>
            <div>
              <p className={`${label} mb-2 flex items-center gap-1.5`}><ShieldAlert className="w-3 h-3" /> Your party's weak spots</p>
              {spots.length ? (
                <div className="flex flex-wrap gap-2">
                  {spots.map(s => (
                    <span key={s.type} className="flex items-center gap-1.5 text-[11px] text-slate-300"><Type t={s.type} /> hits {s.weak} of {alive.length}</span>
                  ))}
                </div>
              ) : <p className="text-xs text-slate-400">No type hits more than one of your Pokémon super-effectively. Nicely balanced.</p>}
            </div>
            {premium ? (
              picks.length ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {picks.map(p => (
                    <div key={p.id} className="flex gap-3 p-3 rounded-xl bg-slate-900 border border-slate-800">
                      <img src={sprite(p.id)} alt="" loading="lazy" className="w-14 h-14 object-contain shrink-0" />
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-black text-white flex items-center gap-1.5 flex-wrap">
                          {p.name}
                          {p.as.evolved && <><ArrowRight className="w-3 h-3 text-slate-500" /><span className="text-indigo-300">{p.as.name}</span></>}
                          <span className="flex gap-1">{p.as.types.map(t => <Type key={t} t={t} small />)}</span>
                        </p>
                        <p className="text-[11px] text-slate-400 leading-snug">
                          {p.covers.length > 0 && <>Resists {list(p.covers.map(cap))}. </>}
                          {p.newHits.length > 0 && <>Hits {list(p.newHits.slice(0, 3).map(cap))} super-effectively, which your party can't. </>}
                          {p.worsens.length > 0 && <span className="text-red-300/80">Also weak to {list(p.worsens.map(cap))}. </span>}
                          <span className="text-slate-500">Base stats {p.as.bst}{p.as.evolved ? ` once evolved` : ''}.</span>
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {p.areas.slice(0, 3).map(a => <button key={a} onClick={() => onLog(a)} className="text-[10px] font-bold text-indigo-300 hover:text-white"><MapPin className="w-3 h-3 inline -mt-0.5" /> {a}</button>)}
                          {p.areas.length > 3 && <span className="text-[10px] text-slate-500">+{p.areas.length - 3} more</span>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-xs text-slate-500">Nothing left to catch that would help. Every area may be used.</p>
            ) : (
              <div className="relative rounded-xl border border-dashed border-amber-500/30 p-4 sm:p-5 text-center space-y-3">
                <Lock className="w-5 h-5 mx-auto text-amber-300" />
                <p className="text-sm text-slate-300 max-w-md mx-auto">Premium ranks every Pokémon you can still catch by how well it, or what it evolves into, covers these weak spots, and says why.</p>
                <div className="flex justify-center gap-2 flex-wrap">
                  <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-[10px] font-black uppercase tracking-widest">Get Premium</a>
                  {!signedIn && <button onClick={onSignIn} className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-black uppercase tracking-widest">Sign in</button>}
                </div>
                {!signedIn && <p className="text-[10px] text-slate-500">Accounts made before December 4, 2026 already have it.</p>}
              </div>
            )}
          </>
        )}
      </section>

      {/* Still catchable (free) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h4 className="text-sm font-black text-white uppercase italic flex items-center gap-2"><Crosshair className="w-4 h-4 text-indigo-400" /> Still catchable <span className="text-slate-500 text-xs not-italic">{filtered.length}</span></h4>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Pokémon or area..." aria-label="Search catchable Pokémon"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2 pl-8 pr-3 text-xs text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30" />
          </div>
        </div>
        <p className="text-xs text-slate-500">Found in areas you haven't used yet{run.rules.dupesClause ? ', leaving out families you already caught (dupes clause)' : ''}. A type filter also matches what a Pokémon evolves into. Tap an area to log it.</p>
        <div className="flex flex-wrap gap-1.5">
          {getTypesForGen(run.generation).map(t => (
            <button key={t} onClick={() => setType(type === t ? null : t)} aria-pressed={type === t}
              className={`px-2 h-6 rounded-md text-[9px] font-black uppercase tracking-widest text-white transition-opacity ${type && type !== t ? 'opacity-30 hover:opacity-70' : ''}`} style={{ backgroundColor: TYPE_COLORS[t] }}>{t}</button>
          ))}
        </div>
        {filtered.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {shown.map(c => (
              <div key={c.id} className="flex gap-2.5 p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <img src={sprite(c.id)} alt="" loading="lazy" className="w-12 h-12 object-contain shrink-0" />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-black text-white flex items-center gap-1.5 flex-wrap">{c.name}<span className="flex gap-1">{c.types.map(t => <Type key={t} t={t} small />)}</span></p>
                  {(c.evolvesTo.length > 0 || c.alsoAs.length > 0) && <p className="text-[10px] text-slate-500 truncate">{c.alsoAs.length > 0 && <>Also found as {c.alsoAs.join(', ')}. </>}{c.evolvesTo.length > 0 && <>Evolves into {c.evolvesTo.map(e => e.name).join(', ')}</>}</p>}
                  <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                    {c.areas.slice(0, 3).map(a => <button key={a} onClick={() => onLog(a)} className="text-[10px] font-bold text-indigo-300 hover:text-white truncate max-w-full"><MapPin className="w-3 h-3 inline -mt-0.5" /> {a}</button>)}
                    {c.areas.length > 3 && <span className="text-[10px] text-slate-500">+{c.areas.length - 3} more</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm text-slate-500 py-6">Nothing matches.</p>}
        {!showAll && filtered.length > shown.length && (
          <button onClick={() => setShowAll(true)} className="w-full py-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-white">Show all {filtered.length}</button>
        )}
      </section>
    </div>
  );
};
