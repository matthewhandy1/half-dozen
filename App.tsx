
import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import { notify, NoticeHost } from './components/Notice';
import { Modal } from './components/Modal';
import { PokemonCard } from './components/PokemonCard';
import { TypeChart } from './components/TypeChart';
import { OffensiveMatrix } from './components/OffensiveMatrix';
import { TeamRecommendations } from './components/TeamRecommendations';
import { EnemyTeamSection } from './components/EnemyTeamSection';
import { PokemonData, PokemonTeam, BoxPokemon, SavedTeam, SavedEnemyTeam, UserProfile, MasterSyncPackage, User, AuthState, NuzlockeRun, Access } from './types';
import { fetchAllPokemonNames, fetchPokemon, fetchAllMoves, fetchAllItems, fetchItemDescription, fetchMoveDetails } from './services/pokeApi';
import { STAT_ABBREVIATIONS, GENERATIONS } from './constants';
import { fromCompetitiveDNA } from './services/showdown';
import { Sparkles, FileText, Trash2, Save, Check, BarChart3, LayoutGrid, Fingerprint, PackagePlus, X, User as UserIcon, Loader2, Info, Heart, Layers, HelpCircle, Download, ShieldAlert, LogIn, Skull } from 'lucide-react';
import { TrainerSprite } from './components/PokemonSharedUI';
import { DEFAULT_RIVAL_TEAM } from './defaultRival';
import { effectiveStats } from './services/romHack';
import { TypeRulesContext } from './services/typeRules';
import { hasHackChart } from './constants';
import { gameByKey } from './services/nuzlocke';
import { LATEST_CHANGE } from './changelog';

// Pop-up windows load on first open, so the charting library and the vault
// aren't part of the first download. If the site was updated since this page
// loaded, the old file is gone: say so instead of crashing the page.
const UpdatedSinceLoad: React.FC = () => {
  useEffect(() => notify("Half Dozen was just updated. Refresh the page to open this."), []);
  return null;
};
const lazyPart = <C extends React.ComponentType<any>>(load: () => Promise<C>) =>
  lazy<C>(() => load().then(c => ({ default: c }), () => ({ default: UpdatedSinceLoad as unknown as C })));
const TeamStats = lazyPart(() => import('./components/TeamStats').then(m => m.TeamStats));
const VaultModal = lazyPart(() => import('./components/VaultModal').then(m => m.VaultModal));
const InfoModal = lazyPart(() => import('./components/InfoModal').then(m => m.InfoModal));
const ContactModal = lazyPart(() => import('./components/ContactModal').then(m => m.ContactModal));
const AuthModal = lazyPart(() => import('./components/AuthModal').then(m => m.AuthModal));
const ChangelogModal = lazyPart(() => import('./components/ChangelogModal').then(m => m.ChangelogModal));
const TermsModal = lazyPart(() => import('./components/TermsModal').then(m => m.TermsModal));
const PrivacyModal = lazyPart(() => import('./components/PrivacyModal').then(m => m.PrivacyModal));
const ShowdownModal = lazyPart(() => import('./components/ShowdownModal').then(m => m.ShowdownModal));
const NuzlockePage = lazyPart(() => import('./components/NuzlockePage').then(m => m.NuzlockePage));
const RunSharePage = lazyPart(() => import('./components/RunSharePage').then(m => m.RunSharePage));
const GuideRoute = lazyPart(() => import('./components/GuideRoute').then(m => m.GuideRoute));

const SUPPORT_URL = 'https://ko-fi.com/halfdozen';
const isNuzlockePath = () => /^\/nuzlocke\/?$/.test(window.location.pathname);
const sharedRunId = () => window.location.pathname.match(/^\/r\/([A-Za-z0-9]{10})\/?$/)?.[1] || null;
const guideSlug = () => window.location.pathname.match(/^\/nuzlocke\/([a-z0-9-]+)\/?$/)?.[1] || null;
type View = 'builder' | 'nuzlocke' | 'run' | 'guide';
const viewForPath = (): View => isNuzlockePath() ? 'nuzlocke' : sharedRunId() ? 'run' : guideSlug() ? 'guide' : 'builder';
const DEFAULT_TITLE = 'Half Dozen | Pokemon Team Architect & VGC Team Builder';

const APP_VERSION = "7.9.0";

const PokeballIcon: React.FC<{ className?: string }> = ({ className }) => (
  <div className={`relative w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-slate-950 overflow-hidden shadow-sm ${className}`}>
    <div className="absolute top-0 left-0 w-full h-1/2 bg-red-500 border-b border-slate-950" />
    <div className="absolute bottom-0 left-0 w-full h-1/2 bg-white" />
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-white border border-slate-950 z-10" />
  </div>
);

const HeaderTrainerSprite: React.FC<{ name: string }> = ({ name }) => {
  const [status, setStatus] = useState<'loading' | 'error' | 'success'>('loading');
  const url = `https://play.pokemonshowdown.com/sprites/trainers/${name}.png`;

  return (
    <div className="w-full h-full flex items-center justify-center overflow-hidden shrink-0">
      {status === 'loading' && <Loader2 className="w-4 h-4 animate-spin text-slate-600" />}
      {status === 'error' && <UserIcon className="w-5 h-5 text-slate-700" />}
      <img 
        src={url} 
        alt="Trainer" 
        className={`w-full h-full object-contain scale-125 translate-y-1 ${status === 'success' ? 'block' : 'hidden'}`}
        onLoad={() => setStatus('success')}
        onError={() => setStatus('error')}
      />
    </div>
  );
};

const miniaturize = (p: PokemonData | null): PokemonData | null => {
  if (!p) return null;
  const { availableMoves, abilities, stats, ...essential } = p;
  return { 
    ...essential, 
    stats: [], 
    abilities: [] 
  } as PokemonData;
};

const decompress = async (encoded: string) => {
  if (!encoded.startsWith('H6_')) {
    // Fallback for legacy raw base64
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

// JSON with object keys sorted, so the same data always gives the same text
// (the database stores JSON with its keys in its own order)
const stableStringify = (value: any): string => JSON.stringify(value, (_key, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.keys(v).sort().reduce((o: any, k) => { o[k] = v[k]; return o; }, {})
    : v
);

// Older versions stored 9 built-in champion teams in every account. Nothing shows
// them (Rival Intel has its own list), so they're dropped to keep saves small.
const withoutLegacy = (list: SavedEnemyTeam[]): SavedEnemyTeam[] => list.filter(t => !t.isLegacy);

const defaultProfile = (): UserProfile => ({
  name: "RED",
  trainerClass: "Ace Trainer",
  joinedAt: Date.now(),
  trainerId: `HD-${Math.floor(10000 + Math.random() * 90000)}`,
  avatar: 'red'
});

const emptyTeam = (): PokemonTeam => [null, null, null, null, null, null];

const App: React.FC = () => {
  // Signed out, the active team is kept in this browser (without the move/stat lists,
  // which are re-fetched on load) so a refresh doesn't lose it
  const [team, setTeam] = useState<PokemonTeam>(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('half-dozen-team') || 'null');
      if (Array.isArray(stored) && stored.length === 6) return stored;
    } catch (e) {}
    return emptyTeam();
  });
  const [enemyTeam, setEnemyTeam] = useState<PokemonTeam>(() => DEFAULT_RIVAL_TEAM.map(p => p && { ...p }));
  const [activeRival, setActiveRival] = useState<{ name: string; avatar: string } | null>(null);
  const [pokemonList, setPokemonList] = useState<{ name: string; id: number }[]>([]);
  const [allMovesList, setAllMovesList] = useState<string[]>([]);
  const [allItemsList, setAllItemsList] = useState<string[]>([]);
  const [selectedGen, setSelectedGen] = useState(9);
  // A ROM hack whose type chart the team builder uses (set by loading that hack's Nuzlocke party)
  const [chartRules, setChartRules] = useState<string | null>(null);
  const [showSavedFeedback, setShowSavedFeedback] = useState(false);
  const [showBulkStashFeedback, setShowBulkStashFeedback] = useState(false);
  const [isNamingTeam, setIsNamingTeam] = useState(false);
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [teamNameToSave, setTeamNameToSave] = useState('');
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [isShowdownOpen, setIsShowdownOpen] = useState(false);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const openPrivacy = () => { window.history.pushState(null, '', '/privacy'); setIsPrivacyOpen(true); };
  const closePrivacy = () => { setIsPrivacyOpen(false); if (window.location.pathname.startsWith('/privacy')) window.history.replaceState(null, '', '/'); };
  useEffect(() => {
    const onPop = () => setIsPrivacyOpen(window.location.pathname.replace(/\/$/, '') === '/privacy');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const openTerms = () => { window.history.pushState(null, '', '/terms'); setIsTermsOpen(true); };
  const closeTerms = () => { setIsTermsOpen(false); if (window.location.pathname.startsWith('/terms')) window.history.replaceState(null, '', '/'); };
  useEffect(() => {
    const onPop = () => setIsTermsOpen(window.location.pathname.replace(/\/$/, '') === '/terms');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [hasUnseenChanges, setHasUnseenChanges] = useState(() => {
    try { return (localStorage.getItem('half-dozen-seen-changelog') || '') !== LATEST_CHANGE; } catch { return false; }
  });

  // The changelog has its own address (/changelog) so it can be linked to
  const openChangelog = () => {
    setIsChangelogOpen(true);
    setHasUnseenChanges(false);
    try { localStorage.setItem('half-dozen-seen-changelog', LATEST_CHANGE); } catch {}
    if (window.location.pathname !== '/changelog') window.history.pushState(null, '', '/changelog');
  };
  useEffect(() => {
    const onPop = () => setIsChangelogOpen(window.location.pathname === '/changelog');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const closeChangelog = () => {
    setIsChangelogOpen(false);
    if (window.location.pathname === '/changelog') window.history.replaceState(null, '', '/');
  };
  // Nuzlocke tracker lives at /nuzlocke (Back returns to the builder)
  // Opens the tracker; with a game key (from a guide's "Start a run"), the New Run window opens set to it
  const [startGame, setStartGame] = useState<string | null>(() => {
    const g = isNuzlockePath() ? new URLSearchParams(window.location.search).get('new') : null;
    if (g) window.history.replaceState(null, '', '/nuzlocke');
    return g;
  });
  const openNuzlocke = (gameKey?: string) => {
    if (typeof gameKey === 'string') setStartGame(gameKey);
    if (!isNuzlockePath()) window.history.pushState(null, '', '/nuzlocke');
    setView('nuzlocke');
    window.scrollTo(0, 0);
  };
  const closeNuzlocke = () => {
    if (window.location.pathname !== '/') window.history.pushState(null, '', '/');
    setView('builder');
    window.scrollTo(0, 0);
  };
  useEffect(() => {
    const onPop = () => setView(viewForPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  
  const [vaultState, setVaultState] = useState<{ open: boolean, tab: 'profile' | 'teams' | 'box' | 'intel' }>({ open: false, tab: 'profile' });
  const [isStatsModalOpen, setIsStatsModalOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthState>({ user: null, loading: true });
  const [showMigrationPrompt, setShowMigrationPrompt] = useState(false);

  // Sharing handling state
  const [pendingShare, setPendingShare] = useState<{ type: 'p' | 't', data: any } | null>(null);
  const [isProcessingShare, setIsProcessingShare] = useState(false);
  const isInitialLoading = useRef(true);

  const [profile, setProfile] = useState<UserProfile>(() => {
    try {
      const stored = localStorage.getItem('half-dozen-profile');
      if (stored) return JSON.parse(stored);
    } catch (e) {}
    return defaultProfile();
  });

  const [box, setBox] = useState<BoxPokemon[]>(() => {
    try {
      const stored = localStorage.getItem('half-dozen-box');
      return stored ? JSON.parse(stored) : [];
    } catch (e) { return []; }
  });

  const [teams, setTeams] = useState<SavedTeam[]>(() => {
    try {
      const stored = localStorage.getItem('half-dozen-teams');
      return stored ? JSON.parse(stored) : [];
    } catch (e) { return []; }
  });

  const [nuzlockes, setNuzlockes] = useState<NuzlockeRun[]>(() => {
    try { return JSON.parse(localStorage.getItem('half-dozen-nuzlockes') || '[]'); } catch { return []; }
  });
  const [view, setView] = useState<View>(viewForPath);
  const navigateTo = (href: string) => { window.history.pushState(null, '', href); setView(viewForPath()); window.scrollTo(0, 0); };
  useEffect(() => {
    if (view === 'builder') document.title = DEFAULT_TITLE;
    else if (view === 'nuzlocke') document.title = 'Free Nuzlocke Tracker | Half Dozen';
  }, [view]);
  const [access, setAccess] = useState<Access | null>(null);

  const [enemyTeams, setEnemyTeams] = useState<SavedEnemyTeam[]>(() => {
    try {
      const stored = localStorage.getItem('half-dozen-enemy-teams');
      return withoutLegacy(stored ? JSON.parse(stored) : []);
    } catch (e) { return withoutLegacy([]); }
  });

  // Cloud copy of the account: version from the server, last JSON we know it holds
  const cloudVersion = useRef(0);
  const lastSyncedJson = useRef<string | null>(null);

  // What gets saved: the active team without the move/stat lists, which are re-fetched on load
  const buildSyncPackage = (): MasterSyncPackage => ({
    profile,
    team: team.map(p => miniaturize(p)),
    box,
    teams,
    enemyTeams,
    nuzlockes,
    version: APP_VERSION,
  });

  const applyCloudData = (decoded: MasterSyncPackage, version: number) => {
    cloudVersion.current = version;
    lastSyncedJson.current = stableStringify({ ...decoded, team: (decoded.team || []).map((p: any) => miniaturize(p)) });
    if (decoded.profile) {
      setProfile(decoded.profile);
      setAuth(prev => ({
        ...prev,
        user: prev.user ? { ...prev.user, name: decoded.profile.name, avatar: decoded.profile.avatar } : null
      }));
    }
    if (decoded.team) setTeam(decoded.team);
    if (decoded.box) setBox(decoded.box);
    if (decoded.teams) setTeams(decoded.teams);
    if (decoded.enemyTeams) setEnemyTeams(withoutLegacy(decoded.enemyTeams));
    setNuzlockes(decoded.nuzlockes || []);
    (decoded.team || []).forEach((p: any, idx: number) => {
      if (p) hydrateSlot(idx, p);
    });
  };

  const fetchLatestCloudData = async () => {
    try {
      localStorage.removeItem('half-dozen-sync-id'); // old system, no longer used
      const res = await fetch('/api/me/data');
      if (!res.ok) return;
      const { data, version } = await res.json();
      if (data) {
        applyCloudData(data, version);
      } else {
        // New account: whatever is on screen becomes the first save
        cloudVersion.current = 0;
        lastSyncedJson.current = null;
      }
    } catch (err) {
      console.error("Failed to fetch cloud data", err);
    } finally {
      isInitialLoading.current = false;
    }
  };

  // Check Auth and Local Data
  useEffect(() => {
    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        setAuth({ user: data.user, loading: false });
        if (data.access) setAccess(data.access);

        if (data.user) {
          await fetchLatestCloudData();
        } else {
          isInitialLoading.current = false;
          const hasData = localStorage.getItem('half-dozen-teams') || 
                          localStorage.getItem('half-dozen-box') || 
                          localStorage.getItem('half-dozen-profile');
          if (hasData) {
            setShowMigrationPrompt(true);
          }
        }
      } catch (err) {
        setAuth({ user: null, loading: false });
        isInitialLoading.current = false;
      }
    };
    checkAuth();
  }, []);

  const handleAuthSuccess = async (user: User) => {
    setAuth({ user, loading: false });
    fetch('/api/me/access').then(r => r.ok ? r.json() : null).then(a => a && setAccess(a)).catch(() => {});
    setShowMigrationPrompt(false);
    
    // Wipe local storage keys to prevent interference with cloud account
    localStorage.removeItem('half-dozen-teams');
    localStorage.removeItem('half-dozen-box');
    localStorage.removeItem('half-dozen-enemy-teams');
    localStorage.removeItem('half-dozen-profile');
    localStorage.removeItem('half-dozen-team');
    localStorage.removeItem('half-dozen-nuzlockes');
    
    isInitialLoading.current = true;
    await fetchLatestCloudData();
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    // Clear the account's data off the screen so it isn't left behind (or saved
    // into this browser) for the next person; local data was cleared at login
    cloudVersion.current = 0;
    lastSyncedJson.current = null;
    setTeam(emptyTeam());
    setBox([]);
    setTeams([]);
    setEnemyTeams(withoutLegacy([]));
    setNuzlockes([]);
    setProfile(defaultProfile());
    setAuth({ user: null, loading: false });
    fetch('/api/auth/me').then(r => r.json()).then(d => d.access && setAccess(d.access)).catch(() => {});
  };

  const triggerCloudSync = async () => {
    const payload = buildSyncPackage();
    const json = stableStringify(payload);
    if (json === lastSyncedJson.current) return; // nothing changed

    try {
      const res = await fetch('/api/me/data', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: payload, version: cloudVersion.current })
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        cloudVersion.current = body.version;
        lastSyncedJson.current = json;
      } else if (res.status === 403 && body.error === 'limit') {
        notify(body.key === 'nuzlockes'
          ? `Free accounts keep up to ${body.limit} Nuzlocke runs, so your newest run wasn't saved to your account. Premium members get unlimited runs.`
          : `Free accounts keep up to ${body.limit} saved teams, so your newest team wasn't saved to your account. Premium members get unlimited teams.`,
          'info', { label: 'Get Premium', onClick: () => window.open(body.supportUrl || SUPPORT_URL, '_blank', 'noopener') });
      } else if (res.status === 409 && body.data) {
        // Another tab or device saved newer data: switch to it
        console.warn("Newer data found in the cloud, loading it");
        applyCloudData(body.data, body.version);
      } else {
        console.error("Cloud sync failed with status:", res.status, body);
      }
    } catch (e) {
      console.error("Cloud sync network error", e);
    }
  };

  // Coming back to the tab after a while: pick up changes made elsewhere.
  // Short tab switches are skipped so they don't wake the database.
  useEffect(() => {
    if (!auth.user) return;
    let hiddenAt = 0;
    const onVisible = async () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
      if (isInitialLoading.current || !hiddenAt || Date.now() - hiddenAt < 10 * 60 * 1000) return;
      hiddenAt = 0;
      try {
        const res = await fetch('/api/me/data');
        if (!res.ok) return;
        const { data, version } = await res.json();
        if (data && version > cloudVersion.current) applyCloudData(data, version);
      } catch (e) { /* offline: try again next time */ }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [auth.user]);

  // Share detection logic
  useEffect(() => {
    const checkHash = async () => {
      if (window.location.pathname.replace(/\/$/, '') === '/terms') {
        setIsTermsOpen(true);
        return;
      }
      if (window.location.pathname.replace(/\/$/, '') === '/privacy') {
        setIsPrivacyOpen(true);
        return;
      }
      if (window.location.pathname.replace(/\/$/, '') === '/changelog') {
        openChangelog();
        return;
      }
      // Password reset link from email: open the new-password form, then tidy the address bar
      if (window.location.pathname.replace(/\/$/, '') === '/reset') {
        const token = new URLSearchParams(window.location.search).get('token');
        window.history.replaceState(null, "", "/");
        if (token) {
          setResetToken(token);
          setIsAuthOpen(true);
        }
        return;
      }
      const shortMatch = window.location.pathname.match(/^\/t\/([A-Za-z0-9]{10})\/?$/);
      if (shortMatch) {
        try {
          const res = await fetch(`/api/share/${shortMatch[1]}`);
          if (!res.ok) throw new Error('not found');
          const { payload } = await res.json();
          if (payload?.v === 2) setPendingShare({ type: payload.t, data: payload.d });
        } catch (e) {
          notify("That share link doesn't exist or was deleted.");
        }
        window.history.replaceState(null, "", "/");
        return;
      }
      const hash = window.location.hash;
      if (hash.startsWith('#share=')) {
        const code = hash.substring(7);
        try {
          const payload = await decompress(code);
          if (payload.v === 2) {
            setPendingShare({ type: payload.t, data: payload.d });
          }
          // Clear hash without reload
          window.history.replaceState(null, "", window.location.pathname);
        } catch (e) {
          console.error("Failed to parse shared item", e);
        }
      }
    };
    checkHash();
  }, []);

  const reconstructFromDNA = async (dna: any) => {
    const base = await fetchPokemon(dna.id, selectedGen);
    const itemDesc = dna.i ? await fetchItemDescription(dna.i) : '';
    const reconstructedMoves = await Promise.all(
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

  const handleAcceptShare = async () => {
    if (!pendingShare) return;
    setIsProcessingShare(true);
    try {
      if (pendingShare.type === 't') {
        const pData = await Promise.all(pendingShare.data.p.map((dna: any) => dna ? reconstructFromDNA(dna) : null));
        const newTeam: SavedTeam = {
          id: Date.now().toString(),
          name: `Shared: ${pendingShare.data.n}`,
          pokemon: pData as PokemonTeam,
          timestamp: Date.now()
        };
        setTeams(prev => [newTeam, ...prev]);
        setVaultState({ open: true, tab: 'teams' });
      } else {
        const pData = await reconstructFromDNA(pendingShare.data);
        const newPkmn: BoxPokemon = { ...pData, instanceId: Date.now().toString() + Math.random().toString(36).substr(2, 5) };
        setBox(prev => [newPkmn, ...prev]);
        setVaultState({ open: true, tab: 'box' });
      }
    } catch (e) {
      notify("Couldn't load the shared item. Please try again.");
    } finally {
      setIsProcessingShare(false);
      setPendingShare(null);
    }
  };

  useEffect(() => {
    const init = async () => {
      const [pList, mList, iList] = await Promise.all([
        fetchAllPokemonNames(selectedGen),
        fetchAllMoves(),
        fetchAllItems()
      ]);
      setPokemonList(pList);
      setAllMovesList(mList);
      setAllItemsList(iList);

      // Re-hydrate team moves when generation changes
      team.forEach((p, idx) => {
        if (p) hydrateSlot(idx, p);
      });

    };
    init();
  }, [selectedGen]);

  const hydrateSlot = async (index: number, partialData: PokemonData) => {
    try {
      const full = await fetchPokemon(partialData.id, selectedGen);
      setTeam(prev => {
        const next = [...prev];
        next[index] = { ...full, ...partialData, stats: full.stats, abilities: full.abilities, availableMoves: full.availableMoves };
        return next;
      });
    } catch (e) { console.error("Hydration Error:", e); }
  };

  // Signed out: keep each list in this browser, rewriting only the one that changed.
  // Signed in, the account in the cloud is the copy (local keys were cleared at login).
  const signedOut = !auth.loading && !auth.user;
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-box', JSON.stringify(box)); }, [box, signedOut]);
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-teams', JSON.stringify(teams)); }, [teams, signedOut]);
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-enemy-teams', JSON.stringify(enemyTeams)); }, [enemyTeams, signedOut]);
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-profile', JSON.stringify(profile)); }, [profile, signedOut]);
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-nuzlockes', JSON.stringify(nuzlockes)); }, [nuzlockes, signedOut]);
  useEffect(() => { if (signedOut) localStorage.setItem('half-dozen-team', JSON.stringify(team.map(p => miniaturize(p)))); }, [team, signedOut]);

  // The first time someone signed out saves something (a team, a Box Pokemon, a rival),
  // tell them once that it lives in this browser only, and offer sign-in
  const savedCount = teams.length + box.length + enemyTeams.length + nuzlockes.length;
  const lastSavedCount = useRef<number | null>(null);
  useEffect(() => {
    if (!signedOut) { lastSavedCount.current = null; return; }
    const before = lastSavedCount.current;
    lastSavedCount.current = savedCount;
    if (before === null || savedCount <= before) return;
    if (localStorage.getItem('half-dozen-signin-nudged')) return;
    localStorage.setItem('half-dozen-signin-nudged', '1');
    notify('Saved on this device. Sign in to keep it on all your devices.', 'info', { label: 'Sign in', onClick: () => setIsAuthOpen(true) });
  }, [savedCount, signedOut]);

  // Signed in: save to the cloud 2s after the last change (skipped while the account is loading)
  useEffect(() => {
    if (auth.user && !isInitialLoading.current) {
      const timer = setTimeout(() => {
        triggerCloudSync();
      }, 2000); // Debounce sync by 2s
      return () => clearTimeout(timer);
    }
  }, [box, teams, enemyTeams, nuzlockes, profile, team, auth.user]);

  // Stable callbacks, so memoized cards and panels only redraw when their own data changes
  const handleSelectPokemon = useCallback((index: number, pokemon: PokemonData | null) => {
    setTeam(prev => { const next = [...prev]; next[index] = pokemon; return next; });
  }, []);

  const handleSelectEnemyPokemon = useCallback((index: number, pokemon: PokemonData | null) => {
    setEnemyTeam(prev => { const next = [...prev]; next[index] = pokemon; return next; });
  }, []);

  const handleSaveToBox = useCallback((pokemon: PokemonData) => {
    const newEntry: BoxPokemon = {
      ...miniaturize(pokemon), 
      instanceId: Date.now().toString() + Math.random().toString(36).substr(2, 9)
    } as BoxPokemon;
    setBox(prev => [newEntry, ...prev]);
  }, []);

  const handleSaveAllToBox = () => {
    const activePokemon = team.filter((p): p is NonNullable<typeof p> => p !== null);
    if (activePokemon.length === 0) return;

    const newEntries: BoxPokemon[] = activePokemon.map(p => ({
      ...miniaturize(p),
      instanceId: Date.now().toString() + Math.random().toString(36).substr(2, 9)
    } as BoxPokemon));

    setBox(prev => [...newEntries, ...prev]);
    setShowBulkStashFeedback(true);
    setTimeout(() => setShowBulkStashFeedback(false), 2000);
  };

  const handleUpdateBoxNickname = (id: string, newNickname: string) => {
    setBox(prev => prev.map(p => p.instanceId === id ? { ...p, nickname: newNickname } : p));
  };

  const handleDeleteFromBox = (id: string) => setBox(prev => prev.filter(p => p.instanceId !== id));
  
  const handleAddToTeamFromBox = (pokemon: BoxPokemon, slotIndex: number) => {
    const newTeam = [...team];
    newTeam[slotIndex] = JSON.parse(JSON.stringify(pokemon));
    setTeam(newTeam);
    hydrateSlot(slotIndex, pokemon);
  };

  const handleLoadTeam = (loadedTeam: PokemonTeam) => {
    const nextTeam = JSON.parse(JSON.stringify(loadedTeam));
    setTeam(nextTeam);
    nextTeam.forEach((p: PokemonData | null, idx: number) => {
      if (p) hydrateSlot(idx, p);
    });
  };

  const handleSendRunParty = (party: PokemonData[], gameKey?: string) => {
    setChartRules(hasHackChart(gameKey) ? gameKey! : null);
    const next: PokemonTeam = Array.from({ length: 6 }, (_, i) => party[i] ? JSON.parse(JSON.stringify(party[i])) : null);
    setTeam(next);
    next.forEach((p, idx) => { if (p) hydrateSlot(idx, p); });
    closeNuzlocke();
    notify('Your Nuzlocke party is loaded as the active team. Changes here don\'t affect the run.', 'info');
  };

  const handleLoadEnemyTeam = (loadedTeam: PokemonTeam, rivalMetadata?: { name: string; avatar: string }) => {
    setEnemyTeam(JSON.parse(JSON.stringify(loadedTeam)));
    if (rivalMetadata) setActiveRival(rivalMetadata);
  };

  const handleClearTeam = () => {
    setTeam([null, null, null, null, null, null]);
  };

  const handleReplacePokemon = useCallback(async (index: number, identifier: string | number) => {
    try {
      const pokemon = await fetchPokemon(identifier, selectedGen);
      setTeam(prev => { const next = [...prev]; next[index] = pokemon; return next; });
    } catch (e) {
      console.error("Replacement Error:", e);
    }
  }, [selectedGen]);

  const handleClearEnemyTeam = useCallback(() => {
    setEnemyTeam([null, null, null, null, null, null]);
    setActiveRival(null);
  }, []);

  const openIntel = useCallback(() => setVaultState({ open: true, tab: 'intel' }), []);

  // Free limits (only once memberships have launched; founders and supporters have none)
  const limitsApply = !!access && !access.full;
  const teamLimitReached = (adding: number) => {
    if (!limitsApply || !access) return false;
    if (teams.length + adding <= access.limits.teams) return false;
    notify(`Free accounts can keep ${access.limits.teams} saved teams. Delete one, or get Premium for unlimited teams.`, 'info',
      { label: 'Get Premium',onClick: () => window.open(access.supportUrl, '_blank', 'noopener') });
    return true;
  };

  const handleStartSaveTeam = () => {
    if (!team.some(p => p !== null)) return;
    if (teamLimitReached(1)) return;
    const now = new Date();
    setTeamNameToSave(`Team ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    setIsNamingTeam(true);
  };

  const handleConfirmSaveTeam = () => {
    try {
      const miniTeam = team.map(p => miniaturize(p));
      const newTeamEntry: SavedTeam = {
        id: Date.now().toString(),
        name: teamNameToSave || "Unnamed Team",
        pokemon: miniTeam,
        timestamp: Date.now()
      };
      setTeams(prev => [newTeamEntry, ...prev]);
      setShowSavedFeedback(true);
      setIsNamingTeam(false);
      setTimeout(() => setShowSavedFeedback(false), 2000);
    } catch (err) { console.error(err); }
  };

  const handleSaveEnemyTeam = useCallback((name: string) => {
    if (!enemyTeam.some(p => p !== null)) return;
    const miniEnemyTeam = enemyTeam.map(p => miniaturize(p as PokemonData));
    const newEntry: SavedEnemyTeam = {
      id: Date.now().toString(),
      name: name || `Rival Team ${new Date().toLocaleDateString()}`,
      pokemon: miniEnemyTeam,
      timestamp: Date.now()
    };
    setEnemyTeams(prev => [newEntry, ...prev]);
  }, [enemyTeam]);

  const handleSaveImportedTeams = (imported: { name: string; pokemon: PokemonData[] }[]) => {
    if (teamLimitReached(imported.length)) return;
    const now = Date.now();
    const entries: SavedTeam[] = imported.map((t, i) => ({
      id: `${now}-${i}`,
      name: t.name,
      pokemon: Array.from({ length: 6 }, (_, j) => miniaturize(t.pokemon[j] || null)),
      timestamp: now,
    }));
    setTeams(prev => [...entries, ...prev]);
  };

  const handleDeleteTeam = (id: string) => setTeams(prev => prev.filter(t => t.id !== id));
  const handleDeleteEnemyTeam = (id: string) => setEnemyTeams(prev => prev.filter(t => t.id !== id));
  const handleRenameTeam = (id: string, newName: string) => {
    setTeams(prev => prev.map(t => t.id === id ? { ...t, name: newName } : t));
  };

  const handleDownloadBackup = () => {
    const pkg: MasterSyncPackage = {
      profile,
      team: team.map(p => miniaturize(p)),
      box: box.map(p => miniaturize(p) as BoxPokemon),
      teams,
      enemyTeams,
      nuzlockes,
      version: APP_VERSION
    };
    const blob = new Blob([JSON.stringify(pkg)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `half-dozen-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportMasterKey = async (key: string) => {
    try {
      let decoded: MasterSyncPackage;
      
      key = key.trim();
      if (key.startsWith("{")) {
        // Backup file
        decoded = JSON.parse(key);
      } else if (key.startsWith("SYNC-")) {
        // Cloud Load
        const response = await fetch(`/api/sync/load/${key}`);
        if (!response.ok) throw new Error("Cloud data not found or expired");
        const result = await response.json();
        decoded = result.data;
      } else {
        // Legacy Local Load
        decoded = await decompress(key);
      }

      if (decoded.profile) setProfile(decoded.profile);
      if (decoded.team) setTeam(decoded.team);
      if (decoded.box) setBox(decoded.box);
      if (decoded.teams) setTeams(decoded.teams);
      if (decoded.enemyTeams) setEnemyTeams(withoutLegacy(decoded.enemyTeams));
      if (decoded.nuzlockes) setNuzlockes(decoded.nuzlockes);
      
      decoded.team.forEach((p, idx) => {
        if (p) hydrateSlot(idx, p);
      });
    } catch (e) { 
      console.error("Master Key Import Error:", e);
      throw new Error("Invalid sync package or format version"); 
    }
  };

  const isTeamEmpty = !team.some(p => p !== null);

  const teamAverages = useMemo(() => {
    const active = team.filter((p): p is NonNullable<typeof p> => p !== null && p.stats && p.stats.length > 0);
    if (active.length === 0) return null;
    const sums: Record<string, number> = { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 };
    active.forEach(p => effectiveStats(p).forEach(s => { if (sums[s.name] !== undefined) sums[s.name] += s.value; }));
    return Object.keys(sums).map(key => ({ name: STAT_ABBREVIATIONS[key] || key, value: Math.round(sums[key] / active.length) }));
  }, [team]);

  const getStatColor = (val: number) => {
    if (val < 70) return 'text-red-400';
    if (val < 95) return 'text-yellow-400';
    if (val < 120) return 'text-emerald-400';
    return 'text-blue-400';
  };

  const currentYear = new Date().getFullYear();

  return (
    <TypeRulesContext.Provider value={chartRules}>
    <div className="min-h-screen pb-4 bg-slate-950 text-slate-100 selection:bg-indigo-500/30">
      <header className="bg-slate-900/80 backdrop-blur-md border-b border-slate-800 px-4 sm:px-8 py-4 sm:py-6 sticky top-0 z-[60]">
        <div className="max-w-[1920px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="hidden xl:grid grid-cols-3 gap-1 p-2 bg-slate-800 rounded-2xl shadow-lg border border-slate-700">
              <PokeballIcon /><PokeballIcon /><PokeballIcon /><PokeballIcon /><PokeballIcon /><PokeballIcon />
            </div>
            <div>
              <h1 className="text-xl sm:text-3xl font-black text-slate-100 tracking-tight leading-none mb-0.5 sm:mb-1 uppercase italic">Half Dozen</h1>
              <p className="text-slate-600 text-[9px] sm:text-[10px] font-black uppercase tracking-[0.3em] leading-none italic hidden sm:block">Pokemon Team Builder</p>
            </div>
          </div>
          
            <div className="flex items-center gap-2 sm:gap-4 h-11 sm:h-14">
              {auth.user ? (
                // Signed in: one button for the account and everything saved in it
                <button
                  className="h-11 w-11 sm:h-14 sm:w-auto flex items-center gap-3 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl sm:rounded-[1.25rem] transition-all group overflow-hidden sm:pl-4 sm:pr-2 shadow-xl"
                  onClick={() => setVaultState({ open: true, tab: 'teams' })}
                  title="Your Vault: saved teams, Box, rivals and profile"
                  aria-label={`Open your Vault (${auth.user.name || profile.name})`}
                >
                  <div className="text-right hidden sm:block">
                    <p className="text-white text-xs font-black uppercase italic leading-none">{auth.user.name || profile.name}</p>
                    <p className="text-emerald-400 text-[9px] font-black uppercase tracking-widest mt-1 flex items-center justify-end gap-1"><Fingerprint className="w-3 h-3" /> The Vault</p>
                  </div>
                  <div className="w-11 h-11 sm:w-10 sm:h-10 shrink-0">
                    <HeaderTrainerSprite name={auth.user.avatar || profile.avatar} />
                  </div>
                </button>
              ) : (
                <button 
                  onClick={() => setIsAuthOpen(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black uppercase italic rounded-xl transition-all shadow-lg shadow-indigo-500/20"
                >
                  <LogIn className="w-4 h-4" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}

            <div className="hidden md:flex items-center gap-2 px-2 py-1 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors">
              <Layers className="w-3 h-3 text-indigo-400" />
              <select 
                value={selectedGen} 
                onChange={(e) => { 
                  setSelectedGen(Number(e.target.value)); setChartRules(null);
                }}
                className="bg-transparent text-[9px] font-black uppercase text-slate-300 outline-none cursor-pointer pr-1"
              >
                {GENERATIONS.map(g => (
                  <option key={g.id} value={g.id} className="bg-slate-900 text-white">{g.name}</option>
                ))}
              </select>
            </div>

            {!auth.user && <button 
              onClick={() => setVaultState({ open: true, tab: 'teams' })}
              className="h-11 w-11 sm:h-14 sm:w-auto flex items-center justify-center gap-3 sm:px-6 bg-slate-800 hover:bg-slate-700 text-white rounded-xl sm:rounded-[1.25rem] border border-slate-700 transition-all group shadow-xl"
              title="Vault & Saved Teams"
            >
              <Fingerprint className="w-5 h-5 sm:w-5 sm:h-5 text-emerald-400 group-hover:scale-110 transition-transform" />
              <span className="text-xs uppercase italic font-black hidden sm:inline">The Vault</span>
            </button>}

            <button
              onClick={view === 'nuzlocke' ? closeNuzlocke : () => openNuzlocke()}
              className={`h-11 w-11 sm:h-14 sm:w-auto flex items-center justify-center gap-2 sm:px-5 rounded-xl sm:rounded-[1.25rem] border transition-all shadow-xl ${view === 'nuzlocke' ? 'bg-red-600/20 border-red-500/40 text-red-300' : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'}`}
              title={view === 'nuzlocke' ? 'Back to the team builder' : 'Nuzlocke tracker'}
              aria-label={view === 'nuzlocke' ? 'Back to the team builder' : 'Nuzlocke tracker'}
            >
              {view === 'nuzlocke' ? <LayoutGrid className="w-5 h-5" /> : <Skull className="w-5 h-5 text-red-400" />}
              <span className="text-xs uppercase italic font-black hidden lg:inline">{view === 'nuzlocke' ? 'Team Builder' : 'Nuzlocke'}</span>
            </button>

            {hasUnseenChanges && (
              <button
                onClick={openChangelog}
                className="hidden sm:flex h-14 items-center gap-2 px-4 bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 rounded-[1.25rem] transition-all text-[10px] font-black uppercase italic tracking-widest"
                title="See what's new"
              >
                <Sparkles className="w-4 h-4" /> New
              </button>
            )}

            <button 
              onClick={() => setIsInfoOpen(true)}
              className="h-11 w-11 sm:h-14 sm:w-14 flex items-center justify-center bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 border border-indigo-500/20 rounded-xl sm:rounded-[1.25rem] transition-all group shadow-lg shadow-indigo-500/5"
              title="Help & App Guide"
            >
              <HelpCircle className="w-5 h-5 sm:w-6 sm:h-6 group-hover:scale-110 transition-transform" />
            </button>
          </div>
        </div>
      </header>

      {view === 'guide' && guideSlug() ? (
        <Suspense fallback={<div className="flex justify-center py-32"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>}>
          <GuideRoute slug={guideSlug()!} onStart={openNuzlocke} onNavigate={navigateTo} />
        </Suspense>
      ) : view === 'run' && sharedRunId() ? (
        <Suspense fallback={<div className="flex justify-center py-32"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>}>
          <RunSharePage id={sharedRunId()!} onStartOwn={openNuzlocke} />
        </Suspense>
      ) : view === 'nuzlocke' ? (
        <Suspense fallback={<div className="flex justify-center py-32"><Loader2 className="w-8 h-8 animate-spin text-indigo-400" /></div>}>
          <NuzlockePage
            runs={nuzlockes}
            setRuns={setNuzlockes}
            mainBox={box}
            pokemonList={pokemonList}
            allMovesList={allMovesList}
            allItemsList={allItemsList}
            onGenerationChange={setSelectedGen}
            onSendToTeam={handleSendRunParty}
            onBack={closeNuzlocke}
            startGame={startGame}
            onStartGameHandled={() => setStartGame(null)}
            onOpenGuide={navigateTo}
            runLimit={limitsApply && access ? access.limits.nuzlockes : null}
            supportUrl={access?.supportUrl || SUPPORT_URL}
            signedIn={!!auth.user}
            canHostSoulLink={!!access?.full}
            onSignIn={() => setIsAuthOpen(true)}
          />
        </Suspense>
      ) : (
      <main className="max-w-[1920px] mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-8 sm:space-y-12">
        <section>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4 sm:mb-6 h-auto sm:h-14">
            <div className="flex items-center gap-2 sm:gap-4 flex-wrap">
              <div className="flex items-center gap-2 mr-2">
                <LayoutGrid className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-400" />
                <h2 className="text-xl sm:text-2xl font-black text-white uppercase italic tracking-tight">Active Team</h2>
              </div>

              <div className="md:hidden flex items-center gap-2 px-3 py-1 bg-slate-900 border border-slate-800 rounded-lg">
                <Layers className="w-3 h-3 text-indigo-400" />
                <select 
                  value={selectedGen} 
                  onChange={(e) => { 
                    setSelectedGen(Number(e.target.value)); setChartRules(null);
                  }}
                  className="bg-transparent text-[10px] font-black uppercase text-slate-300 outline-none"
                >
                  {GENERATIONS.map(g => (
                    <option key={g.id} value={g.id} className="bg-slate-900 text-white">{g.name}</option>
                  ))}
                </select>
              </div>
              
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button 
                  onClick={handleSaveAllToBox}
                  disabled={isTeamEmpty}
                  className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl border transition-all text-[10px] font-black uppercase tracking-widest italic shadow-lg active:scale-95 disabled:opacity-30 ${
                    showBulkStashFeedback 
                      ? 'bg-emerald-600 border-emerald-500 text-white' 
                      : 'bg-slate-900 border-slate-800 text-amber-400 hover:bg-slate-800'
                  }`}
                >
                  {showBulkStashFeedback ? <Check className="w-3.5 h-3.5" /> : <PackagePlus className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{showBulkStashFeedback ? 'Added' : 'Save All to Box'}</span>
                </button>

                <div className="h-6 w-px bg-slate-800 mx-1 hidden sm:block" />

                <button 
                  onClick={handleStartSaveTeam} 
                  disabled={isTeamEmpty} 
                  className={`flex items-center justify-center gap-2 px-4 py-2 rounded-xl font-bold transition-all border shadow-lg ${showSavedFeedback ? 'bg-emerald-600 border-emerald-500 text-white' : 'bg-indigo-600 border-indigo-500 text-white hover:bg-indigo-500'} disabled:opacity-30`}
                >
                  {showSavedFeedback ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span className="text-[10px] uppercase italic font-black">{showSavedFeedback ? 'Saved' : 'Save Full Team'}</span>
                </button>

                <button
                  onClick={() => setIsShowdownOpen(true)}
                  className="flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-xl border transition-all text-[10px] font-black uppercase tracking-widest italic shadow-lg active:scale-95 bg-slate-900 border-red-500/30 text-red-400 hover:bg-red-950/30"
                  title="Import or export Showdown team text"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Showdown</span>
                </button>

                <button 
                  aria-label="Clear active team"
                  onClick={handleClearTeam} 
                  disabled={isTeamEmpty} 
                  className="flex items-center justify-center gap-2 px-3 py-2 bg-slate-800 hover:bg-red-950/40 text-slate-400 hover:text-red-400 rounded-xl font-bold transition-all border border-slate-700 disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="hidden sm:flex items-center justify-end flex-1 h-full">
              {teamAverages && (
                <div 
                  onClick={() => setIsStatsModalOpen(true)}
                  className="flex items-center gap-2 px-5 py-2 bg-slate-900 border border-slate-800 rounded-2xl shadow-inner animate-in fade-in zoom-in duration-500 cursor-pointer hover:bg-slate-800/80 transition-all active:scale-95"
                >
                  <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest mr-3 border-r border-slate-800 pr-3">Avg Stats</span>
                  {teamAverages.map(avg => (
                    <div key={avg.name} className="flex flex-col items-center min-w-[32px]">
                      <span className="text-[9px] font-black text-slate-600 uppercase mb-0.5">{avg.name}</span>
                      <span className={`text-[11px] font-black drop-shadow-sm ${getStatColor(avg.value)}`}>{avg.value}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-4 lg:gap-3 xl:gap-6 items-stretch">
            {team.map((pokemon, idx) => (
              <PokemonCard 
                key={idx} 
                index={idx} 
                pokemon={pokemon} 
                onSelect={handleSelectPokemon} 
                onSaveToBox={handleSaveToBox} 
                pokemonList={pokemonList} 
                allMovesList={allMovesList} 
                allItemsList={allItemsList}
                generation={selectedGen}
              />
            ))}
          </div>
        </section>

        {chartRules && (
          <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
            <p className="text-xs text-amber-100">Using <span className="font-black">{gameByKey(chartRules).name}</span>'s type chart, which changes some matchups from the official games.</p>
            <button onClick={() => setChartRules(null)} className="text-[10px] font-black uppercase tracking-widest text-amber-300 hover:text-white">Use the standard chart</button>
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 sm:gap-8">
          <TypeChart team={team} generation={selectedGen} onReplace={handleReplacePokemon} />
          <OffensiveMatrix team={team} generation={selectedGen} onReplace={handleReplacePokemon} />
        </div>

        <TeamRecommendations team={team} generation={selectedGen} />

        <EnemyTeamSection 
          userTeam={team} 
          enemyTeam={enemyTeam} 
          activeRival={activeRival}
          onSelectEnemy={handleSelectEnemyPokemon} 
          pokemonList={pokemonList}
          onSaveEnemyTeam={handleSaveEnemyTeam}
          onClearEnemyTeam={handleClearEnemyTeam}
          onOpenLoadEnemyTeams={openIntel}
          generation={selectedGen}
        />
      </main>
      )}

      <footer className="max-w-[1920px] mx-auto px-8 py-12 mt-12 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-6 text-slate-400">
        <div className="flex items-center gap-3">
          <img loading="lazy" decoding="async" 
            src="https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/598.png" 
            alt="Ferrothorn" 
            className="w-10 h-10 object-contain hover:grayscale-0 transition-all cursor-help drop-shadow-[0_0_8px_rgba(100,116,139,0.3)]"
            title="Iron Defense"
          />
          <p className="text-[11px] font-black uppercase tracking-[0.2em] italic text-slate-300">
            © {currentYear} Half Dozen <span className="ml-2 opacity-40 font-mono text-[9px] lowercase tracking-normal">v{APP_VERSION}</span>
          </p>
        </div>
        
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          <a
            href="/changelog"
            onClick={(e) => { e.preventDefault(); openChangelog(); }}
            className="hover:text-indigo-400 transition-colors mr-4 inline-flex items-center gap-1.5"
          >
            What's New
            {hasUnseenChanges && <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" aria-label="(new updates)" />}
          </a>
          <a
            href="/nuzlocke"
            onClick={(e) => { e.preventDefault(); openNuzlocke(); }}
            className="hover:text-indigo-400 transition-colors mr-4"
          >
            Nuzlocke
          </a>
          <a
            href={SUPPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-pink-400 transition-colors mr-4"
          >
            Premium
          </a>
          <a
            href="/terms"
            onClick={(e) => { e.preventDefault(); openTerms(); }}
            className="hover:text-indigo-400 transition-colors mr-4"
          >
            Terms
          </a>
          <a
            href="/privacy"
            onClick={(e) => { e.preventDefault(); openPrivacy(); }}
            className="hover:text-indigo-400 transition-colors mr-4"
          >
            Privacy
          </a>
          <button
            onClick={() => setIsContactOpen(true)}
            className="hover:text-indigo-400 transition-colors mr-4"
          >
            Contact
          </button>
          Made with <Heart className="w-3 h-3 text-red-500 fill-red-500 animate-pulse" /> by <span className="text-slate-300 font-black italic">Handyful</span>
        </div>
      </footer>

      <div className="fixed bottom-6 right-6 sm:hidden z-50">
        <button 
          onClick={() => setIsStatsModalOpen(true)}
          className="w-14 h-14 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-2xl shadow-indigo-500/40 border-2 border-indigo-400 active:scale-95 transition-transform"
        >
          <BarChart3 className="w-6 h-6" />
        </button>
      </div>

      {pendingShare && (
        <Modal label="Shared item" onClose={() => { if (!isProcessingShare) setPendingShare(null); }} className="fixed inset-0 z-[1000] flex items-center justify-center p-6 bg-slate-950/95 backdrop-blur-2xl animate-in fade-in duration-300">
          <div className="bg-slate-900 border border-slate-700 rounded-[2.5rem] p-8 sm:p-12 w-full max-w-xl shadow-2xl text-center animate-in zoom-in-95 duration-500">
            <div className="w-20 h-20 bg-indigo-600 rounded-3xl flex items-center justify-center text-white mx-auto mb-8 shadow-2xl">
              <Download className={`w-10 h-10 ${isProcessingShare ? 'animate-bounce' : ''}`} />
            </div>
            <h2 className="text-3xl font-black text-white uppercase italic tracking-tight mb-4 leading-none">Shared Item Detected</h2>
            <p className="text-slate-500 text-sm font-bold uppercase tracking-widest mb-10 leading-relaxed italic">
              Someone shared {pendingShare.type === 't' ? 'a full team' : 'a unique Pokémon build'} with you. Would you like to load it into your Vault?
            </p>
            <div className="flex flex-col sm:flex-row gap-4">
              <button 
                onClick={handleAcceptShare}
                disabled={isProcessingShare}
                className="flex-1 py-5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-black uppercase text-sm shadow-xl active:scale-95 transition-all flex items-center justify-center gap-3"
              >
                {isProcessingShare ? <Loader2 className="w-5 h-5 animate-spin" /> : <Check className="w-5 h-5" />}
                Load to Vault
              </button>
              <button 
                onClick={() => setPendingShare(null)}
                disabled={isProcessingShare}
                className="flex-1 py-5 bg-slate-800 hover:bg-slate-700 text-slate-400 rounded-2xl font-black uppercase text-sm active:scale-95 transition-all"
              >
                Dismiss
              </button>
            </div>
          </div>
        </Modal>
      )}

      {isNamingTeam && (
        <Modal label="Name your team" onClose={() => setIsNamingTeam(false)} className="fixed inset-0 z-[400] flex items-center justify-center p-6 bg-slate-950/90 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-8 w-full max-w-md shadow-2xl animate-in zoom-in-95">
             <div className="flex justify-between items-center mb-6">
                <h3 className="text-xl font-black text-white uppercase italic tracking-tight">Name Your Team</h3>
                <button aria-label="Close" onClick={() => setIsNamingTeam(false)} className="p-2 text-slate-500"><X className="w-5 h-5" /></button>
             </div>
             <input 
              autoFocus
              className="w-full bg-slate-950 border border-slate-800 rounded-2xl p-4 text-white text-lg font-black uppercase italic outline-none focus:ring-2 focus:ring-indigo-500 mb-6"
              value={teamNameToSave}
              onChange={e => setTeamNameToSave(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleConfirmSaveTeam()}
             />
             <div className="flex gap-3">
               <button onClick={handleConfirmSaveTeam} className="flex-1 bg-indigo-600 text-white py-4 rounded-2xl font-black uppercase text-sm shadow-xl hover:bg-indigo-500 transition-all">Save Team</button>
             </div>
          </div>
        </Modal>
      )}

      <Suspense fallback={null}>
      {isAuthOpen && <AuthModal 
        isOpen={isAuthOpen}
        onClose={() => { setIsAuthOpen(false); setResetToken(null); }}
        onSuccess={handleAuthSuccess}
        migrationData={showMigrationPrompt}
        initialMode={resetToken ? 'reset' : 'login'}
        resetToken={resetToken}
      />}

      {vaultState.open && (
        <VaultModal 
          activeTab={vaultState.tab}
          profile={profile}
          teams={teams}
          box={box}
          enemyTeams={enemyTeams}
          auth={auth}
          onClose={() => setVaultState({...vaultState, open: false})}
          onUpdateProfile={(newProfile) => {
            setProfile(newProfile);
            if (auth.user) {
              setAuth(prev => ({
                ...prev,
                user: prev.user ? { ...prev.user, name: newProfile.name, avatar: newProfile.avatar } : null
              }));
            }
          }}
          onDeleteTeam={handleDeleteTeam}
          onRenameTeam={handleRenameTeam}
          onLoadTeam={handleLoadTeam}
          onAddTeam={(t) => setTeams(prev => [t, ...prev])}
          onSaveImportedTeams={handleSaveImportedTeams}
          onClearAllTeams={() => setTeams([])}
          onDeleteBoxPkmn={handleDeleteFromBox}
          onUpdateBoxNickname={handleUpdateBoxNickname}
          onAddToTeamFromBox={handleAddToTeamFromBox}
          onAddBoxPkmn={(p) => setBox(prev => [p, ...prev])}
          onClearAllBox={() => setBox([])}
          onDeleteEnemyTeam={handleDeleteEnemyTeam}
          onLoadEnemyTeam={handleLoadEnemyTeam}
          onClearAllEnemyTeams={() => setEnemyTeams([])}
          onDownloadBackup={handleDownloadBackup}
          onImportMasterKey={handleImportMasterKey}
          onLogout={handleLogout}
          access={access}
          onAccessChange={setAccess}
        />
      )}

      {isInfoOpen && (
        <InfoModal onClose={() => setIsInfoOpen(false)} />
      )}

      {isContactOpen && <ContactModal 
        isOpen={isContactOpen} 
        onClose={() => setIsContactOpen(false)} 
      />}
      
      {isStatsModalOpen && <TeamStats team={team} onClose={() => setIsStatsModalOpen(false)} />}

      {isChangelogOpen && <ChangelogModal onClose={closeChangelog} />}

      {isTermsOpen && <TermsModal onClose={closeTerms} />}
      {isPrivacyOpen && <PrivacyModal onClose={closePrivacy} />}

      {isShowdownOpen && (
        <ShowdownModal
          team={team}
          generation={selectedGen}
          onClose={() => setIsShowdownOpen(false)}
          onLoadTeam={(t) => setTeam(t)}
          onSaveTeams={handleSaveImportedTeams}
        />
      )}
      </Suspense>

      <NoticeHost />
    </div>
    </TypeRulesContext.Provider>
  );
};

export default App;
