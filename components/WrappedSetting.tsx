import React, { useState } from 'react';
import { notify } from './Notice';
import { Sparkles } from 'lucide-react';

// Vault > Profile: Half Dozen Wrapped opt-in/out. Turning it off deletes the counts kept so far.
export const WrappedSetting: React.FC<{ initial: boolean }> = ({ initial }) => {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    const next = !on;
    setBusy(true);
    try {
      const res = await fetch('/api/me/wrapped', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: next }) });
      if (!res.ok) throw new Error();
      setOn(next);
      notify(next ? "Wrapped is on. We'll start counting from today." : 'Wrapped is off, and your counts so far are deleted.', 'success');
    } catch { notify("Couldn't save that. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 shadow-xl md:col-span-2 flex items-start gap-4">
      <Sparkles className="w-6 h-6 shrink-0 text-indigo-400" />
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-black uppercase italic text-indigo-300">Half Dozen Wrapped</h4>
        <p className="text-xs text-slate-400 leading-relaxed mt-1">At the end of the year, see your year on Half Dozen: teams built, favourite Pokémon and types, Nuzlocke wins, wipes and the moments that took your Pokémon out. To make it, we keep yearly counts of those things for your account (no browsing history). Only you see them.</p>
      </div>
      <button role="switch" aria-checked={on} aria-label="Half Dozen Wrapped" onClick={toggle} disabled={busy}
        className={`shrink-0 w-12 h-7 rounded-full p-1 transition-colors ${on ? 'bg-indigo-600' : 'bg-slate-700'} disabled:opacity-50`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
};
