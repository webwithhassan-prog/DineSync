import { X } from 'lucide-react';
import React, { useEffect, useRef } from 'react';
export default function Dialog({ title, onClose, children, wide = false, closeLabel = "Close dialog" }) {
  const panel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // preventScroll: moving focus must never jump the page (guests would lose their place in the menu).
    panel.current?.focus({ preventScroll: true });
    const handle = e => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const elements = [...panel.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')];
      const first = elements[0], last = elements.at(-1);
      if (!first) { e.preventDefault(); return; }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handle);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', handle); previous?.focus?.({ preventScroll: true }); };
  }, [onClose]);
  return <div className="ds-dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}><section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`ds-dialog ${wide ? 'ds-dialog-wide' : ''}`}><header className="ds-dialog-header"><h2>{title}</h2><button className="ds-icon-button" aria-label={closeLabel} onClick={onClose}><X size={20}/></button></header><div className="ds-dialog-body">{children}</div></section></div>;
}
