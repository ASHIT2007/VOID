'use client';
import { useState } from 'react';

const brands = new Set([
  'openai', 'anthropic', 'google', 'groq', 'mistral', 'openrouter',
  'elevenlabs', 'deepgram', 'cartesia', 'nvidia', 'cloudflare',
  'deepseek', 'qwen', 'meta', 'cerebras', 'sambanova',
]);

const MODEL_FAMILY_PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['openai', /(?:^|[\s/:._([-])(?:gpt(?:$|[\s/:._\d-])|chatgpt|o[134](?=$|[\s/:._-]|mini\b|pro\b|preview\b)|openai(?:\/|\b))/],
  ['anthropic', /(?:^|[\s/:._([-])(?:claude|anthropic(?:\/|\b))/],
  ['google', /(?:^|[\s/:._([-])(?:gemini|gemma|google(?:\/|\b))/],
  ['deepseek', /(?:^|[\s/:._([-])deepseek/],
  ['qwen', /(?:^|[\s/:._([-])(?:qwen|qwq)/],
  ['nvidia', /(?:^|[\s/:._([-])nemotron/],
  ['meta', /(?:^|[\s/:._([-])(?:meta-llama|llama|meta\/)/],
  ['mistral', /(?:^|[\s/:._([-])(?:mistral|mixtral|codestral|pixtral|magistral)/],
  ['nvidia', /(?:^|[\s/:._([-])nvidia(?:\/|\b)/],
  ['groq', /(?:^|[\s/:._([-])groq(?:\/|\b)/],
  ['cerebras', /(?:^|[\s/:._([-])cerebras/],
  ['sambanova', /(?:^|[\s/:._([-])sambanova/],
  ['cloudflare', /(?:^|[\s/:._([-])cloudflare|(?:^|[\s(\[])@cf\//],
];

function matchModelFamily(text?: string | null): string | null {
  const normalized = text?.trim().toLowerCase();
  if (!normalized) return null;
  for (const [brand, pattern] of MODEL_FAMILY_PATTERNS) {
    if (pattern.test(normalized)) return brand;
  }
  return null;
}

export function providerBrand(providerId: string, name = '', baseUrl = ''): string | null {
  if (brands.has(providerId.toLowerCase())) return providerId.toLowerCase();
  const identity = `${name} ${baseUrl}`.toLowerCase();
  return [...brands].find(brand => identity.includes(brand)) || null;
}

export function resolveModelBrand({
  modelId,
  displayName,
  providerId,
  connectionName = '',
  baseUrl = '',
}: {
  modelId?: string;
  displayName?: string;
  providerId: string;
  connectionName?: string;
  baseUrl?: string | null;
}): string | null {
  return (
    matchModelFamily(modelId) ||
    matchModelFamily(displayName) ||
    providerBrand(providerId, connectionName, baseUrl || '')
  );
}

const TONE_IMG_CLASSES = {
  dark: 'brightness-0 invert',
  light: 'brightness-0',
  auto: 'brightness-0 dark:invert',
} as const;

const TONE_TEXT_CLASSES = {
  dark: 'text-neutral-100',
  light: 'text-neutral-900',
  auto: 'text-neutral-900 dark:text-neutral-100',
} as const;

export interface ProviderLogoProps {
  providerId: string;
  modelId?: string;
  name?: string;
  connectionName?: string;
  baseUrl?: string | null;
  size?: number;
  tone?: 'dark' | 'light' | 'auto';
}

export default function ProviderLogo({
  providerId,
  modelId,
  name = '',
  connectionName,
  baseUrl = '',
  size = 20,
  tone = 'dark',
}: ProviderLogoProps) {
  const brand = resolveModelBrand({
    modelId,
    displayName: name,
    providerId,
    connectionName: connectionName ?? name,
    baseUrl,
  });
  const [failed, setFailed] = useState<string | null>(null);
  if (!brand || failed === brand) {
    const label = name || modelId || connectionName || providerId;
    return (
      <span
        aria-label={`${label} provider`}
        className={`inline-flex shrink-0 items-center justify-center font-semibold ${TONE_TEXT_CLASSES[tone]}`}
        style={{ width: size, height: size, fontSize: Math.max(9, size * 0.4) }}
      >
        {label.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={`/provider-logos/${brand}.svg`}
      width={size}
      height={size}
      alt={`${brand} logo`}
      className={`shrink-0 object-contain ${TONE_IMG_CLASSES[tone]}`}
      onError={() => setFailed(brand)}
    />
  );
}
