// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
    },
  },
}));

vi.mock('framer-motion', async () => {
  const ReactModule = await import('react');
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => true,
    motion: {
      div: ReactModule.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function MotionDiv(props, ref) {
        const clean = Object.fromEntries(
          Object.entries(props).filter(([key]) => !['initial', 'animate', 'exit', 'transition'].includes(key)),
        );
        return ReactModule.createElement('div', { ...clean, ref });
      }),
    },
  };
});

import ProviderLogo, { providerBrand, resolveModelBrand } from '@/components/ProviderLogo';
import ComposerModelSelector, {
  THINKING_EFFORT_OPTIONS,
  computeEffortSubmenuPlacement,
  filterConnectedChatModels,
  formatEffortLabel,
  formatModelTag,
  resolveActiveChatModel,
  resolveExecutionMode,
  type SelectorConnection,
  type SelectorModel,
} from '@/components/ComposerModelSelector';
import { normalizeChatEffort } from '@/components/ChatInterface.helpers';
import { normalizeEffortPreference } from '@/lib/effort-preference';
import { popupPosition } from '@/lib/ui/popup';
import { defaultExecutionConfig, parseExecutionConfig } from '@void/shared/execution-config.mjs';

const MODEL_1 = '11111111-1111-4111-8111-111111111111';
const MODEL_2 = '22222222-2222-4222-8222-222222222222';
const MODEL_3 = '33333333-3333-4333-8333-333333333333';
const USER_ID = 'user-abc-123';

const CONNECTIONS: SelectorConnection[] = [
  {
    id: 'conn-or',
    provider_id: 'openrouter',
    display_name: 'OpenRouter',
    status: 'connected',
    enabled: true,
    capability_usage: { chat: true },
    base_url: 'https://openrouter.ai/api/v1',
  },
  {
    id: 'conn-groq',
    provider_id: 'groq',
    display_name: 'Groq',
    status: 'connected',
    enabled: true,
    base_url: 'https://api.groq.com/openai/v1',
  },
  {
    id: 'conn-off',
    provider_id: 'openai',
    display_name: 'OpenAI Disabled',
    status: 'connected',
    enabled: false,
    capability_usage: { chat: true },
  },
  {
    id: 'conn-err',
    provider_id: 'anthropic',
    display_name: 'Anthropic Error',
    status: 'error',
    enabled: true,
    capability_usage: { chat: true },
  },
  {
    id: 'conn-nochat',
    provider_id: 'openai',
    display_name: 'OpenAI Images Only',
    status: 'connected',
    enabled: true,
    capability_usage: { chat: false, image: true },
  },
];

const MODELS: SelectorModel[] = [
  {
    id: MODEL_1,
    connection_id: 'conn-or',
    model_id: 'anthropic/claude-sonnet-4',
    display_name: 'Claude Sonnet 4',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
  {
    id: MODEL_2,
    connection_id: 'conn-groq',
    model_id: 'llama-3.3-70b-versatile',
    display_name: 'Llama 3.3 70B',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
  {
    id: MODEL_3,
    connection_id: 'conn-or',
    model_id: 'openai/gpt-4o',
    display_name: 'GPT-4o',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    connection_id: 'conn-or',
    model_id: 'google/gemini-2.5-pro',
    display_name: 'Disabled Model',
    capabilities: { text: true, streaming: true },
    enabled: false,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    connection_id: 'conn-or',
    model_id: 'openai/dall-e-3',
    display_name: 'DALL-E 3',
    capabilities: { text: false, streaming: false },
    enabled: true,
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    connection_id: 'conn-off',
    model_id: 'gpt-4.1',
    display_name: 'GPT-4.1',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
  {
    id: '77777777-7777-4777-8777-777777777777',
    connection_id: 'conn-err',
    model_id: 'claude-3-7-sonnet',
    display_name: 'Claude 3.7 Sonnet',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
  {
    id: '88888888-8888-4888-8888-888888888888',
    connection_id: 'conn-nochat',
    model_id: 'gpt-4o-mini',
    display_name: 'GPT-4o Mini',
    capabilities: { text: true, streaming: true },
    enabled: true,
  },
];

let host: HTMLDivElement;
let root: Root;

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

const click = async (target: Element) => {
  await act(async () => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await Promise.resolve();
  });
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('React', React);
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
    unobserve() {}
  });
  window.localStorage.clear();
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true, writable: true });
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true, writable: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('resolveModelBrand and providerBrand', () => {
  it('resolves model family logos before provider connection fallback', () => {
    expect(resolveModelBrand({ modelId: 'anthropic/claude-sonnet-4', providerId: 'openrouter', connectionName: 'OpenRouter' })).toBe('anthropic');
    expect(resolveModelBrand({ modelId: 'openai/gpt-4o', providerId: 'openrouter', connectionName: 'OpenRouter' })).toBe('openai');
    expect(resolveModelBrand({ modelId: 'o1-preview', providerId: 'custom' })).toBe('openai');
    expect(resolveModelBrand({ modelId: 'o3-mini', providerId: 'openrouter' })).toBe('openai');
    expect(resolveModelBrand({ modelId: 'openai/o4-mini', providerId: 'openrouter' })).toBe('openai');
    expect(resolveModelBrand({ modelId: 'chatgpt-4o-latest', providerId: 'custom' })).toBe('openai');
    expect(resolveModelBrand({ modelId: 'google/gemini-2.5-pro', providerId: 'openrouter' })).toBe('google');
    expect(resolveModelBrand({ modelId: 'gemma2-9b-it', providerId: 'groq' })).toBe('google');
    expect(resolveModelBrand({ modelId: 'deepseek-r1-distill-llama-70b', providerId: 'groq' })).toBe('deepseek');
    expect(resolveModelBrand({ modelId: 'qwen/qwen3-235b-a22b', providerId: 'openrouter' })).toBe('qwen');
    expect(resolveModelBrand({ modelId: 'qwq-32b', providerId: 'groq' })).toBe('qwen');
    expect(resolveModelBrand({ modelId: 'llama-3.3-70b-versatile', providerId: 'groq' })).toBe('meta');
    expect(resolveModelBrand({ modelId: 'meta-llama/llama-3.1-405b-instruct', providerId: 'openrouter' })).toBe('meta');
    expect(resolveModelBrand({ modelId: 'mistral-large-2411', providerId: 'openrouter' })).toBe('mistral');
    expect(resolveModelBrand({ modelId: 'mixtral-8x7b-32768', providerId: 'groq' })).toBe('mistral');
    expect(resolveModelBrand({ modelId: 'codestral-latest', providerId: 'custom' })).toBe('mistral');
    expect(resolveModelBrand({ modelId: 'pixtral-12b-2409', providerId: 'openrouter' })).toBe('mistral');
    expect(resolveModelBrand({ modelId: 'magistral-medium-2506', providerId: 'openrouter' })).toBe('mistral');
    expect(resolveModelBrand({ modelId: 'nvidia/llama-3.1-nemotron-70b-instruct', providerId: 'openrouter' })).toBe('nvidia');
    expect(resolveModelBrand({ modelId: 'nvidia/cosmos-reason', providerId: 'custom' })).toBe('nvidia');
    expect(resolveModelBrand({ modelId: 'groq/compound', providerId: 'groq' })).toBe('groq');
    expect(resolveModelBrand({ modelId: 'cerebras-2.0', providerId: 'custom' })).toBe('cerebras');
    expect(resolveModelBrand({ modelId: 'sambanova-1.0', providerId: 'custom' })).toBe('sambanova');
    expect(resolveModelBrand({ modelId: '@cf/custom/text-gen', providerId: 'custom' })).toBe('cloudflare');
    expect(resolveModelBrand({ modelId: 'cloudflare-workers-model', providerId: 'custom' })).toBe('cloudflare');
    expect(resolveModelBrand({ modelId: '@cf/meta/llama-3.1-8b-instruct', providerId: 'custom' })).toBe('meta');
  });

  it('falls back to displayName, providerId, connectionName, or baseUrl cleanly and avoids false positives', () => {
    expect(resolveModelBrand({ modelId: 'endpoint-1', displayName: 'Claude 3.7 Sonnet', providerId: 'custom' })).toBe('anthropic');
    expect(resolveModelBrand({ modelId: 'openrouter/auto', displayName: 'Auto', providerId: 'openrouter', connectionName: 'OpenRouter' })).toBe('openrouter');
    expect(resolveModelBrand({ modelId: 'custom-v1', providerId: 'custom', connectionName: 'Voice', baseUrl: 'https://api.deepgram.com/v1' })).toBe('deepgram');
    expect(resolveModelBrand({ modelId: 'ollama-local', displayName: 'Local Ollama', providerId: 'custom', connectionName: 'Local' })).toBeNull();
    expect(resolveModelBrand({ modelId: 'airoboros-70b', providerId: 'custom' })).toBeNull();
    expect(providerBrand('openai')).toBe('openai');
    expect(providerBrand('custom', 'My Gateway', 'https://openrouter.ai/api/v1')).toBe('openrouter');
    expect(providerBrand('custom', 'Local Server')).toBeNull();
  });

  it('renders ProviderLogo with accurate brand SVG and tone classes', async () => {
    await act(async () => {
      root.render(
        h(
          'div',
          null,
          h(ProviderLogo, { providerId: 'openrouter', modelId: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4', tone: 'auto', size: 16 }),
          h(ProviderLogo, { providerId: 'openai', name: 'OpenAI' }),
          h(ProviderLogo, { providerId: 'groq', name: 'Groq', tone: 'light' }),
          h(ProviderLogo, { providerId: 'custom', modelId: 'local-v1', name: 'Local Model', tone: 'auto' }),
        ),
      );
    });

    const imgs = host.querySelectorAll('img');
    expect(imgs).toHaveLength(3);
    expect(imgs[0].getAttribute('src')).toBe('/provider-logos/anthropic.svg');
    expect(imgs[0].className).toContain('brightness-0 dark:invert');
    expect(imgs[1].getAttribute('src')).toBe('/provider-logos/openai.svg');
    expect(imgs[1].className).toContain('brightness-0 invert');
    expect(imgs[2].getAttribute('src')).toBe('/provider-logos/groq.svg');
    expect(imgs[2].className).toContain('brightness-0');
    expect(imgs[2].className).not.toContain('invert');

    const fallback = host.querySelector('span[aria-label="Local Model provider"]');
    expect(fallback?.textContent).toBe('LO');
  });
});

describe('ComposerModelSelector helpers', () => {
  it('filters connected chat models identically to ProviderSettings', () => {
    const filtered = filterConnectedChatModels(CONNECTIONS, MODELS);
    expect(filtered.map(model => model.id)).toEqual([MODEL_1, MODEL_2, MODEL_3]);
    expect(filtered[0].connection.display_name).toBe('OpenRouter');
  });

  it('resolves active model via localStorage override -> execution.primaryModelId -> first connected', () => {
    const filtered = filterConnectedChatModels(CONNECTIONS, MODELS);
    expect(resolveActiveChatModel(filtered, MODEL_2, MODEL_1)?.id).toBe(MODEL_2);
    expect(resolveActiveChatModel(filtered, 'missing-id', MODEL_3)?.id).toBe(MODEL_3);
    expect(resolveActiveChatModel(filtered, 'missing-id', 'missing-primary')?.id).toBe(MODEL_1);
    expect(resolveActiveChatModel([], MODEL_1, MODEL_1)).toBeNull();
  });

  it('formats effort labels, minimal 4-level effort options, normalization helpers, execution mode, and sequential role tags', () => {
    expect(formatEffortLabel('low')).toBe('Low');
    expect(formatEffortLabel('medium')).toBe('Medium');
    expect(formatEffortLabel('high')).toBe('High');
    expect(formatEffortLabel('max')).toBe('Max');
    expect(THINKING_EFFORT_OPTIONS).toEqual([
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
      { value: 'max', label: 'Max' },
    ]);

    expect(normalizeEffortPreference('low')).toBe('low');
    expect(normalizeEffortPreference('medium')).toBe('medium');
    expect(normalizeEffortPreference('high')).toBe('high');
    expect(normalizeEffortPreference('max')).toBe('max');
    expect(normalizeEffortPreference('auto')).toBe('auto');
    expect(normalizeEffortPreference(null)).toBe('auto');

    expect(normalizeChatEffort('low')).toBe('low');
    expect(normalizeChatEffort('medium')).toBe('medium');
    expect(normalizeChatEffort('high')).toBe('high');
    expect(normalizeChatEffort('max')).toBe('max');
    expect(normalizeChatEffort('auto')).toBe('medium');
    expect(normalizeChatEffort(null)).toBe('medium');

    expect(resolveExecutionMode(defaultExecutionConfig(MODEL_1))).toBe('sequential');
    expect(resolveExecutionMode({ ...defaultExecutionConfig(MODEL_1), executionMode: 'single' })).toBe('single');
    expect(resolveExecutionMode({ ...defaultExecutionConfig(MODEL_1), executionMode: 'swarm' })).toBe('swarm');

    const roles = [
      { id: 'r1', name: 'Researcher', kind: 'researcher' as const, modelId: MODEL_2, instruction: '' },
      { id: 'r2', name: 'Verifier', kind: 'fact_checker' as const, modelId: MODEL_2, instruction: '' },
      { id: 'r3', name: 'Writer', kind: 'answer_writer' as const, modelId: MODEL_3, instruction: '' },
    ];
    expect(formatModelTag(MODEL_3, 'OpenRouter', 'sequential', roles)).toBe('Writer');
    expect(formatModelTag(MODEL_2, 'Groq', 'sequential', roles)).toBe('Researcher +1');
    expect(formatModelTag(MODEL_1, 'OpenRouter', 'sequential', roles)).toBe('OpenRouter');
    expect(formatModelTag(MODEL_3, 'OpenRouter', 'single', roles)).toBe('OpenRouter');
  });

  it('left-aligns left-side main popover and computes viewport-bounded effort submenu placement', () => {
    const desktopViewport = { left: 0, top: 0, width: 1280, height: 800, layoutHeight: 800 };
    const leftTriggerMain = popupPosition(
      { left: 72, right: 240, top: 720, bottom: 748, width: 168 },
      desktopViewport,
      300,
      264,
      'start',
    );
    expect(leftTriggerMain).toMatchObject({ left: 72, width: 264 });

    const rightPlace = computeEffortSubmenuPlacement(
      { left: 72, right: 336, top: 420, bottom: 714, width: 264 },
      { top: 460, bottom: 492 },
      desktopViewport,
    );
    expect(rightPlace).toMatchObject({ layout: 'floating', side: 'right', left: 344, width: 164 });

    const leftFlip = computeEffortSubmenuPlacement(
      { left: 990, right: 1254, top: 200, bottom: 560, width: 264 },
      { top: 700, bottom: 744 },
      desktopViewport,
    );
    expect(leftFlip).toMatchObject({ layout: 'floating', side: 'left' });
    if (leftFlip.layout === 'floating') {
      expect(leftFlip.left + leftFlip.width).toBeLessThanOrEqual(desktopViewport.width - 12);
      expect(leftFlip.top + 172).toBeLessThanOrEqual(desktopViewport.height - 12);
    }

    const mobileInline = computeEffortSubmenuPlacement(
      { left: 12, right: 276, top: 180, bottom: 520, width: 264 },
      { top: 220, bottom: 264 },
      { left: 0, top: 0, width: 390, height: 844, layoutHeight: 844 },
    );
    expect(mobileInline).toEqual({ layout: 'inline' });
  });
});

describe('ComposerModelSelector component', () => {
  function mockApi(executionConfig = defaultExecutionConfig(MODEL_1), providersPayload = { providers: CONNECTIONS, models: MODELS }) {
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'tok-123', user: { id: USER_ID } } },
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/ai/providers') {
        return new Response(JSON.stringify(providersPayload), { status: 200 });
      }
      if (url === '/api/ai/execution' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ config: executionConfig }), { status: 200 });
      }
      if (url === '/api/ai/execution' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return new Response(JSON.stringify({ config: body.config }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('loads connected models, switches primary model keeping Sequential roles intact, and updates Thinking effort', async () => {
    const seqConfig = parseExecutionConfig({
      ...defaultExecutionConfig(MODEL_1),
      executionMode: 'sequential',
      fallbackModelIds: [MODEL_2],
      roles: [
        { id: 'research', name: 'Researcher', kind: 'researcher', modelId: MODEL_2, instruction: 'Find sources.' },
      ],
    });
    const fetchMock = mockApi(seqConfig);
    const onEffort = vi.fn();
    const onRouting = vi.fn();
    const onActiveModel = vi.fn();
    const onOpenSettings = vi.fn();
    const updatedEvents = vi.fn();
    window.addEventListener('providersUpdated', updatedEvents);

    await act(async () => {
      root.render(
        h(ComposerModelSelector, {
          reasoningEffort: 'medium',
          onReasoningEffortChange: onEffort,
          onRoutingOverrideChange: onRouting,
          onActiveModelChange: onActiveModel,
          onOpenSettings,
        }),
      );
    });
    await flush();

    // Verified auth header passed on GETs
    expect(fetchMock).toHaveBeenCalledWith('/api/ai/providers', expect.objectContaining({
      headers: { 'x-void-user-token': 'tok-123' },
    }));
    expect(onRouting).toHaveBeenCalledWith(MODEL_1);
    expect(onActiveModel).toHaveBeenCalledWith('Claude Sonnet 4');

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(trigger.className).toContain('h-7');
    expect(trigger.textContent).toContain('Claude Sonnet 4');
    expect(trigger.textContent).toContain('Medium');
    const triggerEffortSpan = Array.from(trigger.querySelectorAll('span')).find(el => el.textContent === 'Medium')!;
    expect(triggerEffortSpan.className).not.toContain('rounded-full');
    expect(triggerEffortSpan.className).not.toContain('bg-black');
    expect(triggerEffortSpan.className).toContain('text-neutral-500');

    // Open popover
    await click(trigger);
    await flush();

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Model and thinking effort"]')!;
    expect(dialog).toBeTruthy();
    expect(dialog.classList.contains('void-menu-solid')).toBe(true);
    expect(dialog.classList.contains('void-menu')).toBe(false);
    expect(dialog.className).not.toContain('/95');
    expect(dialog.textContent).toContain('Sequential');
    expect(dialog.textContent).toContain('Researcher');
    expect(dialog.textContent).toContain('GPT-4o');

    const activeRow = dialog.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    const activeEffortSpan = Array.from(activeRow.querySelectorAll('span')).find(el => el.textContent === 'Medium')!;
    expect(activeEffortSpan.className).not.toContain('rounded-full');
    expect(activeEffortSpan.className).not.toContain('bg-black');
    expect(activeEffortSpan.className).toContain('text-neutral-500');

    // Brand logos inside OpenRouter / Groq list
    const logos = Array.from(dialog.querySelectorAll('img')).map(img => img.getAttribute('src'));
    expect(logos).toContain('/provider-logos/anthropic.svg');
    expect(logos).toContain('/provider-logos/meta.svg');
    expect(logos).toContain('/provider-logos/openai.svg');

    // Click Refresh button without closing popover
    const refreshBtn = dialog.querySelector<HTMLButtonElement>('button[aria-label="Refresh connected models"]')!;
    await click(refreshBtn);
    await flush();
    expect(document.body.querySelector('[role="dialog"][aria-label="Model and thinking effort"]')).toBeTruthy();

    // Select Llama 3.3 70B (MODEL_2)
    const modelButtons = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button'));
    const llamaBtn = modelButtons.find(btn => btn.textContent?.includes('Llama 3.3 70B') && btn.hasAttribute('aria-pressed'))!;
    await click(llamaBtn);
    await flush();

    expect(window.localStorage.getItem(`void:routing:${USER_ID}`)).toBe(MODEL_2);
    expect(onRouting).toHaveBeenLastCalledWith(MODEL_2);
    expect(onActiveModel).toHaveBeenLastCalledWith('Llama 3.3 70B');
    expect(updatedEvents).toHaveBeenCalled();

    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => url === '/api/ai/execution' && (init as RequestInit | undefined)?.method === 'PATCH',
    );
    expect(patchCall).toBeTruthy();
    const sentBody = JSON.parse(String((patchCall![1] as RequestInit).body));
    expect(sentBody.config.primaryModelId).toBe(MODEL_2);
    expect(sentBody.config.fallbackModelIds).toEqual([]);
    expect(sentBody.config.roles).toEqual(seqConfig.roles);

    // Reopen popover, open Thinking effort submenu, select Max
    await click(host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!);
    await flush();
    const openDialog = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Model and thinking effort"]')!;
    const activeSummaryRow = openDialog.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    await click(activeSummaryRow);
    await flush();

    const submenu = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Thinking effort"]')!;
    expect(submenu).toBeTruthy();
    expect(submenu.classList.contains('void-menu-solid')).toBe(true);
    expect(submenu.classList.contains('void-menu')).toBe(false);
    expect(submenu.className).not.toContain('/95');
    expect(submenu.textContent).not.toContain('Fast & concise');
    expect(submenu.textContent).not.toContain('Balanced depth');
    expect(submenu.textContent).not.toContain('Deep reasoning & checks');

    const radios = Array.from(submenu.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(radios.map(el => el.textContent?.trim())).toEqual(['Low', 'Medium', 'High', 'Max']);
    const maxRadio = radios.find(el => el.textContent?.includes('Max'))!;
    await click(maxRadio);
    expect(onEffort).toHaveBeenCalledWith('max');

    window.removeEventListener('providersUpdated', updatedEvents);
  });

  it('supports Escape and outside pointerdown dismissal and Manage models navigation', async () => {
    mockApi(defaultExecutionConfig(MODEL_1));
    const onOpenSettings = vi.fn();

    await act(async () => {
      root.render(
        h(ComposerModelSelector, {
          reasoningEffort: 'low',
          onReasoningEffortChange: vi.fn(),
          onOpenSettings,
        }),
      );
    });
    await flush();

    const trigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    await click(trigger);
    await flush();
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();

    // Escape closes
    await act(async () => {
      document.body.querySelector('[role="dialog"]')!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    // Reopen and outside pointerdown dismisses
    await click(trigger);
    await flush();
    expect(document.body.querySelector('[role="dialog"]')).toBeTruthy();
    await act(async () => {
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await Promise.resolve();
    });
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();

    // Reopen and click Manage models & team
    await click(trigger);
    await flush();
    const manageBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'))
      .find(btn => btn.textContent?.includes('Manage models & team'))!;
    await click(manageBtn);
    expect(onOpenSettings).toHaveBeenCalledWith('models');
  });

  it('renders compact Thinking effort pill in Swarm mode and when no models are connected', async () => {
    const swarmConfig = parseExecutionConfig({
      ...defaultExecutionConfig(MODEL_1),
      executionMode: 'swarm',
    });
    mockApi(swarmConfig);
    const onEffort = vi.fn();
    const onOpenSettings = vi.fn();

    await act(async () => {
      root.render(
        h(ComposerModelSelector, {
          reasoningEffort: 'medium',
          onReasoningEffortChange: onEffort,
          onOpenSettings,
        }),
      );
    });
    await flush();

    const swarmTrigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(swarmTrigger.className).toContain('h-7');
    expect(swarmTrigger.textContent).toContain('Swarm');
    expect(swarmTrigger.textContent).toContain('Medium');
    const swarmEffortSpan = Array.from(swarmTrigger.querySelectorAll('span')).find(el => el.textContent === 'Medium')!;
    expect(swarmEffortSpan.className).not.toContain('rounded-full');
    expect(swarmEffortSpan.className).not.toContain('bg-black');
    expect(swarmEffortSpan.className).toContain('text-neutral-500');

    await click(swarmTrigger);
    await flush();
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Thinking effort"]')!;
    expect(dialog).toBeTruthy();
    expect(dialog.classList.contains('void-menu-solid')).toBe(true);
    expect(dialog.classList.contains('void-menu')).toBe(false);
    expect(dialog.className).not.toContain('/95');
    expect(dialog.textContent).toContain('Manage models');
    expect(dialog.textContent).not.toContain('Fast & concise');

    const swarmRadios = Array.from(dialog.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    expect(swarmRadios.map(el => el.textContent?.trim())).toEqual(['Low', 'Medium', 'High', 'Max']);
    const maxRadio = swarmRadios.find(btn => btn.textContent?.includes('Max'))!;
    await click(maxRadio);
    expect(onEffort).toHaveBeenCalledWith('max');

    // Empty connected models state
    mockApi(defaultExecutionConfig(null), { providers: [], models: [] });
    await act(async () => {
      window.dispatchEvent(new CustomEvent('providersUpdated'));
      await Promise.resolve();
    });
    await flush();

    const emptyTrigger = host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    expect(emptyTrigger.textContent).toContain('Thinking effort');
    expect(emptyTrigger.textContent).toContain('Medium');
    const emptyEffortSpan = Array.from(emptyTrigger.querySelectorAll('span')).find(el => el.textContent === 'Medium')!;
    expect(emptyEffortSpan.className).not.toContain('rounded-full');
    expect(emptyEffortSpan.className).not.toContain('bg-black');
  });

  it('renders Thinking effort inline on narrow mobile viewports', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true, writable: true });
    mockApi({ ...defaultExecutionConfig(MODEL_1), executionMode: 'single' });

    await act(async () => {
      root.render(
        h(ComposerModelSelector, {
          reasoningEffort: 'medium',
          onReasoningEffortChange: vi.fn(),
        }),
      );
    });
    await flush();

    await click(host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!);
    await flush();

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"][aria-label="Model and thinking effort"]')!;
    expect(dialog.textContent).toContain('Single');

    const activeSummaryRow = dialog.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    await click(activeSummaryRow);
    await flush();

    // Inline region inside main dialog instead of floating portal dialog
    const inlineRegion = dialog.querySelector<HTMLElement>('[role="region"][aria-label="Thinking effort"]');
    expect(inlineRegion).toBeTruthy();
    expect(document.body.querySelector('[role="dialog"][aria-label="Thinking effort"]')).toBeNull();
  });

  it('prefers localStorage routing override and refreshes on focus and storage events', async () => {
    window.localStorage.setItem(`void:routing:${USER_ID}`, MODEL_3);
    const fetchMock = mockApi(defaultExecutionConfig(MODEL_1));
    const onRouting = vi.fn();
    const onActiveModel = vi.fn();

    await act(async () => {
      root.render(
        h(ComposerModelSelector, {
          reasoningEffort: 'medium',
          onReasoningEffortChange: vi.fn(),
          onRoutingOverrideChange: onRouting,
          onActiveModelChange: onActiveModel,
        }),
      );
    });
    await flush();

    expect(onRouting).toHaveBeenLastCalledWith(MODEL_3);
    expect(onActiveModel).toHaveBeenLastCalledWith('GPT-4o');
    const callsAfterMount = fetchMock.mock.calls.length;

    window.localStorage.setItem(`void:routing:${USER_ID}`, MODEL_2);
    await act(async () => {
      window.dispatchEvent(new StorageEvent('storage', { key: `void:routing:${USER_ID}`, newValue: MODEL_2 }));
      await Promise.resolve();
    });
    await flush();

    expect(onRouting).toHaveBeenLastCalledWith(MODEL_2);
    expect(onActiveModel).toHaveBeenLastCalledWith('Llama 3.3 70B');
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterMount);

    const callsBeforeFocus = fetchMock.mock.calls.length;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await Promise.resolve();
    });
    await flush();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeFocus);
  });

  it('filters non-chat TTS models like Orpheus from connected chat selector options', () => {
    const filtered = filterConnectedChatModels(
      [
        { id: 'conn-groq', provider_id: 'groq', display_name: 'Groq', status: 'connected', enabled: true },
      ],
      [
        {
          id: 'm-chat',
          connection_id: 'conn-groq',
          model_id: 'openai/gpt-oss-120b',
          display_name: 'openai/gpt-oss-120b',
          capabilities: { text: true, streaming: true },
          enabled: true,
        },
        {
          id: 'm-tts',
          connection_id: 'conn-groq',
          model_id: 'canopylabs/orpheus-v1-english',
          display_name: 'canopylabs/orpheus-v1-english',
          capabilities: { text: true, streaming: true },
          enabled: true,
        },
      ],
    );

    expect(filtered.map(item => item.model_id)).toEqual(['openai/gpt-oss-120b']);
  });
});
