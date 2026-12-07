import React, { useState, useEffect, useRef } from 'react';
import { notify, confirmAction } from './Notice';
import { Modal } from './Modal';
import { SupporterPanel } from './SupporterPanel';
import { WrappedSetting } from './WrappedSetting';
import { UserProfile, PokemonTeam, BoxPokemon, SavedTeam, SavedEnemyTeam, PokemonData, SelectedMove, AuthState, Access } from '../types';
import { 
  X, Fingerprint, Users, Package, ShieldAlert, 
  Save, Copy, Check, Upload, Trash2, Edit3, 
  Calendar, Trophy, User, RefreshCw,
  Share2, Download, Loader2, Dna,
  UserCheck, BadgeCheck, AlertTriangle, FileText,
  Map, History, Database, LayoutGrid, Link as LinkIcon,
  Crown
} from 'lucide-react';
import { TYPE_COLORS } from '../constants';
import { fetchPokemon, fetchMoveDetails, fetchItemDescription, fetchPokemonBasic } from '../services/pokeApi';
import { KANTO_RIVALS, hydrateRivalTeam, RivalTeam } from '../rivalData';
import { TrainerSprite } from './PokemonSharedUI';
import { competitiveDNA, fromCompetitiveDNA, importShowdown, exportTeam } from '../services/showdown';
import { showdownEditNote } from '../services/romHack';

interface VaultModalProps {
  activeTab: 'profile' | 'teams' | 'box' | 'intel';
  profile: UserProfile;
  teams: SavedTeam[];
  box: BoxPokemon[];
  enemyTeams: SavedEnemyTeam[];
  onClose: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onDeleteTeam: (id: string) => void;
  onRenameTeam: (id: string, newName: string) => void;
  onLoadTeam: (team: PokemonTeam) => void;
  onAddTeam: (team: SavedTeam) => void;
  onSaveImportedTeams?: (teams: { name: string; pokemon: PokemonData[] }[]) => void;
  onClearAllTeams: () => void;
  onDeleteBoxPkmn: (id: string) => void;
  onUpdateBoxNickname: (id: string, name: string) => void;
  onAddToTeamFromBox: (pokemon: BoxPokemon, slotIndex: number) => void;
  onAddBoxPkmn: (pokemon: BoxPokemon) => void;
  onClearAllBox: () => void;
  onDeleteEnemyTeam: (id: string) => void;
  onLoadEnemyTeam: (team: PokemonTeam, metadata?: { name: string; avatar: string }) => void;
  onClearAllEnemyTeams: () => void;
  onDownloadBackup: () => void;
  onImportMasterKey: (key: string) => Promise<void>;
  onLogout?: () => void;
  auth?: AuthState;
  access?: Access | null;
  onAccessChange?: (a: Access) => void;
}

const TRAINER_CLASSES = [
  "Ace Trainer", "Pokemon Master", "Hex Maniac", "Youngster", "Elite Four", 
  "Champion", "Gym Leader", "Ruin Maniac", "Dragon Tamer", "Battle Girl", 
  "Psychic", "Veteran", "Lass", "Cool Trainer", "Beauty", "Poké Fan", 
  "Collector", "Ranger", "Hiker"
];

const TRAINER_AVATARS = [
  { id: 'red', name: "Red" }, { id: 'leaf', name: "Leaf" }, { id: 'ethan', name: "Ethan" },
  { id: 'lyra', name: "Lyra" }, { id: 'brendan', name: "Brendan" }, { id: 'may', name: "May" },
  { id: 'lucas', name: "Lucas" }, { id: 'dawn', name: "Dawn" }, { id: 'hilbert', name: "Hilbert" },
  { id: 'hilda', name: "Hilda" }, { id: 'nate', name: "Nate" }, { id: 'rosa', name: "Rosa" },
  { id: 'calem', name: "Calem" }, { id: 'serena', name: "Serena" }, { id: 'elio', name: "Elio" },
  { id: 'selene', name: "Selene" }, { id: 'blue', name: "Blue" }, { id: 'cynthia', name: "Cynthia" },
  { id: 'steven', name: "Steven" }, { id: 'n', name: "N" }, { id: 'brock', name: "Brock" },
  { id: 'misty', name: "Misty" }, { id: 'erika', name: "Erika" }, { id: 'giovanni', name: "Giovanni" },
  { id: 'hexmaniac', name: "Hex Maniac" }, { id: 'youngster', name: "Youngster" },
  { id: 'hiker', name: "Hiker" }, { id: 'beauty', name: "Beauty" }, { id: 'psychic', name: "Psychic" }
];

const compressHelper = async (text: string) => {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const compressedBlob = await new Response(stream).blob();
  const reader = new FileReader();
  return new Promise<string>((resolve) => {
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      resolve(`H6_${base64}`);
    };
    reader.readAsDataURL(compressedBlob);
  });
};

const decompressHelper = async (encoded: string) => {
  if (!encoded.startsWith('H6_')) {
    const jsonStr = decodeURIComponent(Array.prototype.map.call(atob(encoded.trim()), (c) => 
      '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
    ).join(''));
    return JSON.parse(jsonStr);
  }
  const base64 = encoded.slice(3);
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const decompressedText = await new Response(stream).text();
  return JSON.parse(decompressedText);
};

export const VaultModal: React.FC<VaultModalProps> = (props) => {
  const [currentTab, setCurrentTab] = useState<'profile' | 'teams' | 'box' | 'intel'>(props.activeTab);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [tempProfile, setTempProfile] = useState({ 
    name: props.profile.name, 
    class: props.profile.trainerClass, 
    avatar: props.profile.avatar 
  });
  const [copySuccess, setCopySuccess] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const handleDeleteAccount = async () => {
    setIsDeletingAccount(true);
    setDeleteError(null);
    try {
      const res = await fetch('/api/auth/delete-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete account');
      ['half-dozen-sync-id', 'half-dozen-teams', 'half-dozen-box', 'half-dozen-enemy-teams', 'half-dozen-profile']
        .forEach(k => localStorage.removeItem(k));
      window.location.reload();
    } catch (e: any) {
      setDeleteError(e.message);
      setIsDeletingAccount(false);
    }
  };
  const [importKey, setImportKey] = useState('');
  const [addingToSlot, setAddingToSlot] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tempRenameValue, setTempRenameValue] = useState('');
  
  const [confirmClearType, setConfirmClearType] = useState<'teams' | 'box' | 'intel' | null>(null);
  const [exchangeMode, setExchangeMode] = useState<'none' | 'import' | 'export' | 'showdown'>('none');
  const [exchangeCode, setExchangeCode] = useState('');
  const [exchangePayload, setExchangePayload] = useState<any>(null);
  const [shortLink, setShortLink] = useState<string | null>(null);
  const [isCreatingShortLink, setIsCreatingShortLink] = useState(false);
  const [myShares, setMyShares] = useState<{ id: string; kind: string; name: string | null; created_at: string }[] | null>(null);
  const restoreFileRef = useRef<HTMLInputElement>(null);
  const [exchangeFeedback, setExchangeFeedback] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [intelCategory, setIntelCategory] = useState<'gym' | 'elite' | 'champion' | 'rival'>('gym');

  const tabs = [
    { id: 'profile', label: 'Profile', icon: Fingerprint, color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
    { id: 'teams', label: 'Teams', icon: Users, color: 'text-indigo-400', bg: 'bg-indigo-500/10' },
    { id: 'box', label: 'Storage Box', icon: Package, color: 'text-amber-400', bg: 'bg-amber-500/10' },
    { id: 'intel', label: 'Rival Intel', icon: ShieldAlert, color: 'text-red-400', bg: 'bg-red-500/10' },
  ] as const;

  const handleDownloadBackup = () => {
    props.onDownloadBackup();
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const handleRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setIsProcessing(true);
    try {
      await props.onImportMasterKey(await file.text());
      setExchangeFeedback("Data Restored!");
      setTimeout(() => setExchangeFeedback(null), 3000);
    } catch (e) {
      notify("That file isn't a Half Dozen backup.");
    } finally {
      setIsProcessing(false);
      if (restoreFileRef.current) restoreFileRef.current.value = '';
    }
  };

  const shareUrl = (id: string) => `${window.location.origin}/t/${id}`;

  const loadMyShares = async () => {
    try {
      const res = await fetch('/api/share/mine');
      if (res.ok) setMyShares((await res.json()).shares);
    } catch (e) { /* ignore */ }
  };

  useEffect(() => {
    if (currentTab === 'profile' && props.auth?.user) loadMyShares();
  }, [currentTab, props.auth?.user]);

  const handleCreateShortLink = async () => {
    if (!exchangePayload) return;
    setIsCreatingShortLink(true);
    try {
      const res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payload: exchangePayload }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not create link');
      const link = shareUrl(body.id);
      setShortLink(link);
      await navigator.clipboard.writeText(link).catch(() => {});
      setExchangeFeedback("Short Link Copied!");
      setTimeout(() => setExchangeFeedback(null), 2000);
      if (props.auth?.user) loadMyShares();
    } catch (e: any) {
      notify(e.message);
    } finally {
      setIsCreatingShortLink(false);
    }
  };

  const handleDeleteShare = async (id: string) => {
    if (!(await confirmAction("Delete this short link? Anyone who has it won't be able to open it.", { confirmLabel: 'Delete link' }))) return;
    const res = await fetch(`/api/share/${id}`, { method: 'DELETE' });
    if (res.ok) setMyShares(prev => (prev || []).filter(x => x.id !== id));
  };

  // Turns a pasted link or code into a share payload
  const resolveSharePayload = async (input: string) => {
    const val = input.trim();
    const short = val.match(/(?:\/t\/)?([A-Za-z0-9]{10})\/?$/);
    if (short && (val.includes('/t/') || val.length === 10)) {
      const res = await fetch(`/api/share/${short[1]}`);
      if (!res.ok) throw new Error('not found');
      return (await res.json()).payload;
    }
    return decompressHelper(val.includes('#share=') ? val.split('#share=')[1] : val);
  };

  const handleImport = async () => {
    if (!importKey.trim()) return;
    setIsProcessing(true);
    try {
      await props.onImportMasterKey(importKey);
      setImportKey('');
      setExchangeFeedback("Data Restored!");
      setTimeout(() => setExchangeFeedback(null), 3000);
    } catch (e) {
      notify("That sync key or backup didn't work. Check it and try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClearAll = (type: 'teams' | 'box' | 'intel') => {
    if (confirmClearType !== type) {
      setConfirmClearType(type);
      setTimeout(() => setConfirmClearType(null), 3000);
      return;
    }
    
    if (type === 'teams') props.onClearAllTeams();
    else if (type === 'box') props.onClearAllBox();
    else if (type === 'intel') props.onClearAllEnemyTeams();
    
    setConfirmClearType(null);
    setExchangeFeedback("Deleted All Items");
    setTimeout(() => setExchangeFeedback(null), 2000);
  };

  const handleLoadRival = async (rival: RivalTeam) => {
    setIsProcessing(true);
    try {
      const team = await hydrateRivalTeam(rival);
      props.onLoadEnemyTeam(team, { name: rival.name, avatar: rival.avatar });
      props.onClose();
    } catch (e) {
      notify("Couldn't load that rival team. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const serializePkmnDNA = (p: PokemonData) => ({
    id: p.id,
    n: p.nickname || null,
    a: p.selectedAbility || null,
    i: p.selectedItem || null,
    m: p.selectedMoves.map(m => m.name || null),
    ct: p.customTypes || null,
    ...competitiveDNA(p)
  });

  const handleExportIndividual = async (type: 'team' | 'pkmn', data: any) => {
    setIsProcessing(true);
    try {
      let compactData;
      if (type === 'pkmn') {
        compactData = serializePkmnDNA(data as BoxPokemon);
      } else {
        compactData = {
          n: data.name,
          p: (data.pokemon as PokemonTeam).map(p => p ? serializePkmnDNA(p) : null)
        };
      }
      const payload = { v: 2, t: type === 'pkmn' ? 'p' : 't', d: compactData };
      const code = await compressHelper(JSON.stringify(payload));
      setExchangeCode(code);
      setExchangePayload(payload);
      setShortLink(null);
      setExchangeMode('export');
      setExchangeFeedback(null);
    } catch (e) {
      console.error("Export Error:", e);
    } finally {
      setIsProcessing(false);
    }
  };

  const reconstructPkmnFromDNA = async (dna: any): Promise<PokemonData> => {
    const base = await fetchPokemon(dna.id);
    const itemDesc = dna.i ? await fetchItemDescription(dna.i) : '';
    const reconstructedMoves: SelectedMove[] = await Promise.all(
      (dna.m || [null, null, null, null]).map(async (moveName: string | null) => {
        if (!moveName) return { name: '', type: '', damageClass: '', power: null };
        try {
          const details = await fetchMoveDetails(moveName);
          return { name: moveName, type: details.type, damageClass: details.damageClass, power: details.power };
        } catch (e) {
          return { name: moveName, type: '', damageClass: '', power: null };
        }
      })
    );
    return {
      ...base,
      nickname: dna.n || undefined,
      selectedAbility: dna.a || base.selectedAbility,
      selectedItem: dna.i || '',
      selectedItemDescription: itemDesc,
      selectedMoves: reconstructedMoves,
      customTypes: dna.ct || undefined,
      ...fromCompetitiveDNA(dna)
    };
  };

  const handleImportShowdown = async () => {
    if (!exchangeCode.trim()) return;
    setIsProcessing(true);
    try {
      const { teams, failed } = await importShowdown(exchangeCode, 9);
      if (!teams.length) {
        notify(failed.length ? `Couldn't find: ${failed.join(', ')}.` : "That doesn't look like Showdown team text.");
        return;
      }
      const single = teams.length === 1 && teams[0].pokemon.length === 1 && !teams[0].name;
      if (single) {
        // One Pokemon goes to the Box
        props.onAddBoxPkmn({ ...teams[0].pokemon[0], instanceId: Date.now().toString() + Math.random().toString(36).substr(2, 5) });
        setCurrentTab('box');
      } else {
        const stamp = new Date().toLocaleDateString();
        const named = teams.map((t, i) => ({ name: t.name || `Showdown Import ${stamp}${teams.length > 1 ? ` (${i + 1})` : ''}`, pokemon: t.pokemon }));
        if (props.onSaveImportedTeams) props.onSaveImportedTeams(named);
        else named.forEach((t, i) => props.onAddTeam({ id: `${Date.now()}-${i}`, name: t.name, pokemon: Array.from({ length: 6 }, (_, j) => t.pokemon[j] || null), timestamp: Date.now() }));
        setCurrentTab('teams');
      }
      setExchangeCode('');
      setExchangeMode('none');
      if (failed.length) notify(`Imported, but couldn't find: ${failed.join(', ')}.`);
      setExchangeFeedback(single ? 'Added to Box!' : `Imported ${teams.length} Team${teams.length > 1 ? 's' : ''}!`);
      setTimeout(() => setExchangeFeedback(null), 3000);
    } catch (e) {
      notify("Couldn't import that Showdown text.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyShowdown = async (pokemon: (PokemonData | null)[]) => {
    try {
      const text = await exportTeam(pokemon);
      await navigator.clipboard.writeText(text);
      setExchangeFeedback('Showdown Text Copied!');
      setTimeout(() => setExchangeFeedback(null), 2000);
      const note = showdownEditNote(pokemon);
      if (note) notify(note);
    } catch (e) {
      notify("Couldn't copy the Showdown text.");
    }
  };

  const handleImportIndividual = async () => {
    if (exchangeMode === 'showdown') return handleImportShowdown();
    if (!exchangeCode.trim()) return;
    setIsProcessing(true);
    try {
      const payload = await resolveSharePayload(exchangeCode);
      if (payload?.v === 2) {
        if (payload.t === 't') {
          const pData = await Promise.all(payload.d.p.map((dna: any) => dna ? reconstructPkmnFromDNA(dna) : null));
          const newTeam: SavedTeam = {
            id: Date.now().toString(),
            name: `Imported: ${payload.d.n}`,
            pokemon: pData as PokemonTeam,
            timestamp: Date.now()
          };
          props.onAddTeam(newTeam);
          setCurrentTab('teams');
        } else if (payload.t === 'p') {
          const pData = await reconstructPkmnFromDNA(payload.d);
          const newPkmn: BoxPokemon = { ...pData, instanceId: Date.now().toString() + Math.random().toString(36).substr(2, 5) };
          props.onAddBoxPkmn(newPkmn);
          setCurrentTab('box');
        }
      }
      setExchangeCode('');
      setExchangeMode('none');
      setExchangeFeedback("Data Loaded!");
      setTimeout(() => setExchangeFeedback(null), 3000);
    } catch (e) {
      notify("That link or code didn't work. Check it and try again.");
    } finally {
      setIsProcessing(false);
    }
  };

  const startRename = (id: string, initialValue: string) => {
    setEditingId(id);
    setTempRenameValue(initialValue);
  };

  const confirmRename = (type: 'team' | 'box') => {
    if (!editingId) return;
    if (type === 'team') props.onRenameTeam(editingId, tempRenameValue);
    else props.onUpdateBoxNickname(editingId, tempRenameValue);
    setEditingId(null);
  };

  const ActionGroup = ({ onRename, onExport, onShowdown, onDelete }: any) => (
    <div className="flex bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shrink-0 shadow-lg">
      {onShowdown && <button onClick={onShowdown} className="p-3 hover:bg-red-500/10 text-slate-500 hover:text-red-400 transition-colors border-r border-slate-800" title="Copy as Showdown text" aria-label="Copy as Showdown text"><FileText className="w-4 h-4" /></button>}
      <button onClick={onRename} className="p-3 hover:bg-indigo-500/10 text-slate-500 hover:text-indigo-400 transition-colors border-r border-slate-800" title="Rename"><Edit3 className="w-4 h-4" /></button>
      <button onClick={onExport} className="p-3 hover:bg-amber-500/10 text-slate-500 hover:text-amber-400 transition-colors border-r border-slate-800" title="Share Item"><Share2 className="w-4 h-4" /></button>
      <button onClick={onDelete} className="p-3 hover:bg-red-500/10 text-slate-700 hover:text-red-500 transition-colors" title="Delete"><Trash2 className="w-4 h-4" /></button>
    </div>
  );

  const ClearAllButton = ({ type, count }: { type: 'teams' | 'box' | 'intel', count: number }) => {
    if (count === 0) return null;
    const isConfirming = confirmClearType === type;
    return (
      <button onClick={() => handleClearAll(type)} className={`flex items-center gap-2 px-3 py-2 rounded-lg font-black uppercase text-[10px] transition-all border shadow-lg ${isConfirming ? 'bg-red-600 border-red-500 text-white animate-pulse' : 'bg-slate-950/50 border-slate-800 text-slate-600 hover:text-red-500 hover:border-red-900/40'}`}>
        {isConfirming ? <AlertTriangle className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
        <span>{isConfirming ? 'Confirm?' : 'Clear List'}</span>
      </button>
    );
  };

  const legacyIntel = props.enemyTeams.filter(t => t.isLegacy);
  const manualIntel = props.enemyTeams.filter(t => !t.isLegacy);

  const shareLink = `${window.location.origin}/#share=${exchangeCode}`;

  return (
    <Modal label="Storage and vault" onClose={props.onClose} className="fixed inset-0 z-[300] flex items-center justify-center p-2 sm:p-6 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-[2rem] sm:rounded-[3.5rem] shadow-2xl w-full max-w-6xl h-[95vh] sm:h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300 relative">
        <div className="p-4 sm:p-8 border-b border-slate-800 flex items-center justify-between shrink-0 bg-slate-900/80 backdrop-blur-lg z-[320]">
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-white italic tracking-tighter uppercase leading-none">Storage & Vault</h2>
            <p className="text-[8px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Manage Your Data</p>
          </div>
          <button aria-label="Close" onClick={props.onClose} className="p-3 bg-slate-800 text-white rounded-xl sm:rounded-2xl shadow-xl active:scale-95 transition-transform"><X className="w-5 h-5 sm:w-6 sm:h-6" /></button>
        </div>

        {exchangeFeedback && exchangeMode === 'none' && !isProcessing && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-[340] px-6 py-2 bg-emerald-600 text-white rounded-full text-xs font-black uppercase shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
            <Check className="w-4 h-4" /> {exchangeFeedback}
          </div>
        )}

        {(exchangeMode !== 'none' || isProcessing) && (
          <div className="absolute inset-0 z-[330] bg-slate-950/95 backdrop-blur-xl flex flex-col items-center justify-center p-4 sm:p-6 animate-in fade-in zoom-in-95 duration-300">
            {exchangeMode !== 'none' && !isProcessing && <button aria-label="Close" onClick={() => setExchangeMode('none')} className="absolute top-4 right-4 sm:top-8 sm:right-8 p-3 bg-slate-800 rounded-2xl text-slate-400 hover:text-white transition-colors"><X className="w-6 h-6" /></button>}
            
            {isProcessing ? (
              <div className="text-center space-y-6">
                <Loader2 className="w-16 h-16 animate-spin text-indigo-500 mx-auto" />
                <p className="text-white font-black uppercase italic tracking-widest">Optimizing Data...</p>
              </div>
            ) : exchangeMode === 'export' ? (
              <div className="w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-[2.5rem] p-6 sm:p-12 shadow-2xl text-center space-y-8 animate-in zoom-in-95">
                <div>
                  <h3 className="text-2xl sm:text-4xl font-black text-white uppercase italic tracking-tight mb-2">Share Card</h3>
                  <p className="text-slate-500 font-bold uppercase tracking-widest text-[10px] sm:text-xs italic">Copy Link to send this to a friend</p>
                </div>

                <div className="flex flex-col gap-4 items-center justify-center max-w-sm mx-auto w-full">
                   <button 
                      onClick={() => { navigator.clipboard.writeText(shareLink); setExchangeFeedback("Link Copied!"); setTimeout(() => setExchangeFeedback(null), 2000); }}
                      className="w-full py-5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-3 shadow-lg active:scale-95 transition-all"
                    >
                      <LinkIcon className="w-5 h-5" /> Copy Share Link
                    </button>
                    <button 
                      onClick={() => { navigator.clipboard.writeText(exchangeCode); setExchangeFeedback("Code Copied!"); setTimeout(() => setExchangeFeedback(null), 2000); }}
                      className="w-full py-5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-3 active:scale-95 transition-all"
                    >
                      <Copy className="w-5 h-5" /> Copy Raw Code
                    </button>
                    <button
                      onClick={handleCreateShortLink}
                      disabled={isCreatingShortLink || !exchangePayload}
                      className="w-full py-5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-2xl font-black uppercase text-xs flex items-center justify-center gap-3 shadow-lg active:scale-95 transition-all"
                    >
                      {isCreatingShortLink ? <Loader2 className="w-5 h-5 animate-spin" /> : <LinkIcon className="w-5 h-5" />} Create Short Link
                    </button>
                    {shortLink && (
                      <div className="w-full flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-2xl p-3">
                        <span className="flex-1 truncate text-left text-xs font-mono text-emerald-300">{shortLink}</span>
                        <button onClick={() => { navigator.clipboard.writeText(shortLink); setExchangeFeedback("Short Link Copied!"); setTimeout(() => setExchangeFeedback(null), 2000); }} className="p-2 text-slate-400 hover:text-white" title="Copy"><Copy className="w-4 h-4" /></button>
                      </div>
                    )}
                </div>
                
                {exchangeFeedback && (
                  <div className="px-6 py-2 bg-emerald-600/20 text-emerald-400 border border-emerald-500/30 rounded-full inline-flex items-center gap-2 text-xs font-black uppercase animate-in slide-in-from-bottom-2">
                    <Check className="w-4 h-4" /> {exchangeFeedback}
                  </div>
                )}
              </div>
            ) : (
              <div className="w-full max-w-lg space-y-6 text-center">
                <div className="w-16 h-16 sm:w-20 sm:h-20 bg-indigo-600 rounded-2xl sm:rounded-3xl flex items-center justify-center text-white mx-auto shadow-2xl">
                  {exchangeMode === 'showdown' ? <FileText className="w-8 h-8 sm:w-10 sm:h-10" /> : <Download className="w-8 h-8 sm:w-10 sm:h-10" />}
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl sm:text-3xl font-black text-white uppercase italic tracking-tight">{exchangeMode === 'showdown' ? 'Import from Showdown' : 'Import Shared Data'}</h3>
                  <p className="text-slate-500 font-bold uppercase tracking-widest text-[9px] sm:text-xs">{exchangeMode === 'showdown' ? 'Paste a team, one Pokémon or a whole Teambuilder backup' : 'Paste a link or code to load a Pokémon or Team'}</p>
                </div>
                <div className="space-y-4 w-full">
                  <textarea className="w-full bg-slate-900 border border-slate-700 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-[10px] font-mono text-indigo-300 outline-none h-32 focus:ring-2 focus:ring-indigo-500/50" placeholder={exchangeMode === 'showdown' ? "Paste Showdown text here..." : "Paste link or code here..."} value={exchangeCode} onChange={e => {
                    setExchangeCode(e.target.value);
                  }} />
                  <button onClick={handleImportIndividual} disabled={isProcessing || !exchangeCode.trim()} className="w-full py-4 sm:py-5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl sm:rounded-3xl font-black uppercase text-xs sm:text-sm shadow-xl flex items-center justify-center gap-3">
                    <RefreshCw className="w-5 h-5" /> {exchangeMode === 'showdown' ? 'Import to Vault' : 'Load Shared Item'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-hidden">
          <div className="w-full sm:w-64 bg-slate-950/30 border-b sm:border-b-0 sm:border-r border-slate-800 p-2 sm:p-6 flex flex-col shrink-0">
            <div className="grid grid-cols-4 sm:flex sm:flex-col gap-1 sm:gap-4">
              {tabs.map(tab => (
                <button key={tab.id} onClick={() => { setCurrentTab(tab.id); setConfirmClearType(null); }} className={`flex flex-col-reverse sm:flex-row items-center gap-1 sm:gap-3 p-2 sm:px-4 sm:py-4 rounded-xl sm:rounded-2xl transition-all ${currentTab === tab.id ? `${tab.bg} border border-white/10 shadow-lg` : 'hover:bg-slate-800 text-slate-500'}`}>
                  <span className={`text-[8px] sm:text-xs font-black uppercase tracking-widest text-center sm:text-left ${currentTab === tab.id ? 'text-white' : ''}`}>{tab.label}</span>
                  <tab.icon className={`w-5 h-5 sm:w-6 sm:h-6 ${currentTab === tab.id ? tab.color : ''}`} />
                </button>
              ))}
            </div>
            <div className="mt-auto pt-4 border-t border-slate-800/50 space-y-3">
              <button onClick={() => { setExchangeCode(''); setExchangeMode('showdown'); }} className="w-full flex items-center justify-center gap-2 py-4 bg-red-600/10 hover:bg-red-600/20 text-red-400 border border-red-500/20 rounded-2xl font-black uppercase text-[10px] transition-all">Showdown Import</button>
              <button onClick={() => { setExchangeCode(''); setExchangeMode('import'); }} className="w-full flex items-center justify-center gap-2 py-4 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 rounded-2xl font-black uppercase text-[10px] transition-all">Import Item</button>
            </div>
          </div>

          <div className="flex-1 flex flex-col min-w-0 bg-slate-900/20 overflow-hidden">
            <div className="px-4 py-4 sm:px-8 sm:py-6 border-b border-slate-800/50 flex items-center justify-between shrink-0 bg-slate-900/40">
              <h3 className="text-sm sm:text-xl font-black text-white uppercase italic tracking-tight">{tabs.find(t => t.id === currentTab)?.label}</h3>
              <div className="flex items-center gap-2">
                {currentTab === 'teams' && (<ClearAllButton type="teams" count={props.teams.length} />)}
                {currentTab === 'box' && <ClearAllButton type="box" count={props.box.length} />}
                {currentTab === 'intel' && <ClearAllButton type="intel" count={manualIntel.length} />}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-10 scrollbar-thin">
              {currentTab === 'profile' && (
                <div className="space-y-8 sm:space-y-12 max-w-4xl mx-auto pb-12">
                  <div className="bg-slate-950/50 border border-slate-800 rounded-[1.5rem] sm:rounded-[2.5rem] p-6 sm:p-12 relative overflow-hidden">
                    <div className="flex flex-col sm:flex-row gap-6 sm:gap-10 items-center">
                      <div className="w-32 h-32 sm:w-48 sm:h-48 bg-slate-900 rounded-[1.5rem] sm:rounded-[2.5rem] border-4 border-slate-800 flex items-center justify-center shadow-2xl shrink-0 overflow-hidden relative group/avatar">
                        <TrainerSprite id={isEditingProfile ? tempProfile.avatar : (props.auth?.user?.avatar || props.profile.avatar || 'red')} className="w-full h-full object-contain scale-125 translate-y-2 drop-shadow-xl" />
                      </div>
                      <div className="flex-1 text-center sm:text-left w-full">
                        {isEditingProfile ? (
                          <div className="space-y-6 w-full">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Trainer Name</label>
                                <input className="bg-slate-900 border border-emerald-500 text-white text-lg font-black p-4 rounded-xl w-full outline-none uppercase italic" value={tempProfile.name} onChange={e => setTempProfile({...tempProfile, name: e.target.value})} placeholder="Set Name" />
                              </div>
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Trainer Class</label>
                                <select className="bg-slate-900 border border-slate-700 text-white text-sm font-black p-4 rounded-xl w-full outline-none uppercase appearance-none" value={tempProfile.class} onChange={e => setTempProfile({...tempProfile, class: e.target.value})}>{TRAINER_CLASSES.map(cls => <option key={cls} value={cls}>{cls}</option>)}</select>
                              </div>
                            </div>

                            <div className="space-y-3">
                              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Select Avatar</label>
                              <div className="grid grid-cols-5 sm:grid-cols-8 gap-2 max-h-40 overflow-y-auto p-2 bg-slate-900 rounded-2xl border border-slate-800 scrollbar-thin">
                                {TRAINER_AVATARS.map(avatar => (
                                  <button 
                                    key={avatar.id} 
                                    onClick={() => setTempProfile({...tempProfile, avatar: avatar.id})}
                                    className={`aspect-square rounded-lg border-2 transition-all flex items-center justify-center p-1 ${tempProfile.avatar === avatar.id ? 'border-emerald-500 bg-emerald-500/20 shadow-lg shadow-emerald-500/20' : 'border-slate-800 bg-slate-950 hover:border-slate-700'}`}
                                    title={avatar.name}
                                  >
                                    <TrainerSprite id={avatar.id} className="w-full h-full object-contain" />
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex gap-3">
                              <button onClick={() => setIsEditingProfile(false)} className="flex-1 py-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-black uppercase text-xs shadow-xl transition-all">Cancel</button>
                              <button onClick={() => { props.onUpdateProfile({...props.profile, name: tempProfile.name, trainerClass: tempProfile.class, avatar: tempProfile.avatar}); setIsEditingProfile(false); }} className="flex-[2] py-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black uppercase text-xs shadow-xl transition-all">Save Changes</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-center sm:justify-start gap-4 mb-1">
                              <h2 className="text-3xl sm:text-5xl font-black text-white uppercase italic tracking-tighter">
                                {props.auth?.user?.name || props.profile.name}
                              </h2>
                              <button onClick={() => { setTempProfile({name: props.profile.name, class: props.profile.trainerClass, avatar: props.profile.avatar}); setIsEditingProfile(true); }} className="p-2 text-slate-600 hover:text-emerald-400 transition-colors"><Edit3 className="w-6 h-6" /></button>
                            </div>
                            {props.auth?.user?.email && (
                              <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-widest mb-3 italic">
                                {props.auth.user.email}
                              </p>
                            )}
                            <div className="inline-flex items-center px-4 py-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-full">
                              <p className="text-emerald-400 font-black uppercase tracking-[0.2em] text-[10px] sm:text-xs italic">
                                {props.auth?.user ? 'Architect Account' : props.profile.trainerClass}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8">
                    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
                      <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Backup</h4>
                      <p className="text-[10px] text-slate-500 font-bold uppercase italic">
                        {props.auth?.user ? 'Your account saves automatically. Download a copy any time.' : 'Download a file with your teams, box and profile.'}
                      </p>
                      <button onClick={handleDownloadBackup} disabled={isProcessing} className={`w-full py-4 rounded-2xl font-black uppercase text-[10px] sm:text-xs transition-all flex items-center justify-center gap-2 ${copySuccess ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}>{copySuccess ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />} Download Backup</button>
                    </div>
                    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl">
                      <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Restore From Backup</h4>
                      <input ref={restoreFileRef} type="file" accept=".json,application/json" className="hidden" onChange={e => handleRestoreFile(e.target.files?.[0])} />
                      <button onClick={() => restoreFileRef.current?.click()} disabled={isProcessing} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black uppercase text-[10px] sm:text-xs shadow-lg transition-all flex items-center justify-center gap-2">{isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Restore From File</button>
                      <div className="flex gap-2">
                        <input className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl p-3 text-[10px] font-mono text-indigo-300 outline-none" placeholder="Or paste an old backup key..." value={importKey} onChange={e => setImportKey(e.target.value)} />
                        <button onClick={handleImport} disabled={!importKey || isProcessing} className="px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-black uppercase text-[10px] transition-all"><RefreshCw className="w-4 h-4" /></button>
                      </div>
                    </div>
                    {props.auth?.user && props.access && props.onAccessChange && (
                      <SupporterPanel access={props.access} accountEmail={props.auth.user.email} onAccessChange={props.onAccessChange} />
                    )}
                    {props.auth?.user && <WrappedSetting initial={props.auth.user.wrapped !== false} />}
                    {props.auth?.user && myShares && myShares.length > 0 && (
                      <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-3 shadow-xl md:col-span-2">
                        <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Your Short Links</h4>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                          {myShares.map(sh => (
                            <div key={sh.id} className="flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
                              <span className="text-[9px] font-black uppercase text-slate-500 w-14 shrink-0">{sh.kind === 'team' ? 'Team' : 'Pokémon'}</span>
                              <span className="flex-1 truncate text-xs text-slate-300">{sh.name || 'Untitled'}</span>
                              <span className="hidden sm:block text-[10px] text-slate-600 shrink-0">{new Date(sh.created_at).toLocaleDateString()}</span>
                              <button onClick={() => { navigator.clipboard.writeText(shareUrl(sh.id)); setExchangeFeedback("Link Copied!"); setTimeout(() => setExchangeFeedback(null), 2000); }} className="p-2 text-slate-500 hover:text-white" title="Copy link"><Copy className="w-4 h-4" /></button>
                              <button onClick={() => handleDeleteShare(sh.id)} className="p-2 text-slate-600 hover:text-red-500" title="Delete link"><Trash2 className="w-4 h-4" /></button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {props.onLogout && props.auth?.user && (
                      <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl md:col-span-2">
                        <h4 className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Account Management</h4>
                        <div className="grid grid-cols-1 gap-4">
                          <button 
                            onClick={async () => {
                              if (await confirmAction("Sign out of your account on this device?", { confirmLabel: 'Sign out' })) {
                                props.onLogout?.();
                                props.onClose();
                              }
                            }}
                            className="w-full py-4 bg-red-600/10 hover:bg-red-600/20 text-red-500 border border-red-500/20 rounded-2xl font-black uppercase text-[10px] sm:text-xs transition-all flex items-center justify-center gap-2"
                          >
                            Sign Out of Architect Account
                          </button>
                          {!showDeleteAccount ? (
                            <button
                              onClick={() => { setShowDeleteAccount(true); setDeleteError(null); }}
                              className="w-full py-3 text-slate-500 hover:text-red-400 font-black uppercase text-[10px] transition-all"
                            >
                              Delete my account
                            </button>
                          ) : (
                            <div className="p-4 rounded-2xl border border-red-500/30 bg-red-950/20 space-y-3">
                              <p className="text-[10px] sm:text-xs text-red-300 font-bold leading-relaxed">
                                This permanently deletes your account and all teams, box Pokémon and rivals saved to it. This can't be undone.
                              </p>
                              <input
                                type="password"
                                autoComplete="current-password"
                                className="w-full bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 outline-none focus:border-red-500/50"
                                placeholder="Enter your password to confirm"
                                value={deletePassword}
                                onChange={e => setDeletePassword(e.target.value)}
                              />
                              {deleteError && <p className="text-[10px] text-red-400 font-bold">{deleteError}</p>}
                              <div className="grid grid-cols-2 gap-3">
                                <button
                                  onClick={() => { setShowDeleteAccount(false); setDeletePassword(''); setDeleteError(null); }}
                                  disabled={isDeletingAccount}
                                  className="py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-black uppercase text-[10px] transition-all"
                                >
                                  Cancel
                                </button>
                                <button
                                  onClick={handleDeleteAccount}
                                  disabled={!deletePassword || isDeletingAccount}
                                  className="py-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded-xl font-black uppercase text-[10px] transition-all flex items-center justify-center gap-2"
                                >
                                  {isDeletingAccount && <Loader2 className="w-3 h-3 animate-spin" />} Delete forever
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {currentTab === 'intel' && (
                <div className="space-y-12 pb-20">
                  <div className="flex flex-wrap gap-2 p-1 bg-slate-950/50 rounded-2xl border border-slate-800/50">
                    {[
                      { id: 'gym', label: 'Gym Leaders', icon: Trophy },
                      { id: 'elite', label: 'Elite Four', icon: BadgeCheck },
                      { id: 'champion', label: 'Champions', icon: Crown },
                      { id: 'rival', label: 'Saved Rivals', icon: Map }
                    ].map(cat => (
                      <button 
                        key={cat.id} 
                        onClick={() => setIntelCategory(cat.id as any)}
                        className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-black uppercase text-[10px] transition-all ${intelCategory === cat.id ? 'bg-red-600 text-white shadow-lg shadow-red-900/20' : 'text-slate-500 hover:bg-slate-800'}`}
                      >
                        <cat.icon className="w-4 h-4" />
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {intelCategory !== 'rival' ? (
                    <section className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                      <div className="flex items-center gap-3 px-1">
                        <Trophy className="w-5 h-5 text-red-500" />
                        <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Kanto Region</h3>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                        {KANTO_RIVALS.filter(r => r.category === intelCategory).map(t => (
                          <div key={t.id} className="bg-slate-950/50 border border-slate-800 rounded-2xl p-3 flex flex-col hover:border-red-500/30 transition-all group/intel shadow-md relative overflow-hidden">
                            <div className="flex items-center gap-3 mb-3">
                               <div className="w-10 h-10 bg-slate-900 rounded-lg overflow-hidden border border-slate-800 shrink-0">
                                  <TrainerSprite id={t.avatar} className="w-full h-full scale-125 translate-y-1" />
                               </div>
                               <div className="min-w-0">
                                  <h4 className="text-[11px] font-black text-white uppercase italic truncate leading-none mb-1">{t.name}</h4>
                                  <span className="px-1 py-0.5 bg-red-500/10 text-red-500 text-[6px] font-black uppercase tracking-widest rounded-sm">{t.region}</span>
                               </div>
                            </div>
                            <div className="flex justify-center gap-1 mb-4">
                              {t.pokemon.map((pId, idx) => (
                                <div key={idx} className="w-6 h-6 bg-slate-900 border border-slate-800 rounded-full p-0.5 shrink-0 shadow-sm flex items-center justify-center">
                                  <img loading="lazy" decoding="async" alt="" src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pId}.png`} className="w-full h-full object-contain" />
                                </div>
                              ))}
                            </div>
                            <button onClick={() => handleLoadRival(t)} className="w-full py-2 bg-red-900/80 hover:bg-red-800 text-white rounded-lg font-black uppercase italic text-[9px] shadow-lg transition-all">Scout Team</button>
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : (
                    <section className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-3">
                          <Map className="w-5 h-5 text-indigo-400" />
                          <h3 className="text-xs font-black text-slate-400 uppercase tracking-[0.2em]">Saved Rival Teams</h3>
                        </div>
                        {manualIntel.length > 0 && <ClearAllButton type="intel" count={manualIntel.length} />}
                      </div>
                      {manualIntel.length === 0 ? (
                        <div className="py-12 text-center opacity-30 bg-slate-950/20 rounded-3xl border border-dashed border-slate-800"><Database className="w-8 h-8 mx-auto mb-3" /><p className="font-black uppercase tracking-widest italic text-[10px]">No saved rival teams found</p></div>
                      ) : (
                        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                          {manualIntel.map(t => (
                            <div key={t.id} className="bg-slate-950/50 border border-slate-800 rounded-2xl p-3 flex flex-col hover:border-indigo-500/30 transition-all shadow-md">
                              <h4 className="text-[11px] font-black text-white uppercase italic truncate mb-2">{t.name}</h4>
                              <div className="flex justify-center gap-1 mb-4 overflow-hidden">
                                {t.pokemon.map((p, idx) => (p ? <div key={idx} className="w-6 h-6 bg-slate-900 border border-slate-800 rounded-lg p-0.5 shrink-0"><img loading="lazy" decoding="async" alt="" src={p.sprite} className="w-full h-full object-contain" /></div> : <div key={idx} className="w-6 h-6 border border-dashed border-slate-800 rounded-lg shrink-0" />))}
                              </div>
                              <div className="flex gap-2 mt-auto">
                                <button onClick={() => props.onDeleteEnemyTeam(t.id)} className="p-2 bg-slate-900 text-slate-700 hover:text-red-500 rounded-lg transition-colors"><Trash2 className="w-4 h-4" /></button>
                                <button onClick={() => { props.onLoadEnemyTeam(t.pokemon as PokemonTeam, { name: t.name, avatar: t.avatar || 'red' }); props.onClose(); }} className="flex-1 py-2 bg-indigo-900 text-white rounded-lg font-black uppercase italic text-[9px] shadow-lg transition-all">Load</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </div>
              )}

              {currentTab === 'teams' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 pb-12">
                   {props.teams.length === 0 ? (
                    <div className="col-span-full py-20 text-center opacity-30"><Users className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-4" /><p className="font-black uppercase tracking-widest italic text-xs sm:text-sm">No Saved Teams</p></div>
                  ) : props.teams.map(t => (
                    <div key={t.id} className="bg-slate-950/50 border border-slate-800 rounded-[1.5rem] sm:rounded-3xl p-4 sm:p-6 hover:border-indigo-500/30 transition-all flex flex-col gap-4">
                      <div className="flex justify-between items-start">
                        <div className="flex-1 min-w-0 pr-4">
                          {editingId === t.id ? (<div className="flex items-center gap-2 animate-in zoom-in-95"><input autoFocus className="bg-slate-900 border border-indigo-500 text-white text-sm font-black p-2 rounded-xl w-full outline-none uppercase italic" value={tempRenameValue} onChange={e => setTempRenameValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && confirmRename('team')} /><button onClick={() => confirmRename('team')} className="p-3 bg-indigo-600 text-white rounded-xl"><Check className="w-5 h-5" /></button></div>) : (<><h4 className="text-sm sm:text-lg font-black text-white uppercase italic truncate">{t.name}</h4><span className="text-[8px] text-slate-600 font-bold">{new Date(t.timestamp).toLocaleDateString()}</span></>)}
                        </div>
                        <ActionGroup onRename={() => startRename(t.id, t.name)} onShowdown={() => handleCopyShowdown(t.pokemon)} onExport={() => handleExportIndividual('team', t)} onDelete={() => props.onDeleteTeam(t.id)} />
                      </div>
                      <div className="bg-slate-900/50 rounded-xl p-3 flex items-center justify-between border border-slate-800/50 gap-4">
                        <div className="flex -space-x-3">{t.pokemon.map((p, idx) => p ? <img loading="lazy" decoding="async" alt="" key={idx} src={p.sprite} className="w-8 h-8 sm:w-10 sm:h-10 object-contain drop-shadow-md" /> : <div key={idx} className="w-8 h-8 sm:w-10 sm:h-10 rounded-full border border-dashed border-slate-800" />)}</div>
                        <button onClick={() => { props.onLoadTeam(t.pokemon); props.onClose(); }} className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl font-black uppercase text-[10px] italic shadow-lg active:scale-95">Load Team</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {currentTab === 'box' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 pb-12">
                   {props.box.length === 0 ? (
                    <div className="col-span-full py-20 text-center opacity-30"><Package className="w-12 h-12 sm:w-16 sm:h-16 mx-auto mb-4" /><p className="font-black uppercase tracking-widest italic text-xs sm:text-sm">Storage is Empty</p></div>
                  ) : props.box.map(p => (
                    <div key={p.instanceId} className="bg-slate-950/50 border border-slate-800 rounded-[1.5rem] sm:rounded-3xl p-4 hover:border-amber-500/30 transition-all flex flex-col gap-4">
                      <div className="flex gap-4">
                        <div className="w-16 h-16 bg-slate-900 rounded-xl flex items-center justify-center p-2 shrink-0"><img loading="lazy" decoding="async" alt="" src={p.sprite} className="w-full h-full object-contain" /></div>
                        <div className="flex-1 min-w-0">
                          {editingId === p.instanceId ? (<div className="flex items-center gap-1.5 animate-in zoom-in-95"><input autoFocus className="bg-slate-900 border border-amber-500 text-white text-[10px] font-black p-2 rounded-lg w-full outline-none uppercase" value={tempRenameValue} onChange={e => setTempRenameValue(e.target.value)} onKeyDown={e => e.key === 'Enter' && confirmRename('box')} /><button onClick={() => confirmRename('box')} className="p-2 bg-amber-600 text-white rounded-lg"><Check className="w-4 h-4" /></button></div>) : (<><h4 className="text-xs sm:text-sm font-black text-white uppercase italic truncate">{p.nickname || p.name}</h4><p className="text-[8px] text-slate-600 font-black uppercase tracking-widest">{p.name}</p><div className="flex gap-1 mt-1">{(p.customTypes || p.types.map(t => t.name)).map(tName => <div key={tName} className="w-2 h-2 rounded-full" style={{backgroundColor: TYPE_COLORS[tName] || '#777'}} />)}</div></>)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-slate-800/50">
                        <ActionGroup onRename={() => startRename(p.instanceId, p.nickname || p.name)} onShowdown={() => handleCopyShowdown([p])} onExport={() => handleExportIndividual('pkmn', p)} onDelete={() => props.onDeleteBoxPkmn(p.instanceId)} />
                        <div className="relative">{addingToSlot === p.instanceId ? (<div className="flex gap-1 bg-amber-600 p-1 rounded-xl animate-in zoom-in-95">{[0,1,2,3,4,5].map(idx => (<button key={idx} onClick={() => { props.onAddToTeamFromBox(p, idx); setAddingToSlot(null); props.onClose(); }} className="w-8 h-8 flex items-center justify-center bg-amber-500 text-white rounded-lg font-black text-xs">{idx+1}</button>))}</div>) : (<button onClick={() => setAddingToSlot(p.instanceId)} className="px-4 py-2 bg-amber-600 text-white rounded-xl font-black uppercase text-[10px] shadow-lg">To Team</button>)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};