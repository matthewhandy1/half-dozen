import React, { useEffect, useState } from 'react';
import { PokemonData, StatKey, StatSpread } from '../types';
import { NATURES, TYPE_COLORS, getChartForGen } from '../constants';
import { fetchItemDescription } from '../services/pokeApi';
import { STAT_KEYS, STAT_LABELS, MAX_EV, MAX_EV_TOTAL, TERA_TYPES, evOf, ivOf, evTotal, calcStat, natureMultiplier } from '../services/showdown';
import { Backpack, BarChart3, RotateCcw } from 'lucide-react';

interface Props {
  pokemon: PokemonData;
  generation: number;
  allItemsList: string[];
  onChange: (patch: Partial<PokemonData>) => void;
}

const sectionClass = 'bg-slate-900/40 rounded-[2rem] p-6 border border-slate-800/50';
const headingClass = 'text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6 flex items-center gap-2';
const labelClass = 'text-[8px] font-black text-slate-600 uppercase tracking-widest ml-1';
const fieldClass = 'w-full bg-slate-900 text-xs font-bold rounded-2xl p-4 border border-slate-800 text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30';

const natureLabel = (name: string) => {
  const n = NATURES[name];
  if (!n?.increased) return `${name} (neutral)`;
  const short = (s: string | null) => (s ? STAT_LABELS[s as StatKey] : '');
  return `${name} (+${short(n.increased)} −${short(n.decreased)})`;
};

// Item, nature, level and Tera Type
export const BattleSetEditor: React.FC<Props> = ({ pokemon, generation, allItemsList, onChange }) => {
  const [itemText, setItemText] = useState(pokemon.selectedItem || '');
  useEffect(() => setItemText(pokemon.selectedItem || ''), [pokemon.selectedItem]);

  const commitItem = async (value: string) => {
    const item = value.trim();
    if (item === (pokemon.selectedItem || '')) return;
    onChange({ selectedItem: item, selectedItemDescription: item ? await fetchItemDescription(item) : '' });
  };

  const showItems = generation >= 2;
  const showNature = generation >= 3;
  const showTera = generation === 9;
  if (!showItems && !showNature) return null;

  return (
    <section className={sectionClass}>
      <h3 className={headingClass}><Backpack className="w-4 h-4 text-indigo-400" /> Battle Set</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {showItems && (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label className={labelClass} htmlFor="held-item">Held Item</label>
            <input
              id="held-item"
              list="held-item-options"
              className={fieldClass}
              placeholder="Search items… e.g. Choice Scarf"
              value={itemText}
              onChange={e => setItemText(e.target.value)}
              onBlur={e => commitItem(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') commitItem((e.target as HTMLInputElement).value); }}
            />
            <datalist id="held-item-options">
              {allItemsList.map(i => <option key={i} value={i} />)}
            </datalist>
            {pokemon.selectedItem && pokemon.selectedItemDescription && (
              <p className="text-[10px] italic text-slate-500 leading-relaxed ml-1">{pokemon.selectedItemDescription}</p>
            )}
          </div>
        )}
        {showNature && (
          <div className="flex flex-col gap-2">
            <label className={labelClass} htmlFor="nature">Nature</label>
            <select id="nature" className={`${fieldClass} appearance-none`} value={pokemon.selectedNature || ''} onChange={e => onChange({ selectedNature: e.target.value })}>
              <option value="">None</option>
              {Object.keys(NATURES).map(n => <option key={n} value={n}>{natureLabel(n)}</option>)}
            </select>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <label className={labelClass} htmlFor="level">Level</label>
          <input
            id="level"
            type="number"
            min={1}
            max={100}
            className={fieldClass}
            value={pokemon.level ?? 100}
            onChange={e => {
              const n = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 100));
              onChange({ level: n === 100 ? undefined : n });
            }}
          />
        </div>
        {showTera && (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label className={labelClass} htmlFor="tera">Tera Type</label>
            <div className="flex items-center gap-3">
              <select id="tera" className={`${fieldClass} appearance-none uppercase`} value={pokemon.teraType || ''} onChange={e => onChange({ teraType: e.target.value || undefined })}>
                <option value="">None</option>
                {TERA_TYPES.filter(t => t === 'stellar' || getChartForGen(generation)[t]).map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {pokemon.teraType && (
                <span className="shrink-0 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest text-white" style={{ backgroundColor: TYPE_COLORS[pokemon.teraType] || '#64748b' }}>
                  Tera {pokemon.teraType}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

// EVs and IVs, with the final stats they give
export const StatSpreadEditor: React.FC<Omit<Props, 'allItemsList'>> = ({ pokemon, generation, onChange }) => {
  if (generation < 3) return null;
  const base = (k: StatKey) => pokemon.stats?.find(s => s.name === k)?.value;
  const total = evTotal(pokemon.evs);
  const remaining = MAX_EV_TOTAL - total;

  const setEv = (k: StatKey, raw: number) => {
    const others = total - evOf(pokemon, k);
    const v = Math.max(0, Math.min(MAX_EV, MAX_EV_TOTAL - others, Math.round(raw) || 0));
    const evs: StatSpread = { ...pokemon.evs, [k]: v };
    if (!v) delete evs[k];
    onChange({ evs: Object.keys(evs).length ? evs : undefined });
  };
  const setIv = (k: StatKey, raw: number) => {
    const v = Math.max(0, Math.min(31, Math.round(raw)));
    const ivs: StatSpread = { ...pokemon.ivs, [k]: Number.isNaN(v) ? 31 : v };
    if (ivs[k] === 31) delete ivs[k];
    onChange({ ivs: Object.keys(ivs).length ? ivs : undefined });
  };

  return (
    <section className={sectionClass}>
      <div className="flex items-center justify-between mb-6 gap-3">
        <h3 className={`${headingClass} mb-0`}><BarChart3 className="w-4 h-4 text-indigo-400" /> EVs & IVs</h3>
        <div className="flex items-center gap-3">
          <span className={`text-[10px] font-black uppercase tracking-widest ${remaining === 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
            {remaining} EVs left
          </span>
          {(pokemon.evs || pokemon.ivs) && (
            <button onClick={() => onChange({ evs: undefined, ivs: undefined })} className="flex items-center gap-1 text-[9px] font-black uppercase text-slate-500 hover:text-white" title="Reset EVs to 0 and IVs to 31">
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[2.75rem_2.25rem_1fr_1fr_2.75rem] sm:grid-cols-[3.5rem_3rem_1fr_4rem_3.5rem_3.5rem] items-center gap-x-2 gap-y-3 text-[10px] font-black uppercase">
        <span className="text-slate-600">Stat</span>
        <span className="text-slate-600 text-right">Base</span>
        <span className="text-slate-600 hidden sm:block">EVs</span>
        <span className="text-slate-600 text-center">EV</span>
        <span className="text-slate-600 text-center">IV</span>
        <span className="text-slate-600 text-right">Total</span>
        {STAT_KEYS.map(k => {
          const b = base(k);
          const mult = natureMultiplier(pokemon.selectedNature, k);
          const ev = evOf(pokemon, k);
          return (
            <React.Fragment key={k}>
              <span className={mult > 1 ? 'text-rose-400' : mult < 1 ? 'text-sky-400' : 'text-slate-300'}>
                {STAT_LABELS[k]}{mult > 1 ? '+' : mult < 1 ? '−' : ''}
              </span>
              <span className="text-slate-500 text-right">{b ?? '—'}</span>
              <input
                type="range"
                min={0}
                max={MAX_EV}
                step={4}
                value={ev}
                aria-label={`${STAT_LABELS[k]} EVs`}
                onChange={e => setEv(k, Number(e.target.value))}
                className="w-full accent-indigo-500 hidden sm:block"
              />
              <input
                type="number"
                min={0}
                max={MAX_EV}
                value={ev}
                aria-label={`${STAT_LABELS[k]} EVs`}
                onChange={e => setEv(k, Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 text-center text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              <input
                type="number"
                min={0}
                max={31}
                value={ivOf(pokemon, k)}
                aria-label={`${STAT_LABELS[k]} IVs`}
                onChange={e => setIv(k, Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 text-center text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
              />
              <span className="text-white text-right text-xs">{b !== undefined ? calcStat(k, b, pokemon) : '—'}</span>
            </React.Fragment>
          );
        })}
      </div>
      <p className="mt-5 text-[9px] text-slate-600 italic normal-case">Totals are at level {pokemon.level || 100}. Max 252 EVs per stat and 510 in all.</p>
    </section>
  );
};
