import React from 'react';
import { NuzlockeGame, GUIDE_GAMES, ROM_HACK_LIST } from '../services/nuzlocke';
import { getChartForGen } from '../constants';
import { LevelCap, CAP_NOTES } from '../services/nuzlockeCaps';
import type { GameAreas } from '../services/nuzlockeAreas';
import { formatName } from '../services/pokeApi';
import { Skull, Gauge, MapPin, BookOpen, ChevronRight } from 'lucide-react';

// Public Nuzlocke guide for one game at /nuzlocke/<slug>: level caps and every area with its
// wild Pokémon. Pure markup from props, so scripts/prerender.tsx renders the same page to
// static HTML for search engines and AI tools.
const card = 'bg-slate-900 border border-slate-800 rounded-[1.5rem] sm:rounded-[2rem]';
const h2 = 'text-lg sm:text-xl font-black text-white uppercase italic flex items-center gap-2 mb-4';

export const startRunHref = (gameKey: string) => `/nuzlocke?new=${gameKey}`;

export const GameGuide: React.FC<{
  game: NuzlockeGame;
  caps: LevelCap[];
  areas: GameAreas | null;
  onStart?: (gameKey: string) => void;
  onNavigate?: (href: string) => void;
}> = ({ game, caps, areas, onStart, onNavigate }) => {
  const link = (href: string) => (e: React.MouseEvent) => {
    if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onNavigate(href);
  };
  const start = (e: React.MouseEvent) => {
    if (!onStart) return;
    e.preventDefault();
    onStart(game.key);
  };
  const withPokemon = !!areas?.areas.some(a => a.pokemon?.length);
  const capWhen = (c: LevelCap, i: number) => {
    const alola = game.key === 'sm' || game.key === 'usum';
    const unit = alola ? 'trial' : 'badge';
    if (i > 0 && caps[i - 1].badge === c.badge && c.badge >= 8) return `After the boss above`;
    return c.badge === 0 ? `First ${alola ? 'trial' : 'gym'}` : `With ${c.badge} ${unit}${c.badge === 1 ? '' : 's'}`;
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      <nav aria-label="Breadcrumb" className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5">
        <a href="/nuzlocke" onClick={link('/nuzlocke')} className="hover:text-white">Nuzlocke tracker</a>
        <ChevronRight className="w-3 h-3" />
        <span className="text-slate-400">{game.name}</span>
      </nav>

      <header className="space-y-3">
        <h1 className="text-3xl sm:text-5xl font-black text-white uppercase italic tracking-tight leading-none">{game.name} Nuzlocke</h1>
        <p className="text-sm sm:text-base text-slate-400 max-w-3xl leading-relaxed">
          {game.hack ? <>Level caps for every gym leader and boss in {game.name} {game.hack.version}, the {game.hack.base}-based ROM hack</> : <>Level caps for every gym leader and boss in Pokémon {game.name}</>}{withPokemon ? ', and every area with the wild Pokémon you can find there' : ', and every area to log an encounter in'}. Use them to plan your run, then track it free on Half Dozen.
        </p>
      </header>

      <div className={`${card} p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between`}>
        <div>
          <p className="text-base font-black text-white uppercase italic">Track your {game.name} Nuzlocke</p>
          <p className="text-sm text-slate-400 mt-1">Log encounters by area, see your next level cap, and send fainted Pokémon to the graveyard. Free, no sign-up needed.</p>
        </div>
        <a href={startRunHref(game.key)} onClick={start} className="shrink-0 flex items-center gap-2 px-6 py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase italic text-xs tracking-widest shadow-xl">
          <Skull className="w-4 h-4" /> Start a run
        </a>
      </div>

      {caps.length > 0 && (
        <section className={`${card} p-5 sm:p-6`}>
          <h2 className={h2}><Gauge className="w-5 h-5 text-sky-400" /> {game.name} level caps</h2>
          <p className="text-sm text-slate-400 mb-4">A level cap is the highest level on the next boss's team. Most Nuzlocke rules keep your party at or below it.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-black uppercase tracking-widest text-slate-500">
                  <th className="py-2 pr-4">Boss</th><th className="py-2 pr-4">Level cap</th><th className="py-2">When</th>
                </tr>
              </thead>
              <tbody>
                {caps.map((c, i) => (
                  <tr key={`${c.label}-${i}`} className="border-t border-slate-800">
                    <td className="py-2.5 pr-4 font-bold text-white">{c.label}</td>
                    <td className="py-2.5 pr-4 font-black text-sky-300">Lv {c.level}</td>
                    <td className="py-2.5 text-slate-400">{capWhen(c, i)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {CAP_NOTES[game.key] && <p className="text-xs text-slate-500 mt-4">{CAP_NOTES[game.key]}</p>}
        </section>
      )}

      {(() => {
        const changes = ROM_HACK_LIST.find(h => h.key === game.key) as { chart?: Record<string, Record<string, number>> } | undefined;
        if (!changes?.chart) return null;
        const official = getChartForGen(game.generation);
        const word = (m: number) => m === 0 ? 'no effect' : m === 2 ? 'super effective (2×)' : m === 0.5 ? 'not very effective (½×)' : 'normal damage (1×)';
        const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
        return (
          <section className={`${card} p-5 sm:p-6`}>
            <h2 className={h2}><Gauge className="w-5 h-5 text-amber-400" /> {game.name} type chart changes</h2>
            <ul className="text-sm text-slate-300 space-y-2 list-disc pl-5">
              {Object.entries(changes.chart).flatMap(([atk, row]) => Object.entries(row).map(([def, m]) => (
                <li key={atk + def}>{cap(atk)} against {cap(def)}: <span className="font-bold text-white">{word(m)}</span> (officially {word(official[atk]?.[def] ?? 1)}).</li>
              )))}
            </ul>
            <p className="text-xs text-slate-500 mt-3">Half Dozen uses these in {game.name} runs, the catch planner, and the team builder when you load a {game.name} party.</p>
          </section>
        );
      })()}

      {areas && areas.areas.length > 0 && (
        <section className={`${card} p-5 sm:p-6`}>
          <h2 className={h2}><MapPin className="w-5 h-5 text-indigo-400" /> {game.name} areas{withPokemon ? ' and wild Pokémon' : ''}</h2>
          <p className="text-sm text-slate-400 mb-4">{areas.areas.length} areas. In a Nuzlocke you may only catch the first Pokémon you meet in each one. Routes are listed first, then every other place A to Z.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {areas.areas.map(a => (
              <div key={a.name} className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                <h3 className="text-sm font-black text-white">{a.name}</h3>
                {a.pokemon && a.pokemon.length > 0 && (
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{a.pokemon.map(id => formatName(areas.names[id] || String(id))).join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className={`${card} p-5 sm:p-6`}>
        <h2 className={h2}><BookOpen className="w-5 h-5 text-emerald-400" /> Nuzlocke rules</h2>
        <ul className="text-sm text-slate-300 space-y-2 list-disc pl-5">
          <li>Catch only the first Pokémon you meet in each area. If it flees or faints, that area is used up.</li>
          <li>A Pokémon that faints is dead: release it or box it for good.</li>
          <li>Nickname every Pokémon you catch.</li>
          <li>Common extras: the dupes clause (skip species you already have), the shiny clause (shinies can always be caught) and level caps.</li>
          <li>Playing with a friend? In a Soul Link, Pokémon caught in the same area are a pair, and when one falls, so does its partner.</li>
        </ul>
      </section>

      <section>
        <h2 className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-3">Nuzlocke guides for other games</h2>
        <div className="flex flex-wrap gap-2">
          {GUIDE_GAMES.filter(g => g.key !== game.key).map(g => (
            <a key={g.key} href={`/nuzlocke/${g.slug}`} onClick={link(`/nuzlocke/${g.slug}`)} className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-indigo-500/50 text-xs font-bold text-slate-300 hover:text-white">{g.name}</a>
          ))}
        </div>
      </section>

      {game.hack ? (
        <p className="text-[11px] text-slate-600">Level caps are the highest level on each boss's team, and areas and changed Pokémon come from {game.name}'s own documentation{game.hack.sources.length ? <> (<a href={game.hack.sources[0]} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-400">source</a>)</> : ''}, for version {game.hack.version}. In a run, Pokémon you catch get the hack's types, abilities and base stats automatically. Half Dozen is an unofficial fan tool, not affiliated with the hack's makers, Nintendo, Game Freak or The Pokémon Company.</p>
      ) : (
        <p className="text-[11px] text-slate-600">Level caps are the highest level on each boss's first-battle team, checked against Bulbapedia. Area and encounter data comes from PokéAPI. Half Dozen is an unofficial fan tool, not affiliated with Nintendo, Game Freak or The Pokémon Company.</p>
      )}
    </main>
  );
};

/** Static intro for /nuzlocke (what search engines and AI tools see before the app loads). */
export const NuzlockeHubIntro: React.FC = () => (
  <main className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-6">
    <h1 className="text-3xl sm:text-5xl font-black text-white uppercase italic tracking-tight leading-none">Free Nuzlocke Tracker</h1>
    <p className="text-sm sm:text-base text-slate-400 max-w-3xl leading-relaxed">Track your Pokémon Nuzlocke runs on Half Dozen: log the first encounter in each area, follow level caps for every gym, keep a party and Box per run, and send fainted Pokémon to the graveyard with what took them out. Share your run with a link, or play a Soul Link with a friend. Free, and it works without an account.</p>
    <h2 className="text-lg font-black text-white uppercase italic">Level caps and areas by game</h2>
    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {GUIDE_GAMES.map(g => <li key={g.key}><a href={`/nuzlocke/${g.slug}`} className="text-indigo-300 hover:text-white text-sm font-bold">{g.name} Nuzlocke: level caps and areas</a></li>)}
    </ul>
  </main>
);
