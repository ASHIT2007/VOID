import { beforeAll, describe, expect, it } from 'vitest';
import { encrypt } from '../../lib/crypto.js';
import { extractRateLimitFeedback, parseDurationHeader } from '../../lib/rate-limit-headers.js';
import {
  getCooldownDurationForLimit,
  getObservedQuota,
  isKeyOnCooldown,
  recordObservedQuota,
  setKeyCooldown,
} from '../../services/ratelimit.js';
import { routeByokRequest, type ByokContext } from '../../ai/byok-context.js';
import { assessQuotaPressure, compactSystemContextForQuota } from '../../agent/quota-pressure.js';
import { modelQualityTier } from '@void/shared/model-tiers.mjs';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('Rate-limit header parsing & scope cooldowns', () => {
  it('parses Retry-After seconds and compound unit durations', () => {
    expect(parseDurationHeader('4')).toBe(4000);
    expect(parseDurationHeader('1m2.5s')).toBe(62500);
    expect(parseDurationHeader('350ms')).toBe(350);
  });

  it('classifies daily exhaustion separately from short transient bursts', () => {
    const transient = extractRateLimitFeedback(
      { headers: new Headers({ 'retry-after': '3', 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '3s' }) },
      'Rate limit reached for tokens per minute',
      'groq',
    );
    expect(transient.limitScope).toBe('tpm');
    expect(transient.retryAfterMs).toBe(3000);

    const daily = extractRateLimitFeedback(
      { headers: new Headers({ 'retry-after': '3600' }) },
      'Rate limit exceeded: free-models-per-day',
      'openrouter',
    );
    expect(daily.limitScope).toBe('key_daily');

    expect(getCooldownDurationForLimit('groq', 'm1', -100, { rpd: null, tpd: null }, transient)).toBe(3350);
    expect(getCooldownDurationForLimit('openrouter', 'm2', -101, { rpd: null, tpd: null }, daily)).toBe(3_600_000);
  });

  it('tracks live observed quota and enforces key-level cooldowns', () => {
    recordObservedQuota('groq', 'llama-3.3-70b-versatile', -555, { remainingTokens: 4200, limitTokens: 8000, resetTokensMs: 20_000 });
    expect(getObservedQuota('groq', 'llama-3.3-70b-versatile', -555)?.remainingTokens).toBe(4200);

    expect(isKeyOnCooldown('mistral', -777)).toBe(false);
    setKeyCooldown('mistral', -777, 10_000);
    expect(isKeyOnCooldown('mistral', -777)).toBe(true);
  });
});

describe('Quality-preserving routing, headroom pooling & Free-Tier Shield', () => {
  it('prefers tier-3 frontier models over tier-1 compact models and avoids throttled keys', () => {
    const sealed1 = encrypt('sk-free-key-1');
    const sealed2 = encrypt('sk-free-key-2');
    const ctx: ByokContext = {
      userId: '11111111-1111-4111-8111-111111111111',
      mode: 'AUTO',
      models: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          connectionId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
          providerId: 'groq',
          modelId: 'llama-3.1-8b-instant',
          displayName: 'Llama 3.1 8B',
          encryptedKey: sealed1.encrypted,
          iv: sealed1.iv,
          authTag: sealed1.authTag,
          capabilities: { text: true, vision: false, toolCalling: true, streaming: true },
          enabled: true,
        },
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
          connectionId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2',
          providerId: 'groq',
          modelId: 'llama-3.3-70b-versatile',
          displayName: 'Llama 3.3 70B',
          encryptedKey: sealed2.encrypted,
          iv: sealed2.iv,
          authTag: sealed2.authTag,
          capabilities: { text: true, vision: false, toolCalling: true, streaming: true },
          enabled: true,
        },
      ],
    };

    expect(modelQualityTier('llama-3.1-8b-instant')).toBe(1);
    expect(modelQualityTier('llama-3.3-70b-versatile')).toBe(3);

    const picked = routeByokRequest(ctx, 1000);
    expect(picked.modelId).toBe('llama-3.3-70b-versatile');

    // If connection 2 hits a key-level cooldown, router switches cleanly back to connection 1
    setKeyCooldown('groq', picked.keyId, 15_000);
    const fallback = routeByokRequest(ctx, 1000);
    expect(fallback.modelId).toBe('llama-3.1-8b-instant');
  });

  it('activates Smart Save shedding on single low-quota keys and honors full_team override', () => {
    const sealed = encrypt('sk-single-free');
    const singleFreeCtx: ByokContext = {
      userId: '22222222-2222-4222-8222-222222222222',
      mode: 'AUTO',
      models: [{
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        connectionId: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
        providerId: 'groq',
        modelId: 'llama-3.3-70b-versatile',
        displayName: 'Llama 3.3 70B',
        encryptedKey: sealed.encrypted,
        iv: sealed.iv,
        authTag: sealed.authTag,
        capabilities: { text: true, vision: false, toolCalling: true, streaming: true },
        enabled: true,
      }],
    };

    const tight = assessQuotaPressure(singleFreeCtx);
    expect(tight.level).toBe('tight');
    expect(tight.allowAdaptiveFanout).toBe(false);
    expect(tight.allowMediaWorker).toBe(false);
    expect(tight.maxTools).toBeLessThanOrEqual(6);

    const overridden = assessQuotaPressure({
      ...singleFreeCtx,
      execution: {
        version: 1,
        primaryModelId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        roles: [],
        fallbackModelIds: [],
        quotaMode: 'full_team',
      },
    });
    expect(overridden.level).toBe('normal');
    expect(overridden.allowAdaptiveFanout).toBe(true);

    const withManagedAlsoPresent = assessQuotaPressure({
      ...singleFreeCtx,
      models: [
        ...singleFreeCtx.models,
        {
          id: '00000000-0000-4000-8000-000000000001',
          connectionId: '00000000-0000-4000-8000-000000000001',
          providerId: 'groq',
          modelId: 'openai/gpt-oss-120b',
          displayName: 'VOID managed',
          encryptedKey: sealed.encrypted,
          iv: sealed.iv,
          authTag: sealed.authTag,
          capabilities: { text: true, vision: false, toolCalling: true, streaming: true },
          enabled: true,
        },
      ],
    });
    expect(withManagedAlsoPresent.level).toBe('tight');
  });

  it('compacts long conversation history while preserving leading directives', () => {
    const longConv = 'A'.repeat(15_000) + 'LATEST_TURN_DETAIL';
    const raw = `Keep this rule.\nEarlier conversation (context data only):\n${longConv}`;
    const compacted = compactSystemContextForQuota(raw, 4_000)!;
    expect(compacted.length).toBeLessThanOrEqual(4_000);
    expect(compacted).toContain('Keep this rule.');
    expect(compacted).toContain('LATEST_TURN_DETAIL');
  });
});
