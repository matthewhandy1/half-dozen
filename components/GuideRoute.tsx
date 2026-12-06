import React, { useEffect, useState } from 'react';
import { GameGuide } from './GameGuide';
import { gameBySlug } from '../services/nuzlocke';
import { LEVEL_CAPS } from '../services/nuzlockeCaps';
import { loadGameAreas, GameAreas } from '../services/nuzlockeAreas';
import { Loader2 } from 'lucide-react';

// In-app wrapper for a game guide: loads that game's area list, then shows the guide.
export const GuideRoute: React.FC<{ slug: string; onStart: (gameKey: string) => void; onNavigate: (href: string) => void }> = ({ slug, onStart, onNavigate }) => {
  const game = gameBySlug(slug);
  const [areas, setAreas] = useState<GameAreas | null | undefined>(undefined);
  useEffect(() => {
    if (!game) return;
    let live = true;
    setAreas(undefined);
    loadGameAreas(game.key).then(a => { if (live) setAreas(a); });
    document.title = `${game.name} Nuzlocke Level Caps & Areas | Half Dozen`;
    window.scrollTo(0, 0);
    return () => { live = false; };
  }, [slug]);
  if (!game) {
    return <main className="max-w-3xl mx-auto px-4 py-20 text-center text-slate-400">That guide doesn't exist. <a href="/nuzlocke" onClick={e => { e.preventDefault(); onNavigate('/nuzlocke'); }} className="text-indigo-400">See all Nuzlocke guides</a>.</main>;
  }
  if (areas === undefined) return <div className="flex justify-center py-32"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>;
  return <GameGuide game={game} caps={LEVEL_CAPS[game.key] || []} areas={areas} onStart={onStart} onNavigate={onNavigate} />;
};
