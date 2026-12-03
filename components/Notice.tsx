import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { Modal } from './Modal';

// In-app replacements for the browser's alert() and confirm() pop-ups.
// Call notify()/confirmAction() from anywhere; <NoticeHost /> in App shows them.

type Toast = { id: number; message: string; tone: 'error' | 'success' | 'info'; action?: { label: string; onClick: () => void } };
type Ask = { message: string; confirmLabel: string; danger: boolean; resolve: (ok: boolean) => void };

let showToast: ((t: Toast) => void) | null = null;
let showAsk: ((a: Ask) => void) | null = null;
let nextId = 1;

export const notify = (message: string, tone: Toast['tone'] = 'error', action?: Toast['action']) => {
  if (showToast) showToast({ id: nextId++, message, tone, action });
  else console.warn(message);
};

export const confirmAction = (message: string, opts: { confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> =>
  new Promise(resolve => {
    if (!showAsk) return resolve(window.confirm(message));
    showAsk({ message, confirmLabel: opts.confirmLabel || 'Confirm', danger: opts.danger ?? true, resolve });
  });

export const NoticeHost: React.FC = () => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [ask, setAsk] = useState<Ask | null>(null);

  useEffect(() => {
    showToast = (t) => {
      setToasts(prev => prev.some(x => x.message === t.message) ? prev : [...prev, t]);
      setTimeout(() => setToasts(prev => prev.filter(x => x.id !== t.id)), t.action ? 9000 : 5000);
    };
    showAsk = (a) => setAsk(prev => { prev?.resolve(false); return a; });
    return () => { showToast = null; showAsk = null; };
  }, []);

  const answer = (ok: boolean) => {
    ask?.resolve(ok);
    setAsk(null);
  };

  return (
    <>
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[2000] flex flex-col gap-2 w-[90%] max-w-md pointer-events-none" aria-live="polite">
        {toasts.map(t => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-200 flex items-start gap-3 p-4 rounded-2xl border shadow-2xl text-sm font-bold ${
              t.tone === 'error' ? 'bg-red-950/95 border-red-500/30 text-red-200'
                : t.tone === 'info' ? 'bg-indigo-950/95 border-indigo-500/30 text-indigo-100'
                : 'bg-emerald-950/95 border-emerald-500/30 text-emerald-200'
            }`}
          >
            {t.tone === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : t.tone === 'info' ? <Info className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0" />}
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                onClick={() => { t.action!.onClick(); setToasts(prev => prev.filter(x => x.id !== t.id)); }}
                className="shrink-0 px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-black uppercase"
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Dismiss" onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))} className="opacity-60 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {ask && (
        <Modal label="Please confirm" onClose={() => answer(false)} className="fixed inset-0 z-[1500] flex items-center justify-center p-6 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl p-6 sm:p-8 w-full max-w-sm shadow-2xl animate-in zoom-in-95 duration-150">
            <p className="text-white font-bold leading-relaxed mb-6">{ask.message}</p>
            <div className="flex gap-3">
              <button autoFocus onClick={() => answer(false)} className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-black uppercase text-xs transition-all">
                Cancel
              </button>
              <button
                onClick={() => answer(true)}
                className={`flex-1 py-3 text-white rounded-xl font-black uppercase text-xs transition-all ${ask.danger ? 'bg-red-600 hover:bg-red-500' : 'bg-indigo-600 hover:bg-indigo-500'}`}
              >
                {ask.confirmLabel}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
};
