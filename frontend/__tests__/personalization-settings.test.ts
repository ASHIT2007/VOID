// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultPersonalization } from '@void/shared/personalization.mjs';
import PersonalizationSettings from '@/components/PersonalizationSettings';

vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }));
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); vi.stubGlobal('React', React);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(element => element.textContent === label)!;
const click = async (element: HTMLElement) => act(async () => { element.click(); });

it('keeps persona edits after a failed save and applies the same draft on retry', async () => {
  let stored = defaultPersonalization(), fail = true;
  const saved = vi.fn(), dirty = vi.fn();
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      if (fail) return Response.json({ error: 'Could not save. Your changes are kept; try again.' }, { status: 503 });
      stored = JSON.parse(String(init.body)).config;
    }
    return Response.json({ config: stored });
  });
  vi.stubGlobal('fetch', fetch);
  await act(async () => root.render(h(PersonalizationSettings, { preview: true, onSaved: saved, onDirty: dirty })));
  await click(button('Persona')); await click(button('Patient tutor')); await click(button('Save'));
  expect(host.querySelector('[role=alert]')?.textContent).toContain('Your changes are kept');
  expect(host.querySelector('input')?.value).toBe('Tutor'); expect(dirty).toHaveBeenLastCalledWith(true);
  expect(saved).toHaveBeenLastCalledWith(defaultPersonalization());
  fail = false; await click(button('Save'));
  expect(host.querySelector('[role=alert]')).toBeNull(); expect(host.querySelector('[role=status]')?.textContent).toBe('Saved');
  expect(stored.persona.name).toBe('Tutor'); expect(saved).toHaveBeenLastCalledWith(stored); expect(dirty).toHaveBeenLastCalledWith(false);
  expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(2);
});

it('discards a persona draft and restores the last saved values', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ config: defaultPersonalization() })));
  await act(async () => root.render(h(PersonalizationSettings, { preview: true })));
  await click(button('Persona')); await click(button('Code partner'));
  expect(host.querySelector('input')?.value).toBe('Code partner'); await click(button('Discard'));
  expect(host.querySelector('input')?.value).toBe(''); expect(host.querySelector('[role=status]')?.textContent).toBe('Saved');
  expect(button('Save')).toBeUndefined();
});
