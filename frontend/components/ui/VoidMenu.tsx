'use client';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { popupPosition, popupViewport } from '@/lib/ui/popup';

/** Shared action menu: portal placement, natural dismissal and keyboard access. */
export default function VoidMenu({ open, anchorRef, onClose, children, label, id, theme = 'auto', width = 208, focusKey }: {
  open: boolean; anchorRef: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode;
  label: string; id?: string; theme?: 'auto' | 'dark' | 'light'; width?: number; focusKey?: string | boolean;
}) {
  const generatedId = useId(), menu = useRef<HTMLDivElement>(null), reduced = useReducedMotion();
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<CSSProperties>({ visibility: 'hidden' });
  const typed = useRef({ text: '', time: 0 });
  const buttons = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') || []);
  const reposition = useCallback(() => {
    if (!anchorRef.current) return;
    // A body portal is inert behind a native modal dialog, regardless of z-index.
    setPortalHost(anchorRef.current.closest('dialog') ?? document.body);
    const colors = theme === 'auto' ? Object.fromEntries(['bg', 'border', 'text', 'hover'].map(name => [`--void-menu-${name}`, getComputedStyle(anchorRef.current!).getPropertyValue(`--void-menu-${name}`).trim()])) : {};
    setPosition({ ...colors, ...popupPosition(anchorRef.current.getBoundingClientRect(), popupViewport(), Math.min(320, (menu.current?.scrollHeight || 278) + 2), width, 'end'), visibility: 'visible' });
  }, [anchorRef, theme, width]);
  useLayoutEffect(() => {
    if (!open) return;
    typed.current = { text: '', time: 0 };
    reposition();
  }, [open, focusKey, anchorRef, reposition]);
  useLayoutEffect(() => {
    // The initial portal is hidden until its coordinates are committed.
    if (!open || position.visibility !== 'visible') return;
    const panel = menu.current, anchor = anchorRef.current;
    panel?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
    return () => { if (panel?.contains(document.activeElement)) anchor?.focus({ preventScroll: true }); };
  }, [open, focusKey, position.visibility, portalHost, anchorRef]);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => { if (!menu.current?.contains(event.target as Node) && !anchorRef.current?.contains(event.target as Node)) onClose(); };
    const observer = new ResizeObserver(reposition); if (anchorRef.current) observer.observe(anchorRef.current); if (menu.current) observer.observe(menu.current);
    document.addEventListener('pointerdown', dismiss); document.addEventListener('focusin', dismiss);
    const dialog = anchorRef.current?.closest('dialog'); dialog?.addEventListener('close', onClose);
    window.addEventListener('scroll', reposition, true); window.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('resize', reposition); window.visualViewport?.addEventListener('scroll', reposition);
    return () => {
      observer.disconnect(); document.removeEventListener('pointerdown', dismiss); document.removeEventListener('focusin', dismiss);
      dialog?.removeEventListener('close', onClose);
      window.removeEventListener('scroll', reposition, true); window.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('resize', reposition); window.visualViewport?.removeEventListener('scroll', reposition);
    };
  }, [open, anchorRef, onClose, reposition, portalHost]);
  if (!portalHost) return null;
  return createPortal(<AnimatePresence>{open && <motion.div ref={menu} id={id || generatedId} role="menu" aria-label={label}
    initial={reduced ? false : { opacity: 0, scale: .985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} transition={{ duration: reduced ? 0 : .12 }}
    style={position} className={`void-menu void-select-menu fixed z-[10000] overflow-y-auto p-1.5 ${theme === 'dark' ? 'void-menu-dark' : theme === 'light' ? 'void-select-light' : ''}`}
    onKeyDown={event => {
      if (event.key === 'Tab') { anchorRef.current?.focus({ preventScroll: true }); onClose(); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); anchorRef.current?.focus({ preventScroll: true }); return; }
      const items = buttons(), current = items.indexOf(document.activeElement as HTMLButtonElement);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus(); return;
      }
      if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); event.stopPropagation(); const now = Date.now(), text = (now - typed.current.time < 650 ? typed.current.text : '') + event.key.toLocaleLowerCase(); typed.current = { text, time: now };
        const query = [...text].every(letter => letter === text[0]) ? text[0] : text;
        [...items.slice(current + 1), ...items.slice(0, current + 1)].find(item => item.textContent?.trim().toLocaleLowerCase().startsWith(query))?.focus();
      }
    }}>{children}</motion.div>}</AnimatePresence>, portalHost);
}
