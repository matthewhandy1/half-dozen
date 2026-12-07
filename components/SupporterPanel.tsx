import React, { useState } from 'react';
import { Access } from '../types';
import { notify } from './Notice';
import { Heart, Crown, Loader2, Link2 } from 'lucide-react';

// Vault > Profile: supporter status, Ko-fi link, and linking a different Ko-fi email.
export const SupporterPanel: React.FC<{ access: Access; accountEmail: string; onAccessChange: (a: Access) => void }> = ({ access, accountEmail, onAccessChange }) => {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'idle' | 'code'>('idle');
  const [busy, setBusy] = useState(false);

  const post = async (url: string, body?: object) => {
    setBusy(true);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { notify(json.error || 'Something went wrong, please try again.'); return null; }
      return json;
    } finally { setBusy(false); }
  };

  const sendCode = async () => {
    if (await post('/api/me/kofi-link', { email })) { setStep('code'); notify(`We sent a code to ${email}.`, 'success'); }
  };
  const confirm = async () => {
    const next = await post('/api/me/kofi-link/confirm', { code });
    if (next) {
      onAccessChange(next); setStep('idle'); setEmail(''); setCode('');
      notify(next.supporter ? 'Ko-fi linked. Thanks for going Premium!': 'Ko-fi email linked. Your membership shows here once Ko-fi tells us about a payment.', 'success');
    }
  };
  const unlink = async () => { const next = await post('/api/me/kofi-unlink'); if (next) onAccessChange(next); };

  const status = access.founder
    ? { icon: Crown, title: 'Founding Trainer', text: 'You were here early, so every Premium feature is yours for life. Thank you!', color: 'text-amber-300' }
    : access.supporter
      ? { icon: Heart, title: 'Premium', text: `Thanks for supporting Half Dozen! Premium runs until at least ${new Date(access.supporterUntil!).toLocaleDateString()} and renews with each Ko-fi payment.`, color: 'text-pink-400' }
      : access.limitsLive
        ? { icon: Heart, title: 'Free account', text: `Free accounts keep up to ${access.limits.teams} saved teams and ${access.limits.nuzlockes} Nuzlocke runs. Premium ($3 CAD a month on Ko-fi) removes the limits, lets you start Soul Links, picks the best catches for your Nuzlocke party and keeps the app running.`, color: 'text-slate-300' }
        : { icon: Heart, title: 'Support Half Dozen', text: 'Half Dozen is free and has no ads. Tips on Ko-fi help pay for hosting and new features.', color: 'text-pink-400' };

  return (
    <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-4 shadow-xl md:col-span-2">
      <div className="flex items-start gap-3">
        <status.icon className={`w-6 h-6 shrink-0 ${status.color}`} />
        <div>
          <h4 className={`text-sm font-black uppercase italic ${status.color}`}>{status.title}</h4>
          <p className="text-xs text-slate-400 leading-relaxed mt-1">{status.text}</p>
        </div>
      </div>

      <a href={access.supportUrl} target="_blank" rel="noopener noreferrer" className="w-full py-3.5 bg-pink-600/15 hover:bg-pink-600/25 text-pink-300 border border-pink-500/30 rounded-2xl font-black uppercase text-[10px] sm:text-xs flex items-center justify-center gap-2 transition-all">
        <Heart className="w-4 h-4" /> {access.founder|| access.supporter ? 'Leave a tip on Ko-fi' : access.limitsLive ? 'Get Premium on Ko-fi' : 'Support on Ko-fi'}
      </a>
      <p className="text-[10px] text-slate-500 text-center -mt-1"><a href="/terms" target="_blank" rel="noopener" className="underline hover:text-slate-300">Premium terms</a> · cancel any time on Ko-fi</p>

      {!access.founder && (
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5"><Link2 className="w-3 h-3" /> Ko-fi email</p>
          {access.kofiEmail ? (
            <div className="flex items-center gap-3">
              <span className="flex-1 text-xs text-slate-300 truncate">{access.kofiEmail}</span>
              <button onClick={unlink} disabled={busy} className="text-[10px] font-black uppercase text-slate-500 hover:text-red-400">Unlink</button>
            </div>
          ) : step === 'idle' ? (
            <>
              <p className="text-[11px] text-slate-500">Memberships paid with <span className="text-slate-300">{accountEmail}</span> are matched automatically. Paid with a different email? Link it here.</p>
              <div className="flex gap-2">
                <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Email you use on Ko-fi" className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 outline-none focus:border-indigo-500/50" />
                <button onClick={sendCode} disabled={busy || !email.includes('@')} className="px-4 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-xl font-black uppercase text-[10px]">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Send code'}</button>
              </div>
            </>
          ) : (
            <div className="flex gap-2">
              <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} placeholder="6-digit code" className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 outline-none focus:border-indigo-500/50 tracking-widest" />
              <button onClick={confirm} disabled={busy || code.replace(/\D/g, '').length !== 6} className="px-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white rounded-xl font-black uppercase text-[10px]">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Link'}</button>
              <button onClick={() => setStep('idle')} className="px-3 text-slate-500 hover:text-white text-[10px] font-black uppercase">Cancel</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
