'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Info,
  Network,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  defaultExecutionConfig,
  executionWithPrimary,
  type ExecutionConfig,
  type ExecutionMode,
  type ExecutionRole,
} from '@void/shared/execution-config.mjs';
import { supabase } from '@/lib/supabase';
import { popupPosition, popupViewport, type PopupAnchor, type PopupViewport } from '@/lib/ui/popup';
import ProviderLogo from './ProviderLogo';

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'max';

export interface ComposerModelSelectorProps {
  reasoningEffort: ReasoningEffort;
  onReasoningEffortChange: (effort: ReasoningEffort) => void;
  onRoutingOverrideChange?: (modelId: string | undefined) => void;
  onActiveModelChange?: (displayName: string) => void;
  onOpenSettings?: (tab?: 'general' | 'models' | 'display' | 'account') => void;
  disabled?: boolean;
}

export interface SelectorConnection {
  id: string;
  provider_id: string;
  display_name: string;
  status: string;
  enabled: boolean;
  capability_usage?: { chat?: boolean; [key: string]: boolean | undefined };
  base_url?: string | null;
}

export interface SelectorModel {
  id: string;
  connection_id: string;
  provider_id?: string;
  model_id: string;
  display_name: string;
  capabilities?: {
    text?: boolean;
    streaming?: boolean;
    [key: string]: boolean | undefined;
  };
  enabled: boolean;
  priority?: number;
}

export interface ConnectedChatModel extends SelectorModel {
  connection: SelectorConnection;
}

export interface EffortOption {
  value: ReasoningEffort;
  label: string;
}

export const THINKING_EFFORT_OPTIONS: ReadonlyArray<EffortOption> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'max', label: 'Max' },
];

export type EffortSubmenuPlacement =
  | { layout: 'inline' }
  | { layout: 'floating'; side: 'left' | 'right'; top: number; left: number; width: number; maxHeight: number };

const MOBILE_BREAKPOINT = 640;
const MAIN_POPOVER_WIDTH = 264;
const EFFORT_ONLY_WIDTH = 168;
const SUBMENU_WIDTH = 164;
const SUBMENU_MIN_WIDTH = 148;
const SUBMENU_DEFAULT_HEIGHT = 172;
const THINKING_TOOLTIP =
  'Controls reasoning depth and verification effort before generating the final answer.';

export function formatEffortLabel(effort: ReasoningEffort): string {
  if (effort === 'low') return 'Low';
  if (effort === 'high') return 'High';
  if (effort === 'max') return 'Max';
  return 'Medium';
}

export function resolveExecutionMode(config?: ExecutionConfig | null): ExecutionMode {
  if (config?.executionMode === 'swarm') return 'swarm';
  if (config?.executionMode === 'single') return 'single';
  return 'sequential';
}

const NON_CHAT_MODEL_ID =
  /(?:^|[\/_-])(?:embed|embedding|rerank|moderation|guard|nemoguard|safety|whisper|tts|orpheus|playai|kokoro|stt|asr|transcri|canary|calibration|ising|detector|deplot|parse|reward|evaluator|classifier|clip|ocr)(?:[\/_-]|$)|(?:bge|e5|gte)-/i;

export function filterConnectedChatModels(
  providers: ReadonlyArray<SelectorConnection>,
  models: ReadonlyArray<SelectorModel>,
): ConnectedChatModel[] {
  const byId = new Map<string, SelectorConnection>();
  for (const conn of providers) {
    if (conn.enabled && conn.status === 'connected' && conn.capability_usage?.chat !== false) {
      byId.set(conn.id, conn);
    }
  }
  const result: ConnectedChatModel[] = [];
  for (const model of models) {
    if (!model.enabled || !model.capabilities?.text || !model.capabilities?.streaming) continue;
    if (NON_CHAT_MODEL_ID.test(model.model_id)) continue;
    const connection = byId.get(model.connection_id);
    if (!connection) continue;
    result.push({ ...model, connection });
  }
  return result;
}

export function resolveActiveChatModel(
  connectedModels: ReadonlyArray<ConnectedChatModel>,
  routingOverrideId?: string | null,
  executionPrimaryModelId?: string | null,
): ConnectedChatModel | null {
  if (!connectedModels.length) return null;
  if (routingOverrideId) {
    const overridden = connectedModels.find(model => model.id === routingOverrideId);
    if (overridden) return overridden;
  }
  if (executionPrimaryModelId) {
    const primary = connectedModels.find(model => model.id === executionPrimaryModelId);
    if (primary) return primary;
  }
  return connectedModels[0] ?? null;
}

export function formatModelTag(
  modelId: string,
  connectionName: string,
  executionMode: ExecutionMode,
  roles: ReadonlyArray<ExecutionRole> = [],
): string {
  if (executionMode === 'sequential') {
    const assigned = roles.filter(role => role.modelId === modelId);
    if (assigned.length === 1) return assigned[0].name;
    if (assigned.length > 1) return `${assigned[0].name} +${assigned.length - 1}`;
  }
  return connectionName;
}

export function computeEffortSubmenuPlacement(
  mainRect: PopupAnchor,
  activeRowRect: { top: number; bottom: number },
  viewport: PopupViewport,
  submenuWidth = SUBMENU_WIDTH,
  submenuHeight = SUBMENU_DEFAULT_HEIGHT,
): EffortSubmenuPlacement {
  if (viewport.width < MOBILE_BREAKPOINT) return { layout: 'inline' };
  const margin = 12;
  const gap = 8;
  const leftEdge = viewport.left + margin;
  const rightEdge = viewport.left + viewport.width - margin;
  const topEdge = viewport.top + margin;
  const bottomEdge = viewport.top + viewport.height - margin;

  const spaceRight = rightEdge - (mainRect.right + gap);
  const spaceLeft = mainRect.left - gap - leftEdge;

  let side: 'right' | 'left';
  let availableWidth: number;
  if (spaceRight >= submenuWidth) {
    side = 'right';
    availableWidth = spaceRight;
  } else if (spaceLeft >= submenuWidth) {
    side = 'left';
    availableWidth = spaceLeft;
  } else if (Math.max(spaceRight, spaceLeft) >= SUBMENU_MIN_WIDTH) {
    side = spaceRight >= spaceLeft ? 'right' : 'left';
    availableWidth = Math.max(spaceRight, spaceLeft);
  } else {
    return { layout: 'inline' };
  }

  const width = Math.min(submenuWidth, availableWidth);
  const rawLeft = side === 'right' ? mainRect.right + gap : mainRect.left - gap - width;
  const left = Math.max(leftEdge, Math.min(rawLeft, rightEdge - width));
  const maxHeight = Math.max(120, bottomEdge - topEdge);
  const effectiveHeight = Math.min(submenuHeight, maxHeight);
  const top = Math.max(topEdge, Math.min(activeRowRect.top - 8, bottomEdge - effectiveHeight));

  return { layout: 'floating', side, top, left, width, maxHeight };
}

function readRoutingOverride(userId: string | null): string | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(`void:routing:${userId}`);
  } catch {
    return null;
  }
}

function writeRoutingOverride(userId: string | null, modelId: string): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`void:routing:${userId}`, modelId);
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export default function ComposerModelSelector({
  reasoningEffort,
  onReasoningEffortChange,
  onRoutingOverrideChange,
  onActiveModelChange,
  onOpenSettings,
  disabled = false,
}: ComposerModelSelectorProps) {
  const [userId, setUserId] = useState<string | null>(null);
  const [providers, setProviders] = useState<SelectorConnection[]>([]);
  const [models, setModels] = useState<SelectorModel[]>([]);
  const [execution, setExecution] = useState<ExecutionConfig>(() => defaultExecutionConfig());
  const [routingOverrideId, setRoutingOverrideId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  const [mainStyle, setMainStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  const [submenuPlacement, setSubmenuPlacement] = useState<EffortSubmenuPlacement>({ layout: 'inline' });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const loadSeqRef = useRef(0);
  const userIdRef = useRef<string | null>(null);
  const onRoutingOverrideRef = useRef(onRoutingOverrideChange);
  const onActiveModelRef = useRef(onActiveModelChange);
  const lastNotifiedRef = useRef<{ initialized: boolean; id: string | undefined; name: string | null }>({
    initialized: false,
    id: undefined,
    name: null,
  });

  useEffect(() => {
    onRoutingOverrideRef.current = onRoutingOverrideChange;
    onActiveModelRef.current = onActiveModelChange;
  }, [onRoutingOverrideChange, onActiveModelChange]);

  const idPrefix = useId();
  const popoverId = `${idPrefix}-popover`;
  const submenuId = `${idPrefix}-effort-submenu`;
  const reduced = useReducedMotion();

  const connectedModels = useMemo(() => filterConnectedChatModels(providers, models), [providers, models]);
  const executionMode = resolveExecutionMode(execution);
  const showModelSelector = connectedModels.length > 0 && (executionMode === 'single' || executionMode === 'sequential');
  const activeModel = useMemo(
    () => resolveActiveChatModel(connectedModels, routingOverrideId, execution.primaryModelId),
    [connectedModels, routingOverrideId, execution.primaryModelId],
  );
  const expanded = open && !disabled;

  const clearHoverCloseTimer = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClose = useCallback(() => {
    clearHoverCloseTimer();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setSubmenuOpen(false);
    }, 180);
  }, [clearHoverCloseTimer]);

  const load = useCallback(async (manual = false) => {
    const seq = ++loadSeqRef.current;
    if (manual) setRefreshing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (seq !== loadSeqRef.current) return;
      const token = session?.access_token;
      const currentUserId = session?.user?.id ?? null;
      userIdRef.current = currentUserId;
      setUserId(currentUserId);
      setRoutingOverrideId(readRoutingOverride(currentUserId));

      if (!token) {
        setProviders([]);
        setModels([]);
        setExecution(defaultExecutionConfig());
        setLoaded(true);
        return;
      }

      const headers = { 'x-void-user-token': token };
      const [providersRes, executionRes] = await Promise.all([
        fetch('/api/ai/providers', { headers, cache: 'no-store' }),
        fetch('/api/ai/execution', { headers, cache: 'no-store' }),
      ]);
      if (seq !== loadSeqRef.current) return;

      if (providersRes.ok) {
        const providerPayload = await providersRes.json().catch(() => null);
        if (seq !== loadSeqRef.current) return;
        if (providerPayload && typeof providerPayload === 'object') {
          setProviders(Array.isArray(providerPayload.providers) ? providerPayload.providers : []);
          setModels(Array.isArray(providerPayload.models) ? providerPayload.models : []);
        }
      }

      if (executionRes.ok) {
        const executionPayload = await executionRes.json().catch(() => null);
        if (seq !== loadSeqRef.current) return;
        if (executionPayload?.config) {
          setExecution(executionPayload.config);
        }
      }

      setRoutingOverrideId(readRoutingOverride(currentUserId));
      setLoaded(true);
    } catch {
      if (seq === loadSeqRef.current) setLoaded(true);
    } finally {
      if (seq === loadSeqRef.current) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load(false);
    });
    const onProvidersUpdated = () => void load(false);
    const onFocus = () => void load(false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('void:routing:')) {
        setRoutingOverrideId(readRoutingOverride(userIdRef.current));
        void load(false);
      }
    };

    window.addEventListener('providersUpdated', onProvidersUpdated);
    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('providersUpdated', onProvidersUpdated);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
      clearHoverCloseTimer();
    };
  }, [load, clearHoverCloseTimer]);

  useEffect(() => {
    if (!loaded) return;
    const nextId = activeModel?.id;
    const nextName = activeModel?.display_name ?? null;
    const prev = lastNotifiedRef.current;

    if (!prev.initialized || prev.id !== nextId) {
      onRoutingOverrideRef.current?.(nextId);
    }
    if (nextName && (!prev.initialized || prev.name !== nextName)) {
      onActiveModelRef.current?.(nextName);
    } else if (!nextName && prev.name !== null) {
      onActiveModelRef.current?.('Auto');
    }

    lastNotifiedRef.current = { initialized: true, id: nextId, name: nextName };
  }, [loaded, activeModel]);

  useEffect(() => {
    if (!disabled) return;
    queueMicrotask(() => {
      setOpen(false);
      setSubmenuOpen(false);
      clearHoverCloseTimer();
    });
  }, [disabled, clearHoverCloseTimer]);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      clearHoverCloseTimer();
      setOpen(false);
      setSubmenuOpen(false);
      if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    },
    [clearHoverCloseTimer],
  );

  const updatePositions = useCallback(() => {
    if (!triggerRef.current || typeof window === 'undefined') return;
    setPortalHost(triggerRef.current.closest('dialog') ?? document.body);
    const anchor = triggerRef.current.getBoundingClientRect();
    const viewport = popupViewport();
    const desiredWidth = showModelSelector ? MAIN_POPOVER_WIDTH : EFFORT_ONLY_WIDTH;
    const align: 'start' | 'end' =
      anchor.left > viewport.left + viewport.width / 2 &&
      anchor.left + desiredWidth > viewport.left + viewport.width - 12
        ? 'end'
        : 'start';
    const naturalHeight = Math.min(440, (mainRef.current?.scrollHeight || (showModelSelector ? 300 : 180)) + 2);
    const mainPos = popupPosition(anchor, viewport, naturalHeight, desiredWidth, align);

    setMainStyle({ ...mainPos, visibility: 'visible' });

    if (showModelSelector && submenuOpen && mainRef.current && activeRowRef.current) {
      const mainRect = mainRef.current.getBoundingClientRect();
      const rowRect = activeRowRef.current.getBoundingClientRect();
      const measuredSubHeight = submenuRef.current?.scrollHeight || SUBMENU_DEFAULT_HEIGHT;
      setSubmenuPlacement(computeEffortSubmenuPlacement(mainRect, rowRect, viewport, SUBMENU_WIDTH, measuredSubHeight));
    } else if (viewport.width < MOBILE_BREAKPOINT) {
      setSubmenuPlacement({ layout: 'inline' });
    }
  }, [showModelSelector, submenuOpen]);

  useLayoutEffect(() => {
    if (expanded) updatePositions();
  }, [expanded, submenuOpen, connectedModels.length, showModelSelector, updatePositions]);

  useEffect(() => {
    if (!expanded) return;
    const dismissIfOutside = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        mainRef.current?.contains(target) ||
        submenuRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu(false);
    };
    const reposition = () => updatePositions();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(reposition) : null;
    if (observer) {
      if (triggerRef.current) observer.observe(triggerRef.current);
      if (mainRef.current) observer.observe(mainRef.current);
      if (submenuRef.current) observer.observe(submenuRef.current);
    }

    const dialog = triggerRef.current?.closest('dialog');
    const onDialogClose = () => closeMenu(false);
    document.addEventListener('pointerdown', dismissIfOutside);
    document.addEventListener('focusin', dismissIfOutside);
    dialog?.addEventListener('close', onDialogClose);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition);
    window.visualViewport?.addEventListener('scroll', reposition);

    return () => {
      observer?.disconnect();
      document.removeEventListener('pointerdown', dismissIfOutside);
      document.removeEventListener('focusin', dismissIfOutside);
      dialog?.removeEventListener('close', onDialogClose);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition);
      window.visualViewport?.removeEventListener('scroll', reposition);
    };
  }, [expanded, submenuOpen, submenuPlacement.layout, closeMenu, updatePositions]);

  const handleSelectModel = useCallback(
    async (model: ConnectedChatModel) => {
      const nextConfig = executionWithPrimary(execution, model.id) ?? defaultExecutionConfig(model.id);
      setRoutingOverrideId(model.id);
      setExecution(nextConfig);
      writeRoutingOverride(userId, model.id);
      lastNotifiedRef.current = { initialized: true, id: model.id, name: model.display_name };
      onRoutingOverrideRef.current?.(model.id);
      onActiveModelRef.current?.(model.display_name);
      closeMenu(true);

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const token = session?.access_token;
        if (token) {
          const response = await fetch('/api/ai/execution', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'x-void-user-token': token,
            },
            body: JSON.stringify({ config: nextConfig }),
          });
          if (response.ok) {
            const payload = await response.json().catch(() => null);
            if (payload?.config) setExecution(payload.config);
          }
        }
      } catch {
        // Local routing override remains persisted on failure.
      } finally {
        window.dispatchEvent(new CustomEvent('providersUpdated'));
      }
    },
    [execution, userId, closeMenu],
  );

  const handleSelectEffort = useCallback(
    (effort: ReasoningEffort) => {
      onReasoningEffortChange(effort);
      closeMenu(true);
    },
    [onReasoningEffortChange, closeMenu],
  );

  const handleOpenSettings = useCallback(() => {
    closeMenu(false);
    onOpenSettings?.('models');
  }, [closeMenu, onOpenSettings]);

  const handlePopoverKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        return;
      }
      if (event.key === 'Tab') {
        closeMenu(false);
      }
    },
    [closeMenu],
  );

  const effortLabel = formatEffortLabel(reasoningEffort);
  const transition = { duration: reduced ? 0 : 0.12 };

  const renderEffortOptions = () => (
    <div className="space-y-0.5" role="radiogroup" aria-label="Thinking effort">
      {THINKING_EFFORT_OPTIONS.map(option => {
        const selected = reasoningEffort === option.value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => handleSelectEffort(option.value)}
            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
              selected
                ? 'bg-black/[0.06] font-medium text-neutral-950 dark:bg-white/[0.09] dark:text-white'
                : 'font-normal text-neutral-700 hover:bg-black/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.06]'
            }`}
          >
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {selected ? (
              <Check size={13} aria-hidden="true" className="shrink-0 text-neutral-900 dark:text-white" />
            ) : (
              <span aria-hidden="true" className="w-[13px] shrink-0" />
            )}
          </button>
        );
      })}
    </div>
  );

  const renderEffortHeader = (badge?: string) => (
    <div className="mb-1 flex items-center justify-between gap-1.5 px-2 pt-0.5">
      <div className="flex items-center gap-1">
        <span className="text-[11px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Thinking effort
        </span>
        <span
          title={THINKING_TOOLTIP}
          aria-label={THINKING_TOOLTIP}
          className="inline-flex items-center text-neutral-400 hover:text-neutral-600 dark:text-neutral-500 dark:hover:text-neutral-300"
        >
          <Info size={11} aria-hidden="true" />
        </span>
      </div>
      {badge && (
        <span className="text-[10px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
          {badge}
        </span>
      )}
    </div>
  );

  const renderSettingsFooter = (label: string) =>
    onOpenSettings ? (
      <div className="mt-1 border-t border-black/[0.07] pt-1 dark:border-white/[0.08]">
        <button
          type="button"
          onClick={handleOpenSettings}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-neutral-600 transition-colors hover:bg-black/[0.04] hover:text-neutral-950 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <SlidersHorizontal size={12} aria-hidden="true" className="shrink-0 opacity-70" />
            <span className="truncate">{label}</span>
          </span>
          <ChevronRight size={12} aria-hidden="true" className="shrink-0 opacity-60" />
        </button>
      </div>
    ) : null;

  return (
    <div className="relative min-w-0 shrink">
      {showModelSelector && activeModel ? (
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={expanded}
          aria-controls={expanded ? popoverId : undefined}
          aria-label={`Model ${activeModel.display_name}, Thinking effort ${effortLabel}`}
          title={`${activeModel.display_name} · ${effortLabel}`}
          onClick={() => {
            if (expanded) closeMenu(false);
            else {
              setPortalHost(triggerRef.current?.closest('dialog') ?? document.body);
              setOpen(true);
            }
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && expanded) {
              event.preventDefault();
              event.stopPropagation();
              closeMenu(true);
            }
          }}
          className={`inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
            expanded
              ? 'border-black/25 bg-black/[0.06] text-neutral-950 dark:border-white/25 dark:bg-white/[0.1] dark:text-white'
              : 'border-black/10 bg-transparent text-neutral-800 hover:border-black/20 hover:bg-black/[0.04] dark:border-white/12 dark:bg-transparent dark:text-neutral-200 dark:hover:border-white/22 dark:hover:bg-white/[0.06]'
          } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/60 disabled:cursor-not-allowed disabled:opacity-45`}
        >
          <ProviderLogo
            providerId={activeModel.connection.provider_id}
            modelId={activeModel.model_id}
            name={activeModel.display_name}
            connectionName={activeModel.connection.display_name}
            baseUrl={activeModel.connection.base_url}
            size={13}
            tone="auto"
          />
          <span className="min-w-0 max-w-[145px] truncate font-medium sm:max-w-[190px]">
            {activeModel.display_name}
          </span>
          {' '}
          <span className="shrink-0 text-[11px] font-normal text-neutral-500 dark:text-neutral-400">
            {effortLabel}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 opacity-60 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={expanded}
          aria-controls={expanded ? popoverId : undefined}
          aria-label={
            executionMode === 'swarm'
              ? `Swarm mode, Thinking effort ${effortLabel}`
              : `Thinking effort ${effortLabel}`
          }
          title={executionMode === 'swarm' ? `Swarm · ${effortLabel}` : `Thinking effort · ${effortLabel}`}
          onClick={() => {
            if (expanded) closeMenu(false);
            else {
              setPortalHost(triggerRef.current?.closest('dialog') ?? document.body);
              setOpen(true);
            }
          }}
          onKeyDown={event => {
            if (event.key === 'Escape' && expanded) {
              event.preventDefault();
              event.stopPropagation();
              closeMenu(true);
            }
          }}
          className={`inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
            expanded
              ? 'border-black/25 bg-black/[0.06] text-neutral-950 dark:border-white/25 dark:bg-white/[0.1] dark:text-white'
              : 'border-black/10 bg-transparent text-neutral-800 hover:border-black/20 hover:bg-black/[0.04] dark:border-white/12 dark:bg-transparent dark:text-neutral-200 dark:hover:border-white/22 dark:hover:bg-white/[0.06]'
          } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500/60 disabled:cursor-not-allowed disabled:opacity-45`}
        >
          {executionMode === 'swarm' ? (
            <>
              <Network size={13} aria-hidden="true" className="shrink-0 opacity-75" />
              <span className="truncate font-medium">Swarm</span>
              {' '}
              <span className="shrink-0 text-[11px] font-normal text-neutral-500 dark:text-neutral-400">
                {effortLabel}
              </span>
            </>
          ) : (
            <>
              <SlidersHorizontal size={13} aria-hidden="true" className="shrink-0 opacity-70" />
              <span className="truncate font-medium">Thinking effort</span>
              {' '}
              <span className="shrink-0 text-[11px] font-normal text-neutral-500 dark:text-neutral-400">
                {effortLabel}
              </span>
            </>
          )}
          <ChevronDown
            aria-hidden="true"
            className={`h-3 w-3 shrink-0 opacity-60 transition-transform motion-reduce:transition-none ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      )}

      {portalHost &&
        createPortal(
          <>
            <AnimatePresence>
              {expanded && (
                <motion.div
                  key="composer-model-main"
                  ref={mainRef}
                  id={popoverId}
                  role="dialog"
                  aria-label={showModelSelector ? 'Model and thinking effort' : 'Thinking effort'}
                  initial={reduced ? false : { opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, pointerEvents: 'none' }}
                  transition={transition}
                  style={mainStyle}
                  onKeyDown={handlePopoverKeyDown}
                  className="void-menu-solid fixed z-[10000] overflow-hidden rounded-[14px] border border-[#e4e4e7] bg-white p-1.5 text-[#18181b] shadow-[0_10px_28px_rgba(0,0,0,0.14)] dark:border-white/[0.11] dark:bg-[#18181a] dark:text-[#f4f4f5] dark:shadow-[0_12px_30px_rgba(0,0,0,0.48)]"
                >
                  {showModelSelector && activeModel ? (
                    <div className="flex flex-col">
                      <div className="mb-1 flex items-center justify-between gap-2 px-2.5 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                            Model
                          </span>
                          <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                            {executionMode === 'single' ? 'Single' : 'Sequential'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void load(true)}
                          disabled={refreshing}
                          aria-label="Refresh connected models"
                          title="Refresh connected models"
                          className="inline-flex size-6 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-black/[0.05] hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/[0.07] dark:hover:text-white disabled:opacity-50"
                        >
                          <RefreshCw size={12} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
                        </button>
                      </div>

                      <button
                        ref={activeRowRef}
                        type="button"
                        aria-expanded={submenuOpen}
                        aria-controls={submenuOpen ? submenuId : undefined}
                        onMouseEnter={() => {
                          clearHoverCloseTimer();
                          if (typeof window !== 'undefined' && window.innerWidth >= MOBILE_BREAKPOINT) {
                            setSubmenuOpen(true);
                          }
                        }}
                        onMouseLeave={() => {
                          if (typeof window !== 'undefined' && window.innerWidth >= MOBILE_BREAKPOINT) {
                            scheduleHoverClose();
                          }
                        }}
                        onClick={() => {
                          clearHoverCloseTimer();
                          setSubmenuOpen(prev => !prev);
                        }}
                        onKeyDown={event => {
                          if (event.key === 'ArrowRight') {
                            event.preventDefault();
                            clearHoverCloseTimer();
                            setSubmenuOpen(true);
                          } else if (event.key === 'ArrowLeft' && submenuOpen) {
                            event.preventDefault();
                            setSubmenuOpen(false);
                          }
                        }}
                        className="flex w-full items-center gap-2 rounded-xl border border-black/[0.08] bg-black/[0.035] px-2 py-1.5 text-left transition-colors hover:bg-black/[0.06] dark:border-white/[0.09] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
                      >
                        <ProviderLogo
                          providerId={activeModel.connection.provider_id}
                          modelId={activeModel.model_id}
                          name={activeModel.display_name}
                          connectionName={activeModel.connection.display_name}
                          baseUrl={activeModel.connection.base_url}
                          size={14}
                          tone="auto"
                        />
                        <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                          <span className="min-w-0 truncate text-xs font-medium text-neutral-950 dark:text-white">
                            {activeModel.display_name}
                          </span>
                          {' '}
                          <span className="shrink-0 text-[11px] font-normal text-neutral-500 dark:text-neutral-400">
                            {effortLabel}
                          </span>
                        </span>
                        <span
                          title={THINKING_TOOLTIP}
                          aria-label={THINKING_TOOLTIP}
                          className="inline-flex shrink-0 text-neutral-400 dark:text-neutral-500"
                        >
                          <Info size={12} aria-hidden="true" />
                        </span>
                        <ChevronRight
                          size={13}
                          aria-hidden="true"
                          className={`shrink-0 text-neutral-500 transition-transform motion-reduce:transition-none dark:text-neutral-400 ${
                            submenuOpen && submenuPlacement.layout === 'inline' ? 'rotate-90' : ''
                          }`}
                        />
                      </button>

                      {submenuOpen && submenuPlacement.layout === 'inline' && (
                        <div
                          id={submenuId}
                          role="region"
                          aria-label="Thinking effort"
                          className="mt-1.5 rounded-xl border border-[#e4e4e7] bg-[#fafafa] p-1.5 dark:border-white/[0.09] dark:bg-[#202023]"
                        >
                          {renderEffortHeader()}
                          {renderEffortOptions()}
                        </div>
                      )}

                      <div className="px-2 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                        Connected models
                      </div>

                      <div className="max-h-[220px] space-y-0.5 overflow-y-auto">
                        {connectedModels.map(model => {
                          const isSelected = model.id === activeModel.id;
                          const tag = formatModelTag(
                            model.id,
                            model.connection.display_name,
                            executionMode,
                            execution.roles,
                          );
                          return (
                            <button
                              key={model.id}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => void handleSelectModel(model)}
                              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                                isSelected
                                  ? 'bg-black/[0.06] text-neutral-950 dark:bg-white/[0.09] dark:text-white'
                                  : 'text-neutral-700 hover:bg-black/[0.04] dark:text-neutral-300 dark:hover:bg-white/[0.06]'
                              }`}
                            >
                              <ProviderLogo
                                providerId={model.connection.provider_id}
                                modelId={model.model_id}
                                name={model.display_name}
                                connectionName={model.connection.display_name}
                                baseUrl={model.connection.base_url}
                                size={13}
                                tone="auto"
                              />
                              <span className="min-w-0 flex-1 truncate font-medium">
                                {model.display_name}
                              </span>
                              <span className="max-w-[76px] shrink-0 truncate text-[10px] font-normal text-neutral-400 dark:text-neutral-500">
                                {tag}
                              </span>
                              {isSelected ? (
                                <Check size={13} aria-hidden="true" className="shrink-0 text-neutral-900 dark:text-white" />
                              ) : (
                                <span aria-hidden="true" className="w-[13px] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {renderSettingsFooter('Manage models & team')}
                    </div>
                  ) : (
                    <div className="flex flex-col">
                      {renderEffortHeader(executionMode === 'swarm' ? 'Swarm' : undefined)}
                      {renderEffortOptions()}
                      {renderSettingsFooter('Manage models')}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence>
              {expanded && showModelSelector && submenuOpen && submenuPlacement.layout === 'floating' && (
                <motion.div
                  key="composer-effort-submenu"
                  ref={submenuRef}
                  id={submenuId}
                  role="dialog"
                  aria-label="Thinking effort"
                  initial={reduced ? false : { opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, pointerEvents: 'none' }}
                  transition={transition}
                  onMouseEnter={clearHoverCloseTimer}
                  onMouseLeave={scheduleHoverClose}
                  onKeyDown={event => {
                    if (event.key === 'ArrowLeft') {
                      event.preventDefault();
                      event.stopPropagation();
                      setSubmenuOpen(false);
                      activeRowRef.current?.focus({ preventScroll: true });
                      return;
                    }
                    handlePopoverKeyDown(event);
                  }}
                  style={{
                    position: 'fixed',
                    top: submenuPlacement.top,
                    left: submenuPlacement.left,
                    width: submenuPlacement.width,
                    maxHeight: submenuPlacement.maxHeight,
                  }}
                  className="void-menu-solid fixed z-[10001] overflow-y-auto rounded-[14px] border border-[#e4e4e7] bg-white p-1.5 text-[#18181b] shadow-[0_10px_28px_rgba(0,0,0,0.14)] dark:border-white/[0.11] dark:bg-[#18181a] dark:text-[#f4f4f5] dark:shadow-[0_12px_30px_rgba(0,0,0,0.48)]"
                >
                  {renderEffortHeader()}
                  {renderEffortOptions()}
                </motion.div>
              )}
            </AnimatePresence>
          </>,
          portalHost,
        )}
    </div>
  );
}
