import React from 'react';
import { Modal } from './Modal';
import { X, ShieldCheck } from 'lucide-react';

// Half Dozen privacy policy, shown at /privacy. Keep it true to what the app does:
// update it whenever we start storing something new or add an outside service.
const UPDATED = 'December 5, 2026';

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'The short version',
    body: [
      "Half Dozen is a free, fan-made Pokémon team builder run by one person in Canada. We keep only what the app needs to work, we don't sell your data, and there are no ads.",
      'You can use Half Dozen without an account. Then everything stays in your browser on your own device.',
    ],
  },
  {
    title: 'If you make an account',
    body: [
      'We keep your email address, your password (stored only as a secure hash we cannot read), your trainer name and avatar, and when the account was made.',
      'We keep what you save so it is on all your devices: teams, your Box, rival teams, Nuzlocke runs and your profile.',
      'Signing in sets a cookie that keeps you signed in for up to 60 days. Password reset links are stored only as a hash and stop working after an hour.',
    ],
  },
  {
    title: 'Half Dozen Wrapped',
    body: [
      'For signed-in accounts we keep yearly counts of what you do in the app, such as teams saved, the Pokémon and types you use most, Nuzlocke runs, badges and what took your Pokémon out, plus which days you used the app. They are used only to show you your own year in review.',
      'It is on by default. You can turn it off in the Vault under Profile, and that deletes the counts kept so far.',
    ],
  },
  {
    title: 'Things you choose to share',
    body: [
      'Share links (teams, Pokémon and Nuzlocke runs) can be opened by anyone who has the link. A shared run shows its party, Box and graveyard, and it is hidden from search engines. You can stop sharing a run at any time.',
      'In a Soul Link, your partner sees your trainer name and your run (Pokémon, encounters and deaths). Ending the link removes the shared copy.',
    ],
  },
  {
    title: 'Premium and Ko-fi',
    body: [
      'Payments are handled by Ko-fi and their payment providers. We never see your card or bank details.',
      'Ko-fi tells us the email you paid with, the amount, the membership tier and a payment ID, so we can turn Premium on. If you link a different Ko-fi email in the Vault, we keep that email too.',
      'We keep records of payments for our own bookkeeping, as the law requires, even if you delete your account.',
    ],
  },
  {
    title: 'Contact form',
    body: ['Messages from the contact form arrive as email in our inbox, with the name and email address you give, so we can reply.'],
  },
  {
    title: 'Outside services we use',
    body: [
      'Vercel hosts the app, and Neon stores our database. Our host keeps basic request logs, such as IP addresses, for a short time for security and fixing problems.',
      'Resend sends our emails (password resets, Ko-fi email codes and contact form messages).',
      'Google Analytics counts visits and which pages are used, with cookies, so we can see what to improve. You can block it with an ad or tracker blocker, or with Google\'s opt-out add-on.',
      'Pokémon data and pictures load from PokéAPI, GitHub and Pokémon Showdown, so those sites see a request from your browser like any other website would.',
    ],
  },
  {
    title: 'Your choices',
    body: [
      'You can download a backup of everything you have saved from the Vault at any time.',
      'You can delete your account yourself in the Vault under Profile. That deletes your account, everything you saved, your share links, your Soul Links and your Wrapped counts.',
      'To ask what we hold about you, or anything else about your data, email info@halfdozen.ca.',
    ],
  },
  {
    title: 'Kids',
    body: ["Half Dozen is for Pokémon fans of all ages, but you don't need an account to use it. If you are under 13, please ask a parent or guardian before making one."],
  },
  {
    title: 'Changes',
    body: ['If we change what we keep or how we use it, we will update this page and the date at the top, and mention it in What\'s New.'],
  },
];

export const PrivacyModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal label="Half Dozen privacy policy" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 sm:p-6 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
    <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
      <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600/10 border border-emerald-500/20 rounded-xl"><ShieldCheck className="w-5 h-5 text-emerald-400" /></div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-none">Privacy</h2>
            <p className="text-[9px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Last updated {UPDATED}</p>
          </div>
        </div>
        <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white transition-colors"><X className="w-6 h-6" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6 scrollbar-thin">
        {SECTIONS.map(s => (
          <section key={s.title}>
            <h3 className="text-sm font-black text-white uppercase italic tracking-tight mb-1.5">{s.title}</h3>
            <div className="space-y-2">
              {s.body.map((p, i) => <p key={i} className="text-sm text-slate-300 leading-relaxed">{p}</p>)}
            </div>
          </section>
        ))}
        <p className="text-sm text-slate-400">Questions? <a href="mailto:info@halfdozen.ca" className="text-indigo-400 hover:text-indigo-300">info@halfdozen.ca</a></p>
      </div>
    </div>
  </Modal>
);
