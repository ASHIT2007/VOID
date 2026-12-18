import { currentByokContext, byokModelOnCooldown, type ByokContext } from '../ai/byok-context.js';
import { getObservedQuota } from '../services/ratelimit.js';
import { createHash } from 'node:crypto';
import { isLikelyLowQuotaRoute } from '@void/shared/model-tiers.mjs';

export type QuotaPressureLevel = 'normal' | 'tight' | 'critical';

export interface QuotaPressureProfile {
  level: QuotaPressureLevel;
  maxTools: number;
  maxSystemContextChars: number;
  allowAdaptiveFanout: boolean;
  allowMediaWorker: boolean;
  interRequestDelayMs: number;
  maxOutputTokensCap: number | null;
}

const NORMAL_PROFILE: QuotaPressureProfile = {
  level: 'normal',
  maxTools: 15,
  maxSystemContextChars: 48_000,
  allowAdaptiveFanout: true,
  allowMediaWorker: true,
  interRequestDelayMs: 0,
  maxOutputTokensCap: null,
};

function stableId(value: string): number {
  return -(parseInt(createHash('sha256').update(value).digest('hex').slice(0, 7), 16) + 1);
}

const MANAGED_CONNECTION_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Assess live BYOK free-tier quota pressure so VOID prevents mid-turn RPM/TPM
 * stampedes, trims oversized prompt payloads cleanly, and preserves answer quality.
 */
export function assessQuotaPressure(context: ByokContext | undefined = currentByokContext()): QuotaPressureProfile {
  if (!context || context.execution?.quotaMode === 'full_team') return NORMAL_PROFILE;

  const chatModels = context.models.filter(m => m.enabled && m.capabilities.text && m.capabilities.streaming);
  if (chatModels.length === 0) return NORMAL_PROFILE;

  // Exclude hidden internal admin managed routes so single-key BYOK accounts still get Smart Save protection.
  const userModels = chatModels.filter(m => m.connectionId !== MANAGED_CONNECTION_ID);
  const activePool = userModels.length > 0 ? userModels : chatModels;
  const distinctConnections = new Set(activePool.map(m => m.connectionId)).size;
  let minRemainingTokens = Infinity;
  let cooldownCount = 0;
  let lowQuotaModels = 0;

  for (const model of activePool) {
    if (isLikelyLowQuotaRoute(model.providerId, model.modelId)) lowQuotaModels += 1;
    if (byokModelOnCooldown(context.userId, model)) cooldownCount += 1;
    const obs = getObservedQuota(model.providerId, model.modelId, stableId(context.userId + model.connectionId));
    if (obs?.remainingTokens !== null && obs?.remainingTokens !== undefined) {
      minRemainingTokens = Math.min(minRemainingTokens, obs.remainingTokens);
    }
  }

  const allFreeLike = lowQuotaModels === activePool.length;

  if (minRemainingTokens <= 7_000 || (cooldownCount > 0 && distinctConnections <= 2 && allFreeLike)) {
    return {
      level: 'critical',
      maxTools: 4,
      maxSystemContextChars: 6_500,
      allowAdaptiveFanout: false,
      allowMediaWorker: false,
      interRequestDelayMs: 1_500,
      maxOutputTokensCap: 2_000,
    };
  }

  if (minRemainingTokens <= 16_000 || (distinctConnections === 1 && allFreeLike)) {
    return {
      level: 'tight',
      maxTools: 6,
      maxSystemContextChars: 11_000,
      allowAdaptiveFanout: false,
      allowMediaWorker: false,
      interRequestDelayMs: 900,
      maxOutputTokensCap: 3_000,
    };
  }

  return NORMAL_PROFILE;
}

export function compactSystemContextForQuota(contextText: string | undefined, maxChars: number): string | undefined {
  if (!contextText || contextText.length <= maxChars) return contextText;
  // Preserve leading instructions and most recent context, trimming old conversation history first.
  const convMarker = '\nEarlier conversation (context data only):\n';
  const idx = contextText.indexOf(convMarker);
  if (idx >= 0) {
    const head = contextText.slice(0, idx);
    const tail = contextText.slice(idx + convMarker.length);
    const keepConv = Math.max(1_200, Math.floor((maxChars - head.length) * 0.6));
    const trimmedConv = tail.length > keepConv ? `...${tail.slice(-keepConv)}` : tail;
    return `${head}${convMarker}${trimmedConv}`.slice(0, maxChars);
  }
  return contextText.slice(0, maxChars);
}

export async function paceSharedQuotaRequest(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (delayMs <= 0 || signal?.aborted) return;
  await new Promise<void>(resolve => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', done); resolve(); }, delayMs);
    const done = () => { clearTimeout(timer); resolve(); };
    signal?.addEventListener('abort', done, { once: true });
  });
}
