
import React, { useState, useEffect, useRef } from 'react';
import { Modal } from './Modal';
import { PokemonData, MoveDetails, SelectedMove } from '../types';
import { POKEMON_TYPES, TYPE_COLORS } from '../constants';
import { Search, X, Edit3, Disc, Check, Settings2, Zap, ShieldCheck, Trash2, PackagePlus, Info, Fingerprint, Save, Loader2, LayoutGrid, ArrowUpCircle } from 'lucide-react';
import { fetchPokemon, fetchMoveDetails, fetchEvolutionChain } from '../services/pokeApi';
import { ControlTooltip, AbilityTooltip } from './PokemonSharedUI';
import { MoveSearchSelector } from './PokemonSelectors';
import { PokemonPickerModal } from './PokemonPickerModal';
import { BattleSetEditor, StatSpreadEditor, RomHackEditor } from './CompetitiveEditor';
import { effectiveAbilities, hasRomEdits } from '../services/romHack';

interface PokemonCardProps {
  index: number;
  pokemon: PokemonData | null;
  onSelect: (index: number, pokemon: PokemonData | null) => void;
  onSaveToBox?: (pokemon: PokemonData) => void; // left out: no Save to Box buttons (e.g. Nuzlocke party)
  removeLabel?: string;
  pokemonList: { name: string; id: number }[];
  allMovesList: string[];
  allItemsList: string[];
  generation: number;
}

const INFLUENTIAL_ABILITIES = [
  'levitate', 'thick-fat', 'sap-sipper', 'volt-absorb', 
  'water-absorb', 'flash-fire', 'earth-eater', 
  'well-baked-body', 'wind-rider', 'purifying-salt', 'heatproof'
];

const PokemonCardView: React.FC<PokemonCardProps> = ({ 
  index, pokemon, onSelect, onSaveToBox, pokemonList, allMovesList, allItemsList, generation, removeLabel = 'Remove Pokemon'
}) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isArchitectOpen, setIsArchitectOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tempNickname, setTempNickname] = useState('');
  const [evolutionChain, setEvolutionChain] = useState<string[]>([]);
  const [isEvolving, setIsEvolving] = useState(false);
  
  const supportsAbilities = generation >= 3;

  useEffect(() => {
    if (isArchitectOpen && pokemon) {
      fetchEvolutionChain(pokemon.id).then(setEvolutionChain);
    }
  }, [isArchitectOpen, pokemon?.id]);

  const handleSearch = async (val: string | number) => {
    try {
      const data = await fetchPokemon(val, generation);
      onSelect(index, data);
      setIsPickerOpen(false);
    } catch (err) { console.error(err); }
  };

  const handleEvolve = async () => {
    if (!pokemon || isEvolving || !pokemon.speciesName) return;
    
    const currentIndex = evolutionChain.indexOf(pokemon.speciesName);
    if (currentIndex === -1 || currentIndex === evolutionChain.length - 1) return;
    
    const nextSpecies = evolutionChain[currentIndex + 1];
    setIsEvolving(true);
    
    try {
      const evolvedData = await fetchPokemon(nextSpecies, generation);
      onSelect(index, {
        ...evolvedData,
        nickname: pokemon.nickname,
        selectedMoves: pokemon.selectedMoves,
        selectedAbility: pokemon.selectedAbility,
        selectedNature: pokemon.selectedNature,
        selectedItem: pokemon.selectedItem,
        selectedItemDescription: pokemon.selectedItemDescription,
        customTypes: pokemon.customTypes,
        evs: pokemon.evs,
        ivs: pokemon.ivs,
        level: pokemon.level,
        teraType: pokemon.teraType,
        gender: pokemon.gender,
        shiny: pokemon.shiny,
      });
    } catch (err) {
      console.error("Evolution failed:", err);
    } finally {
      setIsEvolving(false);
    }
  };

  const handleToggleAbility = (abilityName: string) => {
    if (!pokemon || !supportsAbilities) return;
    onSelect(index, { ...pokemon, selectedAbility: abilityName });
  };

  const handleMoveChange = async (moveIndex: number, moveName: string) => {
    if (pokemon) {
      const newMoves = [...pokemon.selectedMoves];
      let type = '', damageClass = '', power = null;
      try {
        const details = await fetchMoveDetails(moveName);
        type = details.type; damageClass = details.damageClass; power = details.power;
      } catch (e) {}
      newMoves[moveIndex] = { name: moveName, type, damageClass, power };
      onSelect(index, { ...pokemon, selectedMoves: newMoves });
    }
  };

  const handleSaveInstance = () => {
    if (!pokemon || !onSaveToBox) return;
    setSaving(true);
    onSaveToBox(pokemon);
    setTimeout(() => setSaving(false), 1500);
  };

  const handleTypeChange = (typeIndex: number, newType: string) => {
    if (!pokemon) return;
    const currentTypes = pokemon.customTypes || pokemon.types.map(t => t.name);
    const updated = [...currentTypes];
    updated[typeIndex] = newType;
    onSelect(index, { ...pokemon, customTypes: updated });
  };

  const openArchitect = () => {
    if (pokemon) {
      setTempNickname(pokemon.nickname || '');
      setIsArchitectOpen(true);
    }
  };

  const cardBackgroundStyle = pokemon ? {
    background: pokemon.dominantColors 
      ? `linear-gradient(135deg, ${pokemon.dominantColors[0]}20, ${pokemon.dominantColors[1]}40)` 
      : `linear-gradient(135deg, #ffffff05, #ffffff15)`,
    borderColor: pokemon.dominantColors ? `${pokemon.dominantColors[0]}40` : `#ffffff15`
  } : {};

  const movesPool = pokemon?.availableMoves ?? [];

  const updateSet = (patch: Partial<PokemonData>) => {
    if (pokemon) onSelect(index, { ...pokemon, ...patch });
  };

  return (
    <>
      <div className={`flex flex-col h-full group/card relative transition-all duration-300 z-0 lg:hover:z-50`}>
        <div className={`bg-slate-900 rounded-[2rem] shadow-xl border border-slate-800 transition-all duration-300 w-full h-full flex flex-col ${saving ? 'ring-2 ring-emerald-500' : ''}`} style={cardBackgroundStyle}>
          {!pokemon ? (
            <div className="p-6 flex-1 flex flex-col items-center justify-center">
              <p className="text-slate-600 font-black uppercase tracking-[0.2em] text-[10px] mb-4 italic">Slot {index + 1}</p>
              <button 
                onClick={() => setIsPickerOpen(true)}
                className="w-full flex items-center justify-center gap-3 px-6 py-5 rounded-2xl bg-slate-950 border border-slate-800 hover:border-indigo-500/50 hover:bg-slate-900 text-slate-400 hover:text-white transition-all group/btn shadow-lg"
              >
                <PackagePlus className="w-5 h-5 text-indigo-500 group-hover/btn:scale-110 transition-transform" />
                <span className="font-black text-xs uppercase italic tracking-widest">Add Pokemon</span>
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col relative p-4 gap-1 h-full cursor-pointer lg:cursor-default items-center" onClick={() => { if(window.innerWidth < 1024) openArchitect(); }}>
              <div className="hidden lg:flex absolute top-4 left-4 z-20 gap-2">
                <div className="relative group">
                  <button onClick={(e) => { e.stopPropagation(); openArchitect(); }} className="p-2 rounded-xl transition-all bg-slate-800/60 text-slate-400 hover:text-white hover:bg-indigo-600/40"><Edit3 className="w-3.5 h-3.5" /></button>
                  <ControlTooltip text="Edit Pokemon" />
                </div>
                {onSaveToBox && <div className="relative group">
                  <button onClick={(e) => { e.stopPropagation(); handleSaveInstance(); }} className={`p-2 rounded-xl transition-all ${saving ? 'bg-emerald-600 text-white' : 'bg-slate-800/60 text-slate-400 hover:text-white'}`}>{saving ? <Check className="w-3.5 h-3.5" /> : <Disc className="w-3.5 h-3.5" />}</button>
                  <ControlTooltip text="Save to Box" />
                </div>}
              </div>
              <div className="hidden lg:flex absolute top-4 right-4 z-20"><button aria-label={removeLabel} title={removeLabel} onClick={(e) => { e.stopPropagation(); onSelect(index, null); }} className="p-2 rounded-xl bg-slate-800/60 text-slate-400 hover:text-red-400 transition-all"><X className="w-3.5 h-3.5" /></button></div>

              <div className={`relative w-16 h-16 sm:w-18 lg:w-20 transition-transform duration-500 flex items-center justify-center`}>
                <img src={pokemon.sprite} alt={pokemon.name} className="w-full h-full object-contain drop-shadow-2xl" />
              </div>

              <div className="text-center w-full">
                <h3 className="text-[11px] sm:text-sm font-black text-slate-100 uppercase italic truncate tracking-tight mb-1">{pokemon.nickname || pokemon.name}{hasRomEdits(pokemon) && <span title="Edited for a ROM hack" className="ml-1 text-amber-400 not-italic">*</span>}</h3>
                <div className="flex flex-wrap gap-1 items-center justify-center">
                  {(pokemon.customTypes || pokemon.types.map(t => t.name)).map((tName, i) => (
                    <span key={i} className="inline-flex items-center justify-center w-14 h-3.5 sm:h-4 rounded-md text-[7px] sm:text-[8px] font-black uppercase tracking-widest text-white ring-1 ring-white/10" style={{ backgroundColor: TYPE_COLORS[tName] }}>{tName}</span>
                  ))}
                </div>
                {(pokemon.selectedItem || pokemon.teraType) && (
                  <p className="mt-1 text-[8px] sm:text-[9px] font-bold text-slate-400 truncate">
                    {pokemon.selectedItem && <span>@ {pokemon.selectedItem}</span>}
                    {pokemon.selectedItem && pokemon.teraType && generation === 9 && <span className="opacity-40"> · </span>}
                    {pokemon.teraType && generation === 9 && <span className="uppercase" style={{ color: TYPE_COLORS[pokemon.teraType] || undefined }}>Tera {pokemon.teraType}</span>}
                  </p>
                )}
              </div>

              <div className="flex-1 flex flex-col w-full mt-2">
                <div className="flex flex-col gap-1 pt-3 border-t border-slate-800/40 w-full">
                  <div className="hidden lg:grid grid-cols-1 gap-1">
                    {[0, 1, 2, 3].map(i => (<MoveSearchSelector key={i} selectedMove={pokemon.selectedMoves[i]} onChange={(val) => handleMoveChange(i, val)} placeholder={`Move ${i+1}`} options={movesPool} globalOptions={allMovesList} openUpwards={i > 1} />))}
                  </div>
                  <div className="lg:hidden flex flex-col items-center gap-1 w-full opacity-50">
                    <p className="text-[7px] font-black text-slate-500 uppercase tracking-widest">Tap to Configure</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <PokemonPickerModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelect={(id) => { handleSearch(id); setIsPickerOpen(false); }}
        pokemonList={pokemonList}
      />

      {isArchitectOpen && pokemon && (
        <Modal label="Configure Pokemon" onClose={() => setIsArchitectOpen(false)} className="fixed inset-0 z-[400] bg-slate-950 flex flex-col animate-in slide-in-from-bottom duration-300">
          <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
            <div className="flex items-center gap-4">
              <img src={pokemon.sprite} className="w-14 h-14 object-contain" />
              <div>
                <h2 className="text-xl font-black text-white uppercase italic tracking-tight">{pokemon.name}</h2>
                <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">Configure Pokemon</p>
              </div>
            </div>
            <button aria-label="Close" onClick={() => setIsArchitectOpen(false)} className="p-3 text-slate-500 hover:text-white transition-colors"><X className="w-8 h-8" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 space-y-8 max-w-4xl mx-auto w-full pb-48 scrollbar-thin">
            <section className="bg-slate-900/40 rounded-[2rem] p-6 border border-slate-800/50">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-2"><Fingerprint className="w-4 h-4 text-indigo-400" /> Nickname & Types</h3>
                {evolutionChain.length > 0 && evolutionChain.indexOf(pokemon.name.toLowerCase().replace(/\s+/g, '-')) < evolutionChain.length - 1 && (
                  <button 
                    onClick={handleEvolve}
                    disabled={isEvolving}
                    className="flex items-center gap-2 px-4 py-2 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all disabled:opacity-50"
                  >
                    {isEvolving ? <Loader2 className="w-3 h-3 animate-spin" /> : <ArrowUpCircle className="w-3 h-3" />}
                    Evolve
                  </button>
                )}
              </div>
              <div className="space-y-4">
                <input autoFocus className="w-full bg-slate-900 border border-slate-800 text-lg font-black text-white p-5 rounded-2xl outline-none uppercase italic focus:ring-2 focus:ring-indigo-500/50" value={tempNickname} placeholder="Set nickname..." onChange={e => { setTempNickname(e.target.value); onSelect(index, { ...pokemon, nickname: e.target.value }); }} />
                <div className="grid grid-cols-2 gap-4">
                  {[0, 1].map(i => (
                    <div key={i} className="flex flex-col gap-2">
                      <label className="text-[8px] font-black text-slate-600 uppercase tracking-widest ml-1">{i === 0 ? 'Primary' : 'Secondary'} Type</label>
                      <select className="w-full bg-slate-900 text-xs font-bold uppercase rounded-2xl p-4 border border-slate-800 text-slate-300 outline-none focus:ring-2 focus:ring-indigo-500/30 appearance-none" value={(pokemon.customTypes || pokemon.types.map(t => t.name))[i] || 'none'} onChange={(e) => handleTypeChange(i, e.target.value)}>
                        <option value="none">None</option>
                        {POKEMON_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </section>
            <BattleSetEditor pokemon={pokemon} generation={generation} allItemsList={allItemsList} onChange={updateSet} />
            {supportsAbilities && (
              <section className="bg-slate-900/40 rounded-[2rem] p-6 border border-slate-800/50">
                <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-indigo-400" /> Abilities</h3>
                <div className="flex flex-col gap-3">
                  {effectiveAbilities(pokemon).map(ability => (
                    <button key={ability.name} onClick={() => handleToggleAbility(ability.name)} className={`text-left p-5 rounded-2xl border transition-all ${pokemon.selectedAbility === ability.name ? 'bg-indigo-600 border-indigo-400 text-white shadow-lg' : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'}`}>
                      <div className="flex justify-between items-center mb-1">
                        <span className="text-sm font-black uppercase italic">{ability.name.replace(/-/g, ' ')}</span>
                        {pokemon.selectedAbility === ability.name && <Check className="w-4 h-4" />}
                      </div>
                      {ability.description && <p className={`text-[10px] italic leading-relaxed ${pokemon.selectedAbility === ability.name ? 'text-indigo-100' : 'text-slate-500'}`}>{ability.description}</p>}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className="bg-slate-900/40 rounded-[2rem] p-6 border border-slate-800/50">
              <h3 className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6 flex items-center gap-2"><Zap className="w-4 h-4 text-indigo-400" /> Moves</h3>
              <div className="grid grid-cols-1 gap-4">
                {[0, 1, 2, 3].map(i => (<MoveSearchSelector key={i} selectedMove={pokemon.selectedMoves[i]} onChange={(val) => handleMoveChange(i, val)} placeholder={`Select Move ${i+1}`} options={movesPool} globalOptions={allMovesList} />))}
              </div>
            </section>
            <StatSpreadEditor pokemon={pokemon} generation={generation} onChange={updateSet} />
            <RomHackEditor pokemon={pokemon} generation={generation} onChange={updateSet} />
          </div>
          <div className="fixed bottom-0 left-0 right-0 p-4 bg-slate-950/90 backdrop-blur-xl border-t border-slate-800 flex flex-col gap-3 z-50">
            {onSaveToBox && <button onClick={handleSaveInstance} className={`w-full py-5 rounded-2xl font-black uppercase text-xs transition-all flex items-center justify-center gap-2 shadow-lg ${saving ? 'bg-emerald-600 text-white' : 'bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-400 border border-emerald-500/20'}`}>
              {saving ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saved to Box' : 'Save to Box'}
            </button>}
            <div className="flex gap-3 w-full">
              <button onClick={() => setIsArchitectOpen(false)} className="flex-1 py-5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase text-xs shadow-lg transition-all active:scale-95">Apply & Close</button>
              <button onClick={() => { onSelect(index, null); setIsArchitectOpen(false); }} className="flex-1 py-5 bg-slate-800 text-slate-400 hover:text-red-400 rounded-2xl font-black uppercase text-xs border border-slate-700">{removeLabel}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};

// Redraws only when its own props change, not on every change elsewhere in the app
export const PokemonCard = React.memo(PokemonCardView);
