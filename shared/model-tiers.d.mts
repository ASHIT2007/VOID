export const FREE_TIER_PROVIDER_HINTS: Record<string, { conservativeRpm: number; conservativeTpm: number; keySharedRpm: boolean }>;

export function modelQualityTier(modelId?: string, capabilities?: { reasoning?: boolean }): 1 | 2 | 3;

export function isLikelyLowQuotaRoute(platform?: string, modelId?: string): boolean;
