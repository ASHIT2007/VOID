export type RateLimitScope =
  | 'tpm'
  | 'rpm'
  | 'tpd'
  | 'rpd'
  | 'key_rpm'
  | 'key_daily'
  | 'unknown';

export interface RateLimitFeedback {
  retryAfterMs?: number;
  resetRequestsMs?: number;
  resetTokensMs?: number;
  remainingRequests?: number;
  remainingTokens?: number;
  limitRequests?: number;
  limitTokens?: number;
  limitScope: RateLimitScope;
}

export function parseDurationHeader(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Numeric seconds (e.g. "4", "1.5")
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const ms = Math.round(Number(trimmed) * 1000);
    return Number.isFinite(ms) && ms > 0 ? ms : undefined;
  }

  // Compound unit strings (e.g. Groq "1m2.5s", "350ms", "12h30m")
  let unitMs = 0;
  let matched = false;
  for (const match of trimmed.matchAll(/(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)(?=$|\s|\d)/gi)) {
    matched = true;
    const val = Number(match[1]);
    const mult = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2].toLowerCase()] ?? 0;
    unitMs += val * mult;
  }
  if (matched && Number.isFinite(unitMs) && unitMs > 0) {
    return Math.round(unitMs);
  }

  // HTTP-date fallback
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now();
    return delta > 0 ? delta : undefined;
  }
  return undefined;
}

function parseIntHeader(headers: Headers | undefined, name: string): number | undefined {
  const raw = headers?.get?.(name);
  if (raw === null || raw === undefined || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

export function extractRateLimitFeedback(
  response: Pick<Response, 'headers'>,
  errorText = '',
  platform = '',
): RateLimitFeedback {
  const headers = response?.headers;
  const retryAfterMs = parseDurationHeader(headers?.get?.('retry-after'));
  const resetRequestsMs = parseDurationHeader(headers?.get?.('x-ratelimit-reset-requests') || headers?.get?.('x-ratelimit-reset'));
  const resetTokensMs = parseDurationHeader(headers?.get?.('x-ratelimit-reset-tokens'));
  const remainingRequests = parseIntHeader(headers, 'x-ratelimit-remaining-requests');
  const remainingTokens = parseIntHeader(headers, 'x-ratelimit-remaining-tokens');
  const limitRequests = parseIntHeader(headers, 'x-ratelimit-limit-requests');
  const limitTokens = parseIntHeader(headers, 'x-ratelimit-limit-tokens');

  const msg = errorText.toLowerCase();
  let limitScope: RateLimitScope = 'unknown';

  if (/\bfree-models-per-day\b|requests? per day|\brpd\b|daily limit|quota exceeded.*day|generate_content_free_tier_requests.*day/i.test(msg)
    || (retryAfterMs !== undefined && retryAfterMs >= 10 * 60_000)) {
    limitScope = platform === 'openrouter' || /\b(?:key|account|free-models)\b/i.test(msg) ? 'key_daily' : 'rpd';
  } else if (/tokens? per day|\btpd\b/i.test(msg)) {
    limitScope = 'tpd';
  } else if (/tokens? per min|\btpm\b/i.test(msg) || (remainingTokens === 0 && (resetTokensMs ?? 0) > 0)) {
    limitScope = 'tpm';
  } else if (/requests? per (?:min|sec)|\brpm\b|\brps\b|too many requests|rate.?limit/i.test(msg) || remainingRequests === 0) {
    limitScope = platform === 'mistral' || platform === 'google' || /\b(?:key|account|organization)\b/i.test(msg)
      ? 'key_rpm'
      : 'rpm';
  }

  return {
    ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    ...(resetRequestsMs !== undefined ? { resetRequestsMs } : {}),
    ...(resetTokensMs !== undefined ? { resetTokensMs } : {}),
    ...(remainingRequests !== undefined ? { remainingRequests } : {}),
    ...(remainingTokens !== undefined ? { remainingTokens } : {}),
    ...(limitRequests !== undefined ? { limitRequests } : {}),
    ...(limitTokens !== undefined ? { limitTokens } : {}),
    limitScope,
  };
}
