// @vitest-environment jsdom
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ChatHistoryOverlay, { DELETE_ALL_HOLD_MS, type HistoryConversation } from '@/components/ChatHistoryOverlay';

let host: HTMLDivElement;
let root: Root;

const sampleChats: HistoryConversation[] = [
  { id: 'c1', title: 'First chat', created_at: '2026-12-17T10:00:00Z', folder_id: null },
  { id: 'c2', title: 'Second chat', created_at: '2026-12-17T11:00:00Z', folder_id: null },
];

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  // Polyfill dialog showModal/close for jsdom
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ChatHistoryOverlay hold-to-delete-all', () => {
  it('hides hold-to-delete-all when there are no conversations', async () => {
    await act(async () => {
      root.render(
        h(ChatHistoryOverlay, {
          open: true,
          onClose: vi.fn(),
          conversations: [],
          folders: [],
          pinnedIds: [],
          loading: false,
          activeId: null,
          onSelect: vi.fn(),
          onPin: vi.fn(),
          onMove: vi.fn(),
          onDelete: vi.fn(),
          onDeleteAll: vi.fn(),
        }),
      );
    });

    const btn = document.body.querySelector('button[aria-label*="delete all" i]');
    expect(btn).toBeNull();
  });

  it('does not delete when clicked briefly or released before the hold duration', async () => {
    vi.useFakeTimers();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      window.setTimeout(() => {
        now += 200;
        cb(now);
      }, 200),
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));

    const onDeleteAll = vi.fn();
    await act(async () => {
      root.render(
        h(ChatHistoryOverlay, {
          open: true,
          onClose: vi.fn(),
          conversations: sampleChats,
          folders: [],
          pinnedIds: [],
          loading: false,
          activeId: null,
          onSelect: vi.fn(),
          onPin: vi.fn(),
          onMove: vi.fn(),
          onDelete: vi.fn(),
          onDeleteAll,
        }),
      );
    });

    const btn = document.body.querySelector<HTMLButtonElement>('button[aria-label="Hold to delete all chats"]')!;
    expect(btn).toBeTruthy();

    await act(async () => {
      btn.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    expect(btn.textContent).toContain('Keep holding');
    expect(onDeleteAll).not.toHaveBeenCalled();

    await act(async () => {
      btn.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
    });
    expect(onDeleteAll).not.toHaveBeenCalled();
    expect(btn.textContent).toContain('Hold to delete all');
  });

  it('triggers onDeleteAll only after holding continuously for the full confirmation duration', async () => {
    vi.useFakeTimers();
    let now = 5000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      window.setTimeout(() => {
        now += 200;
        cb(now);
      }, 200),
    );
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));

    const onDeleteAll = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      root.render(
        h(ChatHistoryOverlay, {
          open: true,
          onClose: vi.fn(),
          conversations: sampleChats,
          folders: [],
          pinnedIds: [],
          loading: false,
          activeId: null,
          onSelect: vi.fn(),
          onPin: vi.fn(),
          onMove: vi.fn(),
          onDelete: vi.fn(),
          onDeleteAll,
        }),
      );
    });

    const btn = document.body.querySelector<HTMLButtonElement>('button[aria-label="Hold to delete all chats"]')!;
    await act(async () => {
      btn.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
    });
    await act(async () => {
      vi.advanceTimersByTime(DELETE_ALL_HOLD_MS + 200);
    });

    expect(onDeleteAll).toHaveBeenCalledTimes(1);
  });
});
