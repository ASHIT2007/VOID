import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { decrypt } from '../lib/crypto.js';
import { resolveProvider } from '../providers/index.js';
import type { RouteResult } from '../services/router.js';
import type { Platform } from '@void/shared/types.js';
import { getObservedQuota, isKeyOnCooldown, isOnCooldown } from '../services/ratelimit.js';
import { modelQualityTier } from '@void/shared/model-tiers.mjs';
import { healthPenalty } from './byok-health.js';
import type { ExecutionConfig } from '@void/shared/execution-config.mjs';
import type { SearchCredential } from './search-credentials.js';

export interface ByokModel {
  id: string;
  connectionId: string;
  providerId: string;
  modelId: string;
  displayName: string;
  baseUrl?: string | null;
  encryptedKey: string;
  iv: string;
  authTag: string;
  capabilities: { text: boolean; vision: boolean; toolCalling: boolean; streaming: boolean; reasoning?: boolean; structuredOutput?: boolean; imageGeneration?: boolean };
  contextWindow?: number | null;
  enabled: boolean;
  toolsEnabled?: boolean;
  priority?: number;
}

export interface ByokContext {
  userId: string;
  mode: 'AUTO' | 'FAST' | 'DEEP' | 'CREATIVE' | 'EFFICIENT' | 'MANUAL';
  taskType?: 'general' | 'coding' | 'reasoning' | 'creative';
  manualModelId?: string;
  preferredModelId?: string;
  fallbackEnabled?: boolean;
  models: ByokModel[];
  searchCredentials?: SearchCredential[];
  execution?: ExecutionConfig;
  assignedModelId?: string;
}

const store = new AsyncLocalStorage<ByokContext>();
export function withByokContext<T>(context: ByokContext, callback: () => Promise<T>): Promise<T> {
  return store.run(context, callback);
}
export function currentByokContext(): ByokContext | undefined { return store.getStore(); }
export function withByokModel<T>(modelId: string, callback: () => Promise<T>): Promise<T> {
  const context = store.getStore();
  return context ? store.run({ ...context, assignedModelId: modelId }, callback) : callback();
}

/** Models sharing one credential share its quota; they are not independent workers. */
export function availableChatRouteCount(): number {
  const context = currentByokContext();
  if (!context) return 4;
  if (context.execution && context.execution.executionMode !== 'swarm') return 1; // Sequential stages share one flow unless swarm mode is selected.
  if (context.execution?.executionMode === 'swarm') {
    const configuredIds = new Set([
      context.execution.primaryModelId,
      ...(context.fallbackEnabled !== false ? context.execution.fallbackModelIds : []),
      ...context.execution.roles.map(role => role.modelId),
    ]);
    const swarmRoutes = context.models.filter(model => model.enabled && model.capabilities.text
      && model.capabilities.streaming && !NON_CHAT_MODEL_PATTERN.test(model.modelId)
      && configuredIds.has(model.id));
    return Math.max(1, new Set(swarmRoutes.map(model => model.connectionId)).size);
  }
  if (context.fallbackEnabled === false) return 1;
  const routes = context.models.filter(model => model.enabled && model.capabilities.text
    && model.capabilities.streaming && !NON_CHAT_MODEL_PATTERN.test(model.modelId)
    && (context.mode !== 'MANUAL' || model.id === context.manualModelId));
  return Math.max(1, new Set(routes.map(model => model.connectionId)).size);
}

function stableId(value: string): number {
  return -(parseInt(createHash('sha256').update(value).digest('hex').slice(0, 7), 16) + 1);
}

export function byokConnectionId(context: ByokContext, keyId: number): string | undefined {
  return context.models.find(model => stableId(context.userId + model.connectionId) === keyId)?.connectionId;
}

export function byokModelOnCooldown(userId: string, model: ByokModel): boolean {
  return isOnCooldown(model.providerId, model.modelId, stableId(userId + model.connectionId));
}

export function byokRouteOnCooldown(userId: string, connectionId: string, providerId: string, modelId: string): boolean {
  return isOnCooldown(providerId, modelId, stableId(userId + connectionId));
}

export const NON_CHAT_MODEL_PATTERN = /(?:^|[\/_-])(?:embed|embedding|rerank|moderation|guard|nemoguard|safety|whisper|tts|orpheus|playai|kokoro|stt|asr|transcri|canary|calibration|ising|detector|deplot|parse|reward|evaluator|classifier|clip|ocr)(?:[\/_-]|$)|(?:bge|e5|gte)-/i;

export function diagnoseByokModelSkip(
  context: ByokContext,
  model: ByokModel,
  estimatedTokens: number,
  requiresVision = false,
  requiresTools = false,
): string | undefined {
  if (!model.enabled || !model.capabilities.text || !model.capabilities.streaming || NON_CHAT_MODEL_PATTERN.test(model.modelId)) {
    return 'model unsupported for chat';
  }
  if (requiresVision && !model.capabilities.vision) {
    return 'model does not support image input';
  }
  if (requiresTools && (!model.capabilities.toolCalling || model.toolsEnabled === false)) {
    return 'model does not support tool calling';
  }
  if (model.contextWindow && estimatedTokens > model.contextWindow) {
    return 'prompt exceeds model context window';
  }
  const kId = stableId(context.userId + model.connectionId);
  if (isKeyOnCooldown(model.providerId, kId) || isOnCooldown(model.providerId, model.modelId, kId)) {
    return 'rate limit reached';
  }
  const observed = getObservedQuota(model.providerId, model.modelId, kId);
  if (observed && observed.remainingTokens !== null && observed.remainingTokens <= Math.min(estimatedTokens, 512)) {
    return 'quota limit reached';
  }
  return undefined;
}

const connectionLastUsed = new Map<string, number>();

export function markByokConnectionUsed(connectionId: string): void {
  if (connectionLastUsed.size >= 2_000) connectionLastUsed.delete(connectionLastUsed.keys().next().value!);
  connectionLastUsed.set(connectionId, Date.now());
}

export function routeByokRequest(
  context: ByokContext, estimatedTokens: number, skipKeys?: Set<string>, preferredModel?: number | string,
  requireVision = false, requireTools = false, allowedModelIds?: ReadonlySet<string>,
): RouteResult {
  if (context.fallbackEnabled === false && skipKeys?.size) {
    const error = new Error('Fallback is disabled for this request.') as Error & { status?: number };
    error.status = 503;
    throw error;
  }
  const selectedId = context.assignedModelId || context.execution?.primaryModelId;
  const sequence = selectedId ? [selectedId, ...(context.fallbackEnabled !== false ? context.execution?.fallbackModelIds || [] : [])].filter((id, index, all) => all.indexOf(id) === index) : null;
  const candidates = context.models.filter(model => {
    const kId = stableId(context.userId + model.connectionId);
    const observed = getObservedQuota(model.providerId, model.modelId, kId);
    const tokenHeadroomOk = !observed || observed.remainingTokens === null || observed.remainingTokens > Math.min(estimatedTokens, 512);
    return model.enabled && model.capabilities.text && model.capabilities.streaming
      && (!sequence || sequence.includes(model.id))
      && !NON_CHAT_MODEL_PATTERN.test(model.modelId)
      && (context.execution || context.assignedModelId || context.mode !== 'MANUAL' || model.id === context.manualModelId)
      && (!requireVision || model.capabilities.vision)
      && (!requireTools || (model.capabilities.toolCalling && model.toolsEnabled !== false))
      && (!model.contextWindow || estimatedTokens <= model.contextWindow)
      && (!allowedModelIds || allowedModelIds.has(model.modelId))
      && !skipKeys?.has(`${model.providerId}:${model.modelId}:*`)
      && !isKeyOnCooldown(model.providerId, kId)
      && !isOnCooldown(model.providerId, model.modelId, kId)
      && tokenHeadroomOk
      && !skipKeys?.has(`${model.providerId}:${model.modelId}:${kId}`)
      && !skipKeys?.has(`${model.providerId}:*:${kId}`);
  });
  candidates.sort((a, b) => {
    if (sequence) return sequence.indexOf(a.id) - sequence.indexOf(b.id);
    const preferredA = preferredModel === a.modelId || preferredModel === a.displayName || preferredModel === stableId(a.id);
    const preferredB = preferredModel === b.modelId || preferredModel === b.displayName || preferredModel === stableId(b.id);
    if (preferredA !== preferredB) return preferredA ? -1 : 1;
    const fastMode = context.mode === 'FAST' || context.mode === 'EFFICIENT';
    const value = (model: ByokModel) => {
      const compact = /flash|mini|small|lite|instant|haiku|8b/.test(model.modelId.toLowerCase());
      const tier = modelQualityTier(model.modelId, model.capabilities);
      const kId = stableId(context.userId + model.connectionId);
      const observed = getObservedQuota(model.providerId, model.modelId, kId);
      const headroomBonus = observed?.remainingTokens != null
        ? (observed.remainingTokens < 4_000 ? -2 : Math.min(1.5, observed.remainingTokens / 25_000))
        : 0;
      return (model.priority ?? 0) + (model.id === context.preferredModelId ? 4 : 0)
        + (!fastMode ? (tier - 1) * 2 : 0)
        + (context.mode === 'DEEP' || context.taskType === 'reasoning' ? (model.capabilities.reasoning ? 5 : 0) : 0)
        + (context.taskType === 'coding' && /code|devstral|codestral/.test(model.modelId.toLowerCase()) ? 2 : 0)
        + (fastMode ? (compact ? 3 : 0) : 0)
        + headroomBonus
        - healthPenalty(context.userId, model.providerId, model.modelId);
    };
    const scoreDiff = value(b) - value(a);
    if (Math.abs(scoreDiff) > 0.05) return scoreDiff;
    // Equal-score healthy keys rotate via least-recently-used connection pooling.
    const usedDiff = (connectionLastUsed.get(a.connectionId) ?? 0) - (connectionLastUsed.get(b.connectionId) ?? 0);
    return usedDiff !== 0 ? usedDiff : a.id.localeCompare(b.id);
  });
  for (const model of candidates) {
    const provider = resolveProvider(model.providerId as Platform, model.baseUrl, true);
    if (!provider) continue;
    markByokConnectionUsed(model.connectionId);
    const kId = stableId(context.userId + model.connectionId);
    const observed = getObservedQuota(model.providerId, model.modelId, kId);
    // Decrypt only after capability filtering and selection, within this request.
    const apiKey = decrypt(model.encryptedKey, model.iv, model.authTag);
    return { provider, modelId: model.modelId, modelDbId: stableId(model.id), apiKey,
      keyId: kId, platform: model.providerId,
      displayName: model.displayName, supportsTools: model.capabilities.toolCalling,
      toolsAllowed: model.toolsEnabled !== false,
      tpmLimit: observed?.limitTokens ?? null,
      remainingTpmTokens: observed?.remainingTokens ?? null,
      remainingTpdTokens: null,
      rpdLimit: observed?.limitRequests ?? null,
      tpdLimit: null };
  }
  const error = new Error('No compatible connected model is available. Connect a provider or enable a compatible model.') as Error & { status?: number };
  error.status = 422;
  throw error;
}
