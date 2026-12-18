export const FREE_TIER_PROVIDER_HINTS = {
  groq: { conservativeRpm: 28, conservativeTpm: 8000, keySharedRpm: false },
  google: { conservativeRpm: 12, conservativeTpm: 120000, keySharedRpm: true },
  openrouter: { conservativeRpm: 18, conservativeTpm: 40000, keySharedRpm: true },
  mistral: { conservativeRpm: 25, conservativeTpm: 60000, keySharedRpm: true },
  cerebras: { conservativeRpm: 28, conservativeTpm: 60000, keySharedRpm: false },
  sambanova: { conservativeRpm: 20, conservativeTpm: 40000, keySharedRpm: false },
};

/**
 * Classify model capability/intelligence tier to prevent silent downgrades
 * from strong frontier/large models (tier 3) down to compact 8B/lite models (tier 1)
 * when another healthy tier 2/3 route is available.
 */
export function modelQualityTier(modelId = '', capabilities = {}) {
  const id = String(modelId).toLowerCase();
  if (/(?:8b|7b|3b|1\.5b|lite|nano|micro|mini|instant)\b/i.test(id) && !/deepseek-r1|o3-mini|gpt-4\.1-mini|gpt-5-mini/i.test(id)) {
    return 1;
  }
  if (/(?:120b|405b|675b|70b|72b|pro\b|opus|sonnet|gpt-4o|gpt-4\.1(?!-mini)|gpt-5(?!-nano)|o1|o3|o4|deepseek-r1|deepseek-v3|qwen3-235b|large|llama-4-maverick|kimi-k2)/i.test(id) || capabilities?.reasoning) {
    return 3;
  }
  return 2;
}

export function isLikelyLowQuotaRoute(platform = '', modelId = '') {
  const p = String(platform).toLowerCase();
  const id = String(modelId).toLowerCase();
  if (id.includes(':free')) return true;
  return p === 'groq' || p === 'google' || p === 'mistral' || p === 'cerebras' || p === 'sambanova';
}
