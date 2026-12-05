import React, { useEffect, useState } from 'react';
import { SharedRun, SharedRunMon } from '../types';
import { TYPE_COLORS } from '../constants';
import { loadRunShare, artworkUrl } from '../services/runShare';
import { Loader2, Skull, Award, MapPin, Heart, Package, Gauge, Sparkles } from 'lucide-react';

// Public, read-only view of a shared Nuzlocke run at /r/<id>.
const card = 'bg-slate-900 border border-slate-800 rounded-[1.5rem] sm:rounded-[2rem]';
const STATUS = {
  active: { label: 'In progress', cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  won: { label: 'Won', cls: 'bg-amber-500/10 text-amber-300 border-amber-500/30' },
  wiped: { label: 'Wiped', cls: 'bg-red-500/10 text-red-400 border-red-500/30' },
};
const spriteUrl = (id: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
const shown = (p: SharedRunMon) => p.nickname || p.name;

export const RunSharePage: React.FC<{ id: string; onStartOwn: () => void }> = ({ id, onStartOwn }) => {
  const [run, setRun] = useState<SharedRun | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'missing' | 'error'>('loading');

  useEffect(() => {
    let live = true;
    setState('loading');
    loadRunShare(id).then(r => {
      if (!live) return;
      if (r.ok && r.json.snapshot) { setRun(r.json.snapshot); setUpdatedAt(r.json.updatedAt); setState('ok'); }
      else setState(r.status === 404 ? 'missing' : 'error');
    }).catch(() => live && setState('error'));
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    if (run) document.title = `${run.name} | Nuzlocke on Half Dozen`;
  }, [run]);

  const cta = (
    <div className={`${card} p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-4 justify-between`}>
      <div>
        <p className="text-lg font-black text-white uppercase italic">Running a Nuzlocke?</p>
        <p className="text-sm text-slate-400 mt-1">Track encounters, level caps and your graveyard on Half Dozen. It's free.</p>
      </div>
      <button onClick={onStartOwn} className="shrink-0 flex items-center gap-2 px-6 py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase italic text-xs tracking-widest shadow-xl">
        <Skull className="w-4 h-4" /> Start your own run
      </button>
    </div>
  );

  if (state === 'loading') return <div className="flex justify-center py-32"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>;
  if (state !== 'ok' || !run) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-8 py-16 space-y-8 text-center">
        <Skull className="w-12 h-12 mx-auto text-slate-700" />
        <h2 className="text-2xl font-black text-white uppercase italic">{state === 'missing' ? "This run isn't shared any more" : "Couldn't load this run"}</h2>
        <p className="text-sm text-slate-400">{state === 'missing' ? 'The trainer may have stopped sharing it.' : 'Check your connection and try again.'}</p>
        {cta}
      </main>
    );
  }

  const st = STATUS[run.status];
  return (
    <main className="max-w-[1600px] mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      {/* Header */}
      <div className={`${card} p-5 sm:p-8 space-y-4`}>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-indigo-400">Nuzlocke run</p>
            <h2 className="text-2xl sm:text-4xl font-black text-white uppercase italic tracking-tight break-words mt-1">{run.name}</h2>
            {run.gameName && <p className="text-xs sm:text-sm font-bold text-slate-400 uppercase tracking-widest mt-1">{run.gameName}</p>}
          </div>
          <span className={`px-3 py-1.5 rounded-lg border text-[10px] font-black uppercase tracking-widest ${st.cls}`}>{st.label}</span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-slate-300">
          <span><Award className="w-4 h-4 inline -mt-0.5 text-amber-400" /> {run.badges} badges</span>
          <span><MapPin className="w-4 h-4 inline -mt-0.5 text-indigo-400" /> {run.stats.encounters} areas, {run.stats.caught} caught</span>
          <span><Skull className="w-4 h-4 inline -mt-0.5 text-red-400" /> {run.stats.dead} fallen</span>
          {run.cap && <span><Gauge className="w-4 h-4 inline -mt-0.5 text-sky-400" /> Next cap Lv {run.cap.level} ({run.cap.label})</span>}
        </div>
        {run.rules.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {run.rules.map(r => <span key={r} className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[10px] font-black uppercase tracking-widest text-slate-400">{r}</span>)}
          </div>
        )}
        {updatedAt && <p className="text-[10px] text-slate-600 uppercase tracking-widest">Updated {new Date(updatedAt).toLocaleString()}</p>}
      </div>

      {/* Party */}
      <section>
        <h3 className="text-lg sm:text-xl font-black text-white uppercase italic flex items-center gap-2 mb-4"><Heart className="w-5 h-5 text-red-400" /> Party <span className="text-slate-500 text-sm">{run.party.length}/6</span></h3>
        {run.party.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
            {run.party.map((p, i) => (
              <div key={i} className={`${card} p-4 flex flex-col items-center text-center`}>
                <img src={artworkUrl(p.id, p.shiny)} alt="" loading="lazy" className="w-24 h-24 sm:w-32 sm:h-32 object-contain" />
                <p className="text-sm sm:text-base font-black text-white uppercase italic mt-2 truncate max-w-full">{shown(p)}{p.shiny && <Sparkles className="w-3.5 h-3.5 inline ml-1 -mt-0.5 text-amber-300" />}</p>
                <p className="text-[10px] text-slate-500 font-bold uppercase truncate max-w-full">{p.nickname ? `${p.name} · ` : ''}{p.level ? `Lv ${p.level}` : ''}</p>
                <div className="flex gap-1 mt-2">
                  {p.types.map(t => <span key={t} className="px-2 py-0.5 rounded-md text-[8px] font-black uppercase tracking-widest text-white" style={{ backgroundColor: TYPE_COLORS[t] || '#64748b' }}>{t}</span>)}
                </div>
                {p.item && <p className="text-[10px] text-slate-400 mt-2 truncate max-w-full">@ {p.item}</p>}
                <p className="text-[9px] text-slate-600 mt-1 uppercase tracking-widest truncate max-w-full">Met: {p.met}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">The party is empty.</p>}
      </section>

      {/* Graveyard */}
      <section className={`${card} p-4 sm:p-6`}>
        <h3 className="text-lg font-black text-white uppercase italic flex items-center gap-2 mb-4"><Skull className="w-5 h-5 text-red-400" /> Graveyard <span className="text-slate-500 text-sm">{run.stats.dead}</span></h3>
        {run.dead.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {run.dead.map((p, i) => (
              <div key={i} className="rounded-t-[3rem] rounded-b-xl bg-gradient-to-b from-slate-800 to-slate-900 border border-slate-700 p-4 pt-6 text-center">
                <img src={spriteUrl(p.id)} alt="" loading="lazy" className="w-16 h-16 object-contain mx-auto grayscale opacity-60" />
                <p className="text-sm font-black text-white uppercase italic truncate mt-2">{shown(p)}</p>
                <p className="text-[10px] text-slate-500 font-bold uppercase truncate">{p.nickname ? p.name : ''}{p.death?.level ? ` Lv ${p.death.level}` : ''}</p>
                <p className="text-xs text-slate-300 mt-3 leading-snug line-clamp-3">{p.death?.cause || 'Fainted'}</p>
                {p.death?.location && <p className="text-[10px] text-slate-500 mt-1 truncate">{p.death.location}</p>}
                <p className="text-[9px] text-slate-600 mt-2 uppercase tracking-widest truncate">Caught at {p.met}</p>
              </div>
            ))}
          </div>
        ) : <p className="text-center text-sm text-slate-500 py-6">Nobody has fallen. Yet.</p>}
      </section>

      {/* Box */}
      {run.box.length > 0 && (
        <section className={`${card} p-4 sm:p-6`}>
          <h3 className="text-lg font-black text-white uppercase italic flex items-center gap-2 mb-4"><Package className="w-5 h-5 text-indigo-400" /> Box <span className="text-slate-500 text-sm">{run.box.length}</span></h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
            {run.box.map((p, i) => (
              <div key={i} className="flex items-center gap-2 p-2.5 rounded-2xl bg-slate-950 border border-slate-800 min-w-0">
                <img src={spriteUrl(p.id)} alt="" loading="lazy" className="w-12 h-12 object-contain shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate">{shown(p)}</p>
                  <p className="text-[9px] text-slate-500 font-bold uppercase truncate">{p.level ? `Lv ${p.level} · ` : ''}{p.met}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {cta}
    </main>
  );
};
