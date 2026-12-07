import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { notify, confirmAction } from './Notice';
import { PokemonData, PokemonTeam } from '../types';
import { exportTeam, importShowdown } from '../services/showdown';
import { showdownEditNote } from '../services/romHack';
import { X, FileText, Copy, Check, Loader2, Download, Archive } from 'lucide-react';

interface ShowdownModalProps {
  team: PokemonTeam;
  generation: number;
  onClose: () => void;
  onLoadTeam: (team: PokemonTeam) => void;
  onSaveTeams: (teams: { name: string; pokemon: PokemonData[] }[]) => void;
}

export const ShowdownModal: React.FC<ShowdownModalProps> = ({ team, generation, onClose, onLoadTeam, onSaveTeams }) => {
  const hasTeam = team.some(p => p);
  const [tab, setTab] = useState<'export' | 'import'>(hasTeam ? 'export' : 'import');
  const [exportText, setExportText] = useState('');
  const [exporting, setExporting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [busy, setBusy] = useState<'load' | 'save' | null>(null);

  useEffect(() => {
    if (tab !== 'export' || !hasTeam) return;
    let cancelled = false;
    setExporting(true);
    exportTeam(team)
      .then(text => { if (!cancelled) setExportText(text); })
      .catch(() => { if (!cancelled) setExportText(''); })
      .finally(() => { if (!cancelled) setExporting(false); });
    return () => { cancelled = true; };
  }, [tab, team, hasTeam]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(exportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("Couldn't copy automatically. Select the text and copy it instead.");
    }
  };

  const runImport = async (mode: 'load' | 'save') => {
    if (!importText.trim()) return;
    if (mode === 'load' && hasTeam && !(await confirmAction('Replace your active team with the imported one?', { confirmLabel: 'Replace team' }))) return;
    setBusy(mode);
    try {
      const { teams, failed } = await importShowdown(importText, generation);
      if (!teams.length) {
        notify(failed.length ? `Couldn't find: ${failed.join(', ')}.` : "That doesn't look like Showdown team text.");
        return;
      }
      if (mode === 'load') {
        const first = teams[0].pokemon;
        onLoadTeam(Array.from({ length: 6 }, (_, i) => first[i] || null));
      } else {
        const stamp = new Date().toLocaleDateString();
        onSaveTeams(teams.map((t, i) => ({ name: t.name || `Showdown Import ${stamp}${teams.length > 1 ? ` (${i + 1})` : ''}`, pokemon: t.pokemon })));
      }
      if (failed.length) notify(`Imported, but couldn't find: ${failed.join(', ')}.`);
      else notify(mode === 'load'
        ? 'Team loaded.'
        : `Saved ${teams.length} team${teams.length > 1 ? 's' : ''} to the Vault.`, 'success');
      onClose();
    } catch (e) {
      console.error('Showdown import failed', e);
      notify("Couldn't import that text. Please check it and try again.");
    } finally {
      setBusy(null);
    }
  };

  const tabClass = (t: typeof tab) => `flex-1 py-3 rounded-xl font-black uppercase text-[10px] tracking-widest transition-all ${tab === t ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:text-white hover:bg-slate-800'}`;

  return (
    <Modal label="Showdown import and export" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 sm:p-6 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-600/10 border border-red-500/20 rounded-xl"><FileText className="w-5 h-5 text-red-400" /></div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-none">Showdown</h2>
              <p className="text-[9px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Copy your team out or paste one in</p>
            </div>
          </div>
          <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white transition-colors"><X className="w-6 h-6" /></button>
        </div>

        <div className="px-5 sm:px-6 pt-5 flex gap-2" role="tablist">
          <button role="tab" aria-selected={tab === 'export'} className={tabClass('export')} onClick={() => setTab('export')}>Export Team</button>
          <button role="tab" aria-selected={tab === 'import'} className={tabClass('import')} onClick={() => setTab('import')}>Import</button>
        </div>

        <div className="p-5 sm:p-6 flex-1 overflow-y-auto space-y-4">
          {tab === 'export' ? (
            !hasTeam ? (
              <p className="text-center text-slate-500 text-sm font-bold py-12">Add Pokémon to your active team to export it.</p>
            ) : (
              <>
                <div className="relative">
                  <textarea
                    readOnly
                    aria-label="Showdown text for your active team"
                    value={exporting ? '' : exportText}
                    onFocus={e => e.target.select()}
                    className="w-full h-72 bg-slate-950 border border-slate-800 rounded-2xl p-4 text-[11px] font-mono text-indigo-200 outline-none focus:ring-2 focus:ring-indigo-500/40 resize-none"
                  />
                  {exporting && <Loader2 className="w-6 h-6 animate-spin text-indigo-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />}
                </div>
                <button
                  onClick={copy}
                  disabled={exporting || !exportText}
                  className={`w-full py-4 rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2 shadow-lg transition-all active:scale-95 disabled:opacity-40 ${copied ? 'bg-emerald-600 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'}`}
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? 'Copied' : 'Copy for Showdown'}
                </button>
                {showdownEditNote(team) && (
                  <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 leading-relaxed">{showdownEditNote(team)}</p>
                )}
                <p className="text-[10px] text-slate-500 text-center">In Showdown's Teambuilder, choose <span className="text-slate-300 font-bold">New Team → Import from text</span> and paste.</p>
              </>
            )
          ) : (
            <>
              <textarea
                aria-label="Paste Showdown team text"
                value={importText}
                onChange={e => setImportText(e.target.value)}
                placeholder={'Paste a team or a single Pokémon from Showdown, e.g.\n\nGreat Tusk @ Booster Energy\nAbility: Protosynthesis\nTera Type: Ground\nEVs: 252 Atk / 4 Def / 252 Spe\nJolly Nature\n- Headlong Rush\n- Close Combat\n- Ice Spinner\n- Rapid Spin'}
                className="w-full h-72 bg-slate-950 border border-slate-800 rounded-2xl p-4 text-[11px] font-mono text-indigo-200 outline-none focus:ring-2 focus:ring-indigo-500/40 resize-none placeholder:text-slate-700"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  onClick={() => runImport('load')}
                  disabled={!!busy || !importText.trim()}
                  className="py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all"
                >
                  {busy === 'load' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Load as Active Team
                </button>
                <button
                  onClick={() => runImport('save')}
                  disabled={!!busy || !importText.trim()}
                  className="py-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-2 border border-slate-700 active:scale-95 transition-all"
                >
                  {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />} Save to Vault
                </button>
              </div>
              <p className="text-[10px] text-slate-500 text-center">A whole Teambuilder backup works too: each team is saved separately.</p>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
