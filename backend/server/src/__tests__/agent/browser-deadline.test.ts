import { describe, expect, it, vi } from 'vitest';
import { extendDeadline, withDeadline } from '../../agent/deadline.js';
describe('browser operation deadlines', () => {
  it('allows a pending browser operation to outlive the model budget and preserves its result', async () => {
    vi.useFakeTimers();
    try {
      const response = withDeadline(async signal => {
        extendDeadline(signal, 120_000);
        await new Promise(resolve => setTimeout(resolve, 40_000)); return 'actual browser result';
      }, 18_000);
      const assertion = expect(response).resolves.toBe('actual browser result');
      await vi.advanceTimersByTimeAsync(40_001); await assertion;
    } finally { vi.useRealTimers(); }
  });
  it('keeps user cancellation authoritative even after extending for browser approval', async () => {
    const parent = new AbortController();
    const response = withDeadline(async signal => { extendDeadline(signal, 120_000); parent.abort(new Error('User cancelled')); return new Promise(() => {}); }, 18_000, parent.signal);
    await expect(response).rejects.toThrow('User cancelled');
  });
});
