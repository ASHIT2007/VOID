'use client';

import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { popupPosition, popupViewport } from '@/lib/ui/popup';

export type VoidSelectOption = { value: string; label: ReactNode; description?: string; icon?: ReactNode; disabled?: boolean; group?: string };
type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'multiple' | 'size' | 'value' | 'defaultValue'> & {
  value?: string | number; defaultValue?: string | number; options?: VoidSelectOption[]; leading?: ReactNode;
  placeholder?: string; containerClassName?: string; theme?: 'auto' | 'light' | 'dark';
};
const textOf = (node: ReactNode): string => Children.toArray(node).map(child => typeof child === 'string' || typeof child === 'number' ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : '').join('');
function readOptions(children: ReactNode, group?: string, disabled = false): VoidSelectOption[] {
  return Children.toArray(children).flatMap(child => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; label?: string }>(child)) return [];
    if (child.type === Fragment) return readOptions(child.props.children, group, disabled);
    if (child.type === 'optgroup') return readOptions(child.props.children, child.props.label, disabled || !!child.props.disabled);
    if (child.type === 'option') return [{ value: String(child.props.value ?? textOf(child.props.children)), label: child.props.label ?? child.props.children, disabled: disabled || child.props.disabled, group }];
    return [];
  });
}

/** Select-only combobox. A native select preserves form values and React change handlers. */
export default function VoidSelect({ options, leading, placeholder = 'Choose an option', children, className = '', containerClassName = '', theme = 'auto', style, value, defaultValue, ...props }: Props) {
  const items = options ?? readOptions(children);
  const [localValue, setLocalValue] = useState(() => String(defaultValue ?? items[0]?.value ?? ''));
  const selectedValue = String(value ?? localValue), selected = items.find(item => item.value === selectedValue);
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1);
  const [position, setPosition] = useState<CSSProperties>({ visibility: 'hidden' });
  const trigger = useRef<HTMLButtonElement>(null), native = useRef<HTMLSelectElement>(null), menu = useRef<HTMLDivElement>(null);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const typeahead = useRef({ text: '', time: 0 });
  const initialValue = useRef(localValue);
  const id = useId(), controlId = props.id || `${id}-control`, menuId = `${id}-options`;
  const reduced = useReducedMotion(), expanded = open && !props.disabled;
  const effectiveTheme = theme === 'auto' && /(?:^|\s)text-white(?:\s|$)/.test(className) ? 'dark' : theme;
  const enabled = items.map((item, index) => item.disabled ? -1 : index).filter(index => index >= 0);
  const activeIndex = enabled.includes(active) ? active : enabled.find(index => items[index].value === selectedValue) ?? enabled[0] ?? -1;

  const updatePosition = useCallback(() => {
    if (!trigger.current) return;
    setPortalHost(trigger.current.closest('dialog') ?? document.body);
    const rect = trigger.current.getBoundingClientRect(), viewport = popupViewport();
    const computed = getComputedStyle(trigger.current);
    const colors = Object.fromEntries(['bg', 'border', 'text', 'hover'].map(name => [`--void-menu-${name}`, computed.getPropertyValue(`--void-menu-${name}`).trim()]));
    const naturalHeight = Math.min(320, (menu.current?.scrollHeight || 278) + 2);
    setPosition({ ...colors, ...popupPosition(rect, viewport, naturalHeight), visibility: 'visible' });
  }, []);
  const close = (restoreFocus = false) => { setOpen(false); typeahead.current = { text: '', time: 0 }; if (restoreFocus) trigger.current?.focus({ preventScroll: true }); };
  const show = (edge?: 'first' | 'last') => {
    if (props.disabled || trigger.current?.matches(':disabled')) return;
    setActive(edge === 'last' ? enabled.at(-1) ?? -1 : edge === 'first' ? enabled[0] ?? -1 : enabled.find(index => items[index].value === selectedValue) ?? enabled[0] ?? -1);
    setOpen(true);
  };
  const choose = (next: string) => {
    if (!native.current || props.disabled || trigger.current?.matches(':disabled') || !items.some(item => item.value === next && !item.disabled)) return;
    if (native.current.value !== next) {
      if (value === undefined) setLocalValue(next);
      native.current.value = next;
      native.current.dispatchEvent(new Event('change', { bubbles: true }));
    }
    close(true);
  };
  useLayoutEffect(() => { if (expanded) updatePosition(); }, [expanded, items.length, updatePosition]);
  useEffect(() => {
    if (!props.disabled) return;
    queueMicrotask(() => { setOpen(false); typeahead.current = { text: '', time: 0 }; });
  }, [props.disabled]);
  useEffect(() => {
    const control = native.current, form = control?.form;
    if (!control || !form) return;
    const reset = (event: Event) => queueMicrotask(() => {
      if (event.defaultPrevented) return;
      if (value === undefined) { control.value = initialValue.current; setLocalValue(initialValue.current); }
      else control.value = String(value);
      setOpen(false); typeahead.current = { text: '', time: 0 };
    });
    form.addEventListener('reset', reset);
    return () => form.removeEventListener('reset', reset);
  }, [value, props.form]);
  useEffect(() => {
    if (!expanded) return;
    const option = document.getElementById(`${menuId}-${activeIndex}`), panel = menu.current;
    if (option && panel) {
      const top = option.offsetTop, bottom = top + option.offsetHeight;
      if (top < panel.scrollTop) panel.scrollTop = top;
      else if (bottom > panel.scrollTop + panel.clientHeight) panel.scrollTop = bottom - panel.clientHeight;
    }
  }, [activeIndex, expanded, menuId, portalHost]);
  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: Event) => {
      if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) { setOpen(false); typeahead.current = { text: '', time: 0 }; }
    };
    const reposition = () => updatePosition();
    const observer = new ResizeObserver(reposition); if (trigger.current) observer.observe(trigger.current); if (menu.current) observer.observe(menu.current);
    document.addEventListener('pointerdown', dismiss); document.addEventListener('focusin', dismiss);
    const dialog = trigger.current?.closest('dialog'), dialogClosed = () => setOpen(false); dialog?.addEventListener('close', dialogClosed);
    window.addEventListener('resize', reposition); window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition); window.visualViewport?.addEventListener('scroll', reposition);
    return () => {
      observer.disconnect(); document.removeEventListener('pointerdown', dismiss); document.removeEventListener('focusin', dismiss);
      dialog?.removeEventListener('close', dialogClosed);
      window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition); window.visualViewport?.removeEventListener('scroll', reposition);
    };
  }, [expanded, updatePosition, portalHost]);
  const keyboard = (event: KeyboardEvent<HTMLElement>) => {
    if (props.disabled) return;
    if (event.key === 'Tab') { close(); return; } // Preserve normal tab order; never trap focus in a portal.
    if (event.key === 'Escape' && expanded) { event.preventDefault(); event.stopPropagation(); close(true); return; }
    if (event.key === 'Enter' || (event.key === ' ' && (!typeahead.current.text || Date.now() - typeahead.current.time >= 650))) {
      event.preventDefault(); event.stopPropagation();
      if (expanded && activeIndex >= 0) choose(items[activeIndex].value); else show(); return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); typeahead.current = { text: '', time: 0 };
      if (!expanded) { show(event.key === 'End' ? 'last' : event.key === 'Home' ? 'first' : undefined); return; }
      const current = enabled.indexOf(activeIndex);
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : Math.max(0, Math.min(enabled.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)));
      setActive(enabled[index] ?? -1); return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault(); event.stopPropagation();
      const now = Date.now(), previous = now - typeahead.current.time < 650 ? typeahead.current.text : '';
      const typed = previous + event.key.toLocaleLowerCase(); typeahead.current = { text: typed, time: now };
      const query = [...typed].every(letter => letter === typed[0]) ? typed[0] : typed;
      const start = enabled.indexOf(activeIndex), cycle = query.length === 1;
      const ordered = [...enabled.slice(start + (cycle ? 1 : 0)), ...enabled.slice(0, start + (cycle ? 1 : 0))];
      const match = ordered.find(index => textOf(items[index].label).trim().toLocaleLowerCase().startsWith(query));
      if (!expanded) show(); if (match !== undefined) setActive(match);
    }
  };
  return <div className={`relative min-w-0 ${effectiveTheme === 'auto' ? '' : `void-select-${effectiveTheme}`} ${containerClassName}`}>
    <button ref={trigger} type="button" role="combobox" id={controlId} disabled={props.disabled} tabIndex={props.tabIndex}
      aria-label={props['aria-label']} aria-labelledby={props['aria-labelledby']} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']}
      aria-required={props.required || undefined} aria-haspopup="listbox" aria-expanded={!!expanded} aria-controls={expanded ? menuId : undefined}
      aria-activedescendant={expanded && activeIndex >= 0 ? `${menuId}-${activeIndex}` : undefined}
      title={props.title ?? (selected ? textOf(selected.label) : undefined)} autoFocus={props.autoFocus} style={style}
      onClick={() => expanded ? close() : show()} onKeyDown={keyboard}
      className={`void-select-trigger flex w-full min-w-0 items-center justify-between gap-3 px-3 py-2.5 text-left text-sm ${className}`}>
      <span className="flex min-w-0 items-center gap-2.5">{leading ?? selected?.icon}<span className="truncate">{selected?.label ?? placeholder}</span></span>
      <ChevronDown size={15} aria-hidden="true" className={`shrink-0 opacity-55 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`} />
    </button>
    <select {...props} id={`${controlId}-native`} ref={native} value={selectedValue} hidden tabIndex={-1} aria-hidden="true"
      onChange={event => { if (value === undefined) setLocalValue(event.target.value); props.onChange?.(event); }}
      onInvalid={event => { event.preventDefault(); props.onInvalid?.(event); show(); trigger.current?.focus(); }}>
      {!items.some(item => item.value === selectedValue) && <option value={selectedValue} disabled>{placeholder}</option>}
      {items.map(item => <option key={item.value} value={item.value} disabled={item.disabled}>{textOf(item.label)}</option>)}
    </select>
    {portalHost && createPortal(<AnimatePresence>{expanded && <motion.div ref={menu} id={menuId} role="listbox" aria-label={props['aria-label'] || 'Options'} aria-labelledby={props['aria-labelledby']}
      initial={reduced ? false : { opacity: 0, scale: .985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, pointerEvents: 'none' }} transition={{ duration: reduced ? 0 : .12 }}
      style={position} className="void-menu void-select-menu fixed z-[10000] overflow-y-auto p-1.5" onKeyDown={keyboard}>
      {items.map((item, index) => <Fragment key={item.value}>
        {item.group && item.group !== items[index - 1]?.group && <div role="presentation" className="px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider opacity-55">{item.group}</div>}
        <button type="button" id={`${menuId}-${index}`} role="option" tabIndex={-1} aria-selected={item.value === selectedValue} aria-disabled={item.disabled || undefined} disabled={item.disabled}
          onPointerDown={event => event.preventDefault()} onPointerMove={() => { if (!item.disabled) setActive(index); }} onClick={() => choose(item.value)} data-active={index === activeIndex || undefined}
          className="void-menu-option flex min-h-10 w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] leading-[18px] disabled:cursor-not-allowed disabled:opacity-40">
          {item.icon}<span className="min-w-0 flex-1"><span className="block break-words">{item.label}</span>{item.description && <span className="mt-1 block text-[11px] leading-4 opacity-65">{item.description}</span>}</span>
          {item.value === selectedValue ? <Check size={15} aria-hidden="true" className="shrink-0 opacity-75" /> : <span aria-hidden="true" className="w-[15px] shrink-0" />}
        </button>
      </Fragment>)}
      {!items.length && <p className="px-3 py-2.5 text-xs opacity-60">No options available</p>}
    </motion.div>}</AnimatePresence>, portalHost)}
  </div>;
}
