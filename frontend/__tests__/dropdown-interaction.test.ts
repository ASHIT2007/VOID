// @vitest-environment jsdom
import React, { act, createElement as h, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VoidSelect from '@/components/ui/VoidSelect';
import VoidMenu from '@/components/ui/VoidMenu';

vi.mock('framer-motion', async () => {
  const React = await import('react');
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => true,
    motion: { div: React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function MotionDiv(props, ref) {
      const clean = Object.fromEntries(Object.entries(props).filter(([key]) => !['initial', 'animate', 'exit', 'transition'].includes(key)));
      return React.createElement('div', { ...clean, ref });
    }) },
  };
});
let host: HTMLDivElement, root: Root;
const options = [{ value: 'auto', label: 'Adaptive' }, { value: 'off', label: 'Unavailable', disabled: true }, { value: 'warm', label: 'Warm' }, { value: 'direct', label: 'Direct' }];
const trigger = () => host.querySelector<HTMLButtonElement>('[role=combobox]')!;
const key = async (value: string, target: Element = trigger()) => {
  const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true });
  await act(() => { target.dispatchEvent(event); }); return event;
};
const click = async (target: Element) => act(() => { target.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('React', React);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('shared dropdown interactions', () => {
  it('sends real change events to controlled state and native form data', async () => {
    const changes = vi.fn();
    function Controlled() {
      const [value, setValue] = useState('auto');
      return h('form', null, h(VoidSelect, { name: 'tone', value, options, onChange: event => { changes(event.target.value); setValue(event.target.value); } }));
    }
    await act(() => root.render(h(Controlled)));
    await click(trigger()); await click(document.querySelector('[role=option][id$="-2"]')!);
    expect(trigger().textContent).toBe('Warm'); expect(changes).toHaveBeenCalledExactlyOnceWith('warm');
    expect(new FormData(host.querySelector('form')!).get('tone')).toBe('warm');
    expect(document.activeElement).toBe(trigger());
  });
  it('infers option values from text and supports uncontrolled reset', async () => {
    await act(() => root.render(h('form', null, h(VoidSelect, { name: 'filter', defaultValue: 'All' }, h('option', null, 'All'), h('option', null, 'Documents')))));
    await click(trigger()); await key('End'); await key('Enter');
    expect(trigger().textContent).toBe('Documents');
    expect(new FormData(host.querySelector('form')!).get('filter')).toBe('Documents');
    await act(async () => { host.querySelector('form')!.reset(); await Promise.resolve(); });
    expect(trigger().textContent).toBe('All'); expect(host.querySelector('select')!.value).toBe('All');
  });
  it('skips disabled options, supports typeahead and Escape without committing', async () => {
    const changed = vi.fn();
    await act(() => root.render(h(VoidSelect, { options, value: 'auto', onChange: changed })));
    await key('ArrowDown'); await key('ArrowDown');
    expect(document.getElementById(trigger().getAttribute('aria-activedescendant')!)?.textContent).toBe('Warm');
    await key('d'); await key('i');
    expect(document.getElementById(trigger().getAttribute('aria-activedescendant')!)?.textContent).toBe('Direct');
    await key('Escape'); expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(changed).not.toHaveBeenCalled();
  });
  it('keeps the visible control associated with its label and preserves Tab navigation', async () => {
    await act(() => root.render(h('label', { htmlFor: 'tone' }, 'Tone', h(VoidSelect, { id: 'tone', options }))));
    expect(host.querySelector('label')!.control).toBe(trigger());
    await click(trigger()); const tab = await key('Tab');
    expect(tab.defaultPrevented).toBe(false); expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });
  it('closes while disabled and stays closed when enabled again', async () => {
    await act(() => root.render(h(VoidSelect, { options })));
    await click(trigger());
    await act(async () => { root.render(h(VoidSelect, { options, disabled: true })); await Promise.resolve(); });
    await act(() => root.render(h(VoidSelect, { options })));
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });
  it('portals action menus out of clipped containers and restores keyboard focus', async () => {
    const action = vi.fn();
    function Actions() {
      const anchorRef = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
      return h('div', { style: { overflow: 'hidden' } },
        h('button', { ref: anchorRef, onClick: () => setOpen(true) }, 'Actions'),
        h(VoidMenu, { open, anchorRef, label: 'Actions', onClose: () => setOpen(false), children: [
          h('button', { key: 'a', role: 'menuitem', tabIndex: -1, onClick: action }, 'Copy'),
          h('button', { key: 'b', role: 'menuitem', tabIndex: -1, disabled: true }, 'Unavailable'),
          h('button', { key: 'c', role: 'menuitem', tabIndex: -1 }, 'Download'),
        ] }));
    }
    await act(() => root.render(h(Actions))); await click(host.querySelector('button')!);
    expect(document.querySelector('[role=menu]')!.parentElement).toBe(document.body);
    expect(document.activeElement?.textContent).toBe('Copy'); await key('ArrowDown', document.activeElement!);
    expect(document.activeElement?.textContent).toBe('Download'); await key('Escape', document.activeElement!);
    expect(document.querySelector('[role=menu]')).toBeNull(); expect(document.activeElement).toBe(host.querySelector('button'));
  });
  it('keeps menus inside native dialogs and dismisses them when the dialog closes', async () => {
    function DialogActions() {
      const anchorRef = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
      return h('dialog', { open: true }, h('div', { style: { overflow: 'hidden' } },
        h('button', { ref: anchorRef, onClick: () => setOpen(true) }, 'Actions'),
        h(VoidMenu, { open, anchorRef, label: 'Dialog actions', onClose: () => setOpen(false), children: h('button', { role: 'menuitem', tabIndex: -1 }, 'Copy') })));
    }
    await act(() => root.render(h(DialogActions))); await click(host.querySelector('button')!);
    expect(document.querySelector('[role=menu]')!.parentElement).toBe(host.querySelector('dialog'));
    expect(document.activeElement?.textContent).toBe('Copy');
    await act(() => { host.querySelector('dialog')!.dispatchEvent(new Event('close')); });
    expect(document.querySelector('[role=menu]')).toBeNull();
  });
  it('keeps select options inside their native dialog', async () => {
    await act(() => root.render(h('dialog', { open: true }, h(VoidSelect, { options }))));
    await click(trigger()); expect(document.querySelector('[role=listbox]')!.parentElement).toBe(host.querySelector('dialog'));
    await act(() => { host.querySelector('dialog')!.dispatchEvent(new Event('close')); });
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });
});
