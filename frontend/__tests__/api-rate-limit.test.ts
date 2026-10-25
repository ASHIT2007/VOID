import { describe, expect, it, vi } from 'vitest';
import { apiRateLimit } from '../lib/api-rate-limit';
describe('per-account API limits', () => {
  it('bounds a costly bucket, keeps accounts and categories independent, and resets after a minute', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-23T00:00:00Z'));
    try {
      for (let i = 0; i < 12; i++) expect(apiRateLimit('rate-alice', 'image')).toBeNull();
      const limited = apiRateLimit('rate-alice', 'image')!; expect(limited.status).toBe(429); expect(limited.headers.get('Retry-After')).toBe('60');
      expect(apiRateLimit('rate-bob', 'image')).toBeNull(); expect(apiRateLimit('rate-alice', 'chat')).toBeNull();
      vi.advanceTimersByTime(60001); expect(apiRateLimit('rate-alice', 'image')).toBeNull();
    } finally { vi.useRealTimers(); }
  });
});
