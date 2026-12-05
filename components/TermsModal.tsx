import React from 'react';
import { Modal } from './Modal';
import { X, FileText } from 'lucide-react';

// Half Dozen Premium terms. Shown at /terms. Keep in step with the terms on the Ko-fi page.
export const PREMIUM_PRICE = '$3 CAD a month';
export const PREMIUM_LAUNCH = 'December 4, 2026';
const TERMS_UPDATED = 'December 5, 2026';

const SECTIONS: { title: string; body: string }[] = [
  { title: 'What you get', body: `Premium unlocks the extras on your Half Dozen account: unlimited saved teams, unlimited Nuzlocke runs and starting Soul Links (your partner joins for free), plus any Premium features added later. Free accounts keep 10 saved teams and 3 Nuzlocke runs. Everything else in Half Dozen stays free.` },
  { title: 'Price', body: `Premium is ${PREMIUM_PRICE}, paid through Ko-fi (ko-fi.com/halfdozen).` },
  { title: 'Getting access', body: 'Access turns on automatically once Ko-fi confirms your payment, usually within a few minutes. Pay with the same email you use on Half Dozen, or link your Ko-fi email in the Vault under Profile. Nothing is shipped.' },
  { title: 'Billing and cancelling', body: 'Premium renews every month through Ko-fi until you cancel. You can cancel any time from your Ko-fi account, and Premium stays active until the end of the month you have paid for.' },
  { title: 'Refunds', body: "Payments aren't refunded for a month that has already started. If you were charged by mistake or twice, email us within 14 days and we'll refund it." },
  { title: 'When Premium ends', body: "Your data is never deleted. Teams and runs over the free limits stay in your account, and you can still open, edit and delete them. You just can't add new ones past the limits until you renew." },
  { title: 'Founding Trainers', body: `Accounts created before Premium launched on ${PREMIUM_LAUNCH} have every Premium feature free for life and never need to subscribe. A payment from a Founding Trainer is a tip and isn't refundable.` },
  { title: 'Changes', body: "Features may change as Half Dozen grows. If the price goes up, members get at least 30 days' notice by email first. If Half Dozen ever shuts down, we'll stop charging and refund any month paid for but not usable." },
  { title: 'Not affiliated', body: 'Half Dozen is an unofficial, fan-made tool. It is not affiliated with, endorsed by or sponsored by Nintendo, Game Freak, Creatures Inc. or The Pokémon Company. Pokémon names and images belong to their owners. Your payment supports the app’s hosting and development, not any Pokémon content.' },
  { title: 'Your data', body: 'How we handle your data is explained in our privacy policy at halfdozen.ca/privacy.' },
  { title: 'Contact', body: 'info@halfdozen.ca' },
];

export const TermsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal label="Half Dozen Premium terms" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 sm:p-6 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
    <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
      <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-pink-600/10 border border-pink-500/20 rounded-xl"><FileText className="w-5 h-5 text-pink-400" /></div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-none">Premium Terms</h2>
            <p className="text-[9px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Last updated {TERMS_UPDATED}</p>
          </div>
        </div>
        <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white transition-colors"><X className="w-6 h-6" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 scrollbar-thin">
        {SECTIONS.map(s => (
          <section key={s.title}>
            <h3 className="text-sm font-black text-white uppercase italic tracking-tight mb-1.5">{s.title}</h3>
            <p className="text-sm text-slate-300 leading-relaxed">
              {s.title === 'Contact' ? <a href="mailto:info@halfdozen.ca" className="text-indigo-400 hover:text-indigo-300">info@halfdozen.ca</a> : s.body}
            </p>
          </section>
        ))}
      </div>
    </div>
  </Modal>
);
