import React from 'react';
import { Modal } from './Modal';
import { CHANGELOG } from '../changelog';
import { X, Sparkles } from 'lucide-react';

const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export const ChangelogModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal label="What's new in Half Dozen" onClose={onClose} className="fixed inset-0 z-[500] flex items-center justify-center p-4 sm:p-6 bg-slate-950/95 backdrop-blur-xl animate-in fade-in duration-200">
    <div className="bg-slate-900 border border-slate-700 rounded-[2rem] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
      <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-600/10 border border-indigo-500/20 rounded-xl"><Sparkles className="w-5 h-5 text-indigo-400" /></div>
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white uppercase italic tracking-tight leading-none">What's New</h2>
            <p className="text-[9px] sm:text-[10px] text-slate-500 font-bold uppercase tracking-widest mt-1">Everything we've been working on</p>
          </div>
        </div>
        <button aria-label="Close" onClick={onClose} className="p-2 text-slate-500 hover:text-white transition-colors"><X className="w-6 h-6" /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 sm:p-8 scrollbar-thin">
        <ol className="relative border-l border-slate-800 ml-2 space-y-10">
          {CHANGELOG.map((entry, i) => (
            <li key={`${entry.date}-${entry.title}`} className="pl-6 relative">
              <span className={`absolute -left-[7px] top-1 w-3 h-3 rounded-full border-2 border-slate-900 ${i === 0 ? 'bg-indigo-500' : 'bg-slate-600'}`} />
              <time dateTime={entry.date} className="text-[10px] font-black uppercase tracking-widest text-slate-500">{formatDate(entry.date)}</time>
              <h3 className="text-base sm:text-lg font-black text-white italic tracking-tight mt-1 mb-3">{entry.title}</h3>
              <ul className="space-y-2">
                {entry.items.map(item => (
                  <li key={item} className="text-sm text-slate-300 leading-relaxed flex gap-2">
                    <span className="text-indigo-400 shrink-0">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <p className="mt-10 text-center text-xs text-slate-500">
          Half Dozen is free and has no ads. Enjoying it?{' '}
          <a href="https://ko-fi.com/halfdozen" target="_blank" rel="noopener noreferrer" className="text-pink-400 hover:text-pink-300 font-bold">Support it on Ko-fi</a>, or get Premium for unlimited teams and runs.
        </p>
      </div>
    </div>
  </Modal>
);
