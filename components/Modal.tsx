import React, { useEffect, useRef } from 'react';

// Open dialogs, newest last: Escape and Tab only act on the top one
const openStack: HTMLElement[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
  onClose: () => void;
  label: string;
  className: string; // the full-screen backdrop's classes
  children: React.ReactNode;
}

// Shared shell for pop-up windows: marks it as a dialog for screen readers,
// closes on Escape, keeps Tab inside it, stops the page behind from scrolling,
// and puts focus back where it was when it closes.
export const Modal: React.FC<ModalProps> = ({ onClose, label, className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const el = ref.current!;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    openStack.push(el);
    document.body.style.overflow = 'hidden';

    // Move focus into the window (an autoFocus field inside has already taken it);
    // focusing the window itself avoids popping up the keyboard on phones
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (openStack[openStack.length - 1] !== el) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(n => n.offsetParent !== null);
        if (items.length === 0) { e.preventDefault(); return; }
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      const i = openStack.lastIndexOf(el);
      if (i >= 0) openStack.splice(i, 1);
      if (openStack.length === 0) document.body.style.overflow = '';
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className={`${className} outline-none`}>
      {children}
    </div>
  );
};
