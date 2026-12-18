'use client';

import { useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronRight, Loader2, Workflow } from 'lucide-react';
import ProviderLogo from './ProviderLogo';

export interface SwarmNodeState {
  id: string;
  label: string;
  kind: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  wave: number;
  model?: string;
  platform?: string;
  toolCalls: number;
  findingCount: number;
  summary?: string;
}

export interface SwarmWaveState {
  wave: number;
  roleIds: string[];
  status: 'pending' | 'running' | 'completed';
}

export interface SwarmState {
  phase: 'planning' | 'running' | 'critique' | 'repair' | 'synthesizing' | 'completed';
  round: number;
  mode: 'sequential' | 'swarm';
  summary?: string;
  waves: SwarmWaveState[];
  nodes: SwarmNodeState[];
}

const PHASE_LABEL: Record<SwarmState['phase'], string> = {
  planning: 'Planning',
  running: 'Working',
  critique: 'Verifying',
  repair: 'Refining',
  synthesizing: 'Synthesizing',
  completed: 'Complete',
};

function StatusGlyph({ status }: { status: SwarmNodeState['status'] }) {
  if (status === 'running') {
    return <Loader2 size={13} strokeWidth={2} className="shrink-0 animate-spin text-neutral-500 motion-reduce:animate-none dark:text-neutral-300" />;
  }
  if (status === 'completed') {
    return <Check size={13} strokeWidth={2} className="shrink-0 text-neutral-500 dark:text-neutral-300" />;
  }
  if (status === 'failed') {
    return <AlertCircle size={13} strokeWidth={1.75} className="shrink-0 text-neutral-500 dark:text-neutral-400" />;
  }
  return <span className="mx-0.5 size-2 shrink-0 rounded-full border border-neutral-400/60 dark:border-neutral-600" />;
}

export default function SwarmActivityPanel({ state, isStreaming }: { state?: SwarmState; isStreaming?: boolean }) {
  const [expanded, setExpanded] = useState(Boolean(isStreaming));

  if (!state || !state.nodes.length) return null;

  const completedCount = state.nodes.filter(n => n.status === 'completed').length;
  const failedCount = state.nodes.filter(n => n.status === 'failed').length;
  const active = Boolean(isStreaming && state.phase !== 'completed');

  return (
    <div className="mb-3 overflow-hidden rounded-2xl border border-gray-200/80 bg-gray-50/60 text-xs dark:border-white/[.07] dark:bg-white/[.02]">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        className="flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors hover:bg-gray-100/70 dark:hover:bg-white/[.03]"
      >
        <div className="flex min-w-0 items-center gap-2">
          {active ? (
            <Workflow size={13} strokeWidth={1.75} className="shrink-0 text-neutral-500 dark:text-neutral-400" />
          ) : failedCount > 0 || state.phase !== 'completed' ? (
            <AlertCircle size={13} strokeWidth={1.75} className="shrink-0 text-neutral-500 dark:text-neutral-400" />
          ) : (
            <Check size={13} strokeWidth={2} className="shrink-0 text-neutral-500 dark:text-neutral-300" />
          )}
          <span className="font-medium text-gray-900 dark:text-neutral-100">Swarm</span>
          <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
            · {PHASE_LABEL[state.phase]} · {completedCount}/{state.nodes.length}
          </span>
          {state.round > 1 && (
            <span className="rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] text-neutral-500 dark:border-white/10 dark:text-neutral-400">
              R{state.round}
            </span>
          )}
        </div>
        {expanded ? <ChevronDown size={13} className="shrink-0 text-neutral-400" /> : <ChevronRight size={13} className="shrink-0 text-neutral-400" />}
      </button>

      {expanded && (
        <div className="grid gap-1.5 border-t border-gray-200/80 px-3 py-2.5 dark:border-white/[.06] sm:grid-cols-2">
          {state.nodes.map(node => (
            <div
              key={node.id}
              title={node.model ? `${node.label} · ${node.model}` : node.label}
              className="flex items-center justify-between gap-2 rounded-xl border border-gray-200/70 bg-white/90 px-2.5 py-2 dark:border-white/[.06] dark:bg-[#171717]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <StatusGlyph status={node.status} />
                <span className="truncate font-medium text-gray-900 dark:text-neutral-100">{node.label}</span>
              </div>
              {node.platform && (
                <span className="inline-flex shrink-0 invert dark:invert-0">
                  <ProviderLogo providerId={node.platform} name={node.model || node.platform} size={14} />
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
