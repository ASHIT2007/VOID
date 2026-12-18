// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motionState = vi.hoisted(() => ({ reduced: false }));

vi.mock('framer-motion', async () => {
  const React = await import('react');
  const stripMotionProps = (props: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(props).filter(
        ([key]) =>
          !['initial', 'animate', 'exit', 'transition', 'variants', 'whileHover', 'whileTap'].includes(key),
      ),
    );
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => motionState.reduced,
    motion: new Proxy(
      {},
      {
        get(_target, tag: string) {
          return React.forwardRef(function MotionEl(
            props: Record<string, unknown>,
            ref: React.Ref<Element>,
          ) {
            return React.createElement(tag, { ...stripMotionProps(props), ref });
          });
        },
      },
    ),
  };
});

import IncognitoIcon from '@/components/IncognitoIcon';

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  motionState.reduced = false;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
});

describe('IncognitoIcon and stealth frame', () => {
  it('renders outline resting state without halo when idle', async () => {
    await act(async () => {
      root.render(h(IncognitoIcon, { active: false, transition: 'idle', pulseKey: 0, size: 16 }));
    });

    const wrapper = host.querySelector('[data-incognito-active]') as HTMLElement | null;
    expect(wrapper?.getAttribute('data-incognito-active')).toBe('false');
    expect(wrapper?.getAttribute('data-incognito-transition')).toBe('idle');
    expect(host.querySelector('span.rounded-full.border')).toBeNull();
    expect(host.querySelector('svg')).not.toBeNull();
    expect(host.querySelector('mask')?.getAttribute('id')).toMatch(/^incognito-eyes-/);
  });

  it('renders directional entering and exiting states with finite perimeter halo', async () => {
    await act(async () => {
      root.render(h(IncognitoIcon, { active: true, transition: 'entering', pulseKey: 1, size: 18 }));
    });

    const entering = host.querySelector('[data-incognito-active]') as HTMLElement | null;
    expect(entering?.getAttribute('data-incognito-active')).toBe('true');
    expect(entering?.getAttribute('data-incognito-transition')).toBe('entering');
    expect(host.querySelector('span.rounded-full.border')).not.toBeNull();

    await act(async () => {
      root.render(h(IncognitoIcon, { active: false, transition: 'exiting', pulseKey: 2, size: 18 }));
    });

    const exiting = host.querySelector('[data-incognito-active]') as HTMLElement | null;
    expect(exiting?.getAttribute('data-incognito-active')).toBe('false');
    expect(exiting?.getAttribute('data-incognito-transition')).toBe('exiting');
    expect(host.querySelector('span.rounded-full.border')).not.toBeNull();
  });

  it('suppresses transition halo when reduced motion is enabled', async () => {
    motionState.reduced = true;
    await act(async () => {
      root.render(h(IncognitoIcon, { active: true, transition: 'entering', pulseKey: 3, size: 16 }));
    });

    expect(host.querySelector('[data-incognito-active]')?.getAttribute('data-incognito-active')).toBe('true');
    expect(host.querySelector('span.rounded-full.border')).toBeNull();
  });

  it('replaces purple vignette aura and ghost-eyes css with complementary monochrome inset frame', () => {
    const chatSource = readFileSync(resolve(process.cwd(), 'frontend/components/ChatInterface.tsx'), 'utf8');
    const cssSource = readFileSync(resolve(process.cwd(), 'frontend/app/globals.css'), 'utf8');

    expect(chatSource).toContain('<IncognitoIcon');
    expect(chatSource).toContain('data-incognito-frame=');
    expect(chatSource).toContain("You're incognito");
    expect(chatSource).not.toContain('rgba(107,33,168');
    expect(chatSource).not.toContain('rgba(147,51,234');
    expect(chatSource).not.toContain('bg-purple-100');
    expect(chatSource).not.toContain('animate-ghost-eyes');
    expect(cssSource).not.toContain('animate-ghost-eyes');
  });
});
