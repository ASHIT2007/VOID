'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle, Brain, Check, ChevronDown, FileText, Image as ImageIcon, Loader2,
  Plug, ShieldCheck, Sliders, Square, Terminal, Upload, X, Briefcase,
} from 'lucide-react';
import { openWorkspace } from '@/lib/workspace/device-store';

export const AUTOMATIC_CLIENT_TOOLS = new Set([
  'generate_document',
  'generate_presentation',
  'generate_spreadsheet',
  'generate_pdf',
  'file_write',
  'memory_get',
  'memory_list',
  'usage_tracker',
]);

export type ClientToolApprovalStatus = 'pending' | 'busy' | 'approved' | 'declined' | 'error' | 'expired';

export interface ClientToolApproval {
  requestId: string;
  name: string;
  args: Record<string, unknown>;
  expiresAt: number;
  status: ClientToolApprovalStatus;
  error?: string;
}

export function mergeClientToolApproval(
  current: ClientToolApproval[],
  event: Record<string, unknown>,
): ClientToolApproval[] {
  if (
    event.type !== 'client_tool'
    || typeof event.requestId !== 'string'
    || typeof event.name !== 'string'
    || !event.args
    || typeof event.args !== 'object'
    || AUTOMATIC_CLIENT_TOOLS.has(event.name)
  ) {
    return current;
  }
  if (current.some(item => item.requestId === event.requestId)) return current;
  return [
    ...current,
    {
      requestId: event.requestId,
      name: event.name,
      args: event.args as Record<string, unknown>,
      expiresAt: typeof event.expiresAt === 'number' ? event.expiresAt : Date.now() + 120_000,
      status: 'pending',
    },
  ];
}

export function updateApprovalState(
  current: ClientToolApproval[] | undefined,
  requestId: string,
  status: ClientToolApprovalStatus,
  error?: string,
): ClientToolApproval[] | undefined {
  if (!current?.length || !current.some(item => item.requestId === requestId)) return current;
  return current.map(item => item.requestId === requestId ? { ...item, status, ...(error ? { error } : {}) } : item);
}

interface ApprovalMeta {
  icon: typeof Terminal;
  title: string;
  subtitle: string;
  approveLabel: string;
  busyLabel: string;
  workspaceTab: 'Files' | 'Media' | 'Notes' | 'Memory';
  detailLabel: string;
  detailText: string;
  isCode: boolean;
}

function humanizeToolName(raw: string): string {
  return raw
    .replace(/^[a-z]+_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, ch => ch.toUpperCase())
    .trim() || 'Action';
}

function summarizeArgs(args: Record<string, unknown>): string {
  const priorityKeys = ['to', 'recipient', 'subject', 'title', 'summary', 'query', 'repo', 'repository', 'channel', 'path', 'id'];
  for (const key of priorityKeys) {
    const val = args[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim().length > 72 ? `${val.trim().slice(0, 72)}…` : val.trim();
    }
  }
  const keys = Object.keys(args).filter(k => args[k] !== undefined && args[k] !== null && args[k] !== '');
  if (!keys.length) return 'No extra parameters';
  return `${keys.length} parameter${keys.length === 1 ? '' : 's'} ready`;
}

function approvalMeta(approval: ClientToolApproval): ApprovalMeta {
  const { name, args } = approval;
  if (name === 'external_action_approve') {
    const source = String(args.source || 'External');
    const sourceLabel = source.replace(/_/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
    const toolName = String(args.toolName || 'write action');
    const nested = (args.args && typeof args.args === 'object' ? args.args : {}) as Record<string, unknown>;
    return {
      icon: Plug,
      title: `${sourceLabel} · ${humanizeToolName(toolName)}`,
      subtitle: summarizeArgs(nested),
      approveLabel: 'Approve',
      busyLabel: 'Authorizing…',
      workspaceTab: 'Files',
      detailLabel: 'Parameters',
      detailText: JSON.stringify(nested, null, 2),
      isCode: true,
    };
  }
  if (name === 'code_execution') {
    const lang = String(args.language || 'python');
    const code = String(args.code || '');
    const lineCount = code.trim() ? code.trim().split(/\r?\n/).length : 0;
    return {
      icon: Terminal,
      title: `Allow ${lang} sandbox`,
      subtitle: `${lineCount} ${lineCount === 1 ? 'line' : 'lines'} · local device execution`,
      approveLabel: 'Approve',
      busyLabel: 'Authorizing…',
      workspaceTab: 'Files',
      detailLabel: 'Inspect snippet',
      detailText: code,
      isCode: true,
    };
  }
  if (name === 'provider_router') {
    return {
      icon: Sliders,
      title: 'Switch model preference',
      subtitle: `Use ${String(args.modelId || 'selected model')} for next turn`,
      approveLabel: 'Approve',
      busyLabel: 'Saving…',
      workspaceTab: 'Files',
      detailLabel: 'Model ID',
      detailText: String(args.modelId || ''),
      isCode: false,
    };
  }
  if (name.startsWith('memory_')) {
    const isDelete = name === 'memory_delete';
    const key = String(args.key || 'entry');
    return {
      icon: Brain,
      title: isDelete ? 'Remove saved memory' : 'Save to memory',
      subtitle: key,
      approveLabel: 'Approve',
      busyLabel: 'Updating…',
      workspaceTab: 'Memory',
      detailLabel: 'Value',
      detailText: [args.key, args.value].filter(Boolean).map(String).join(': '),
      isCode: false,
    };
  }
  if (name === 'generate_image' || name === 'edit_image') {
    const prompt = String(args.prompt || '').trim();
    return {
      icon: ImageIcon,
      title: name === 'edit_image' ? 'Edit image in Media' : 'Generate image in Media',
      subtitle: prompt ? (prompt.length > 76 ? `${prompt.slice(0, 76)}…` : prompt) : 'Choose a source image to continue.',
      approveLabel: 'Approve',
      busyLabel: 'Starting…',
      workspaceTab: 'Media',
      detailLabel: 'Prompt',
      detailText: prompt,
      isCode: false,
    };
  }
  if (name === 'file_read') {
    return {
      icon: FileText,
      title: 'Grant file access',
      subtitle: args.filename ? String(args.filename) : 'Select a local file to share with this turn',
      approveLabel: 'Approve',
      busyLabel: 'Reading…',
      workspaceTab: 'Files',
      detailLabel: '',
      detailText: '',
      isCode: false,
    };
  }
  return {
    icon: ShieldCheck,
    title: `Allow ${name.replace(/_/g, ' ')}`,
    subtitle: 'Local workspace permission requested',
    approveLabel: 'Approve',
    busyLabel: 'Authorizing…',
    workspaceTab: 'Files',
    detailLabel: 'Parameters',
    detailText: JSON.stringify(args, null, 2),
    isCode: true,
  };
}

function dispatchDecision(
  requestId: string,
  decision: 'approve' | 'decline' | 'abort',
  file?: File | null,
) {
  window.dispatchEvent(new CustomEvent('void:client-tool-decision', {
    detail: { requestId, decision, file: file ?? null },
  }));
}

export default function ChatApprovalCard({ approvals }: { approvals?: ClientToolApproval[] }) {
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!approvals?.length) return null;

  const resolved = approvals.filter(
    item => item.status === 'approved' || item.status === 'declined' || item.status === 'expired',
  );
  const active = approvals.filter(
    item => item.status !== 'approved' && item.status !== 'declined' && item.status !== 'expired',
  );

  return (
    <>
      {resolved.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {resolved.map((approval) => {
            const meta = approvalMeta(approval);
            const isApproved = approval.status === 'approved';
            return (
              <div
                key={approval.requestId}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-gray-200/80 bg-gray-50/70 px-2.5 py-1 text-[11px] text-gray-600 dark:border-white/[.08] dark:bg-white/[.03] dark:text-neutral-300"
              >
                {isApproved ? (
                  <Check size={12} strokeWidth={2.2} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <X size={12} strokeWidth={2} className="shrink-0 text-neutral-400" />
                )}
                <span className="truncate font-medium">
                  {isApproved ? 'Approved' : approval.status === 'expired' ? 'Expired' : 'Declined'} · {meta.title}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {mounted && active.length > 0 && createPortal(
        <div
          aria-live="polite"
          className="pointer-events-none fixed bottom-24 right-4 z-[85] flex w-[min(22.5rem,calc(100vw-2rem))] flex-col gap-2 sm:bottom-28 sm:right-6"
        >
          <AnimatePresence initial={false}>
            {active.map((approval) => {
              const meta = approvalMeta(approval);
              const Icon = meta.icon;
              const needsFilePicker = approval.name === 'file_read'
                || (approval.name === 'edit_image' && !approval.args.sourceImage);
              const pickedFile = files[approval.requestId] ?? null;
              const isBusy = approval.status === 'busy';
              const isExpanded = Boolean(expanded[approval.requestId]);
              const hasDetail = Boolean(meta.detailText.trim() && meta.detailText.trim() !== '{}');

              return (
                <motion.section
                  key={approval.requestId}
                  aria-label={meta.title}
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.97 }}
                  transition={{ duration: reducedMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-auto overflow-hidden rounded-2xl border border-black/10 bg-white/95 p-3.5 text-xs text-neutral-900 shadow-2xl ring-1 ring-black/[.04] backdrop-blur-xl dark:border-white/12 dark:bg-[#1a1a1d]/95 dark:text-neutral-100 dark:ring-white/[.04]"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-neutral-100/80 text-neutral-700 dark:border-white/10 dark:bg-white/[.06] dark:text-neutral-200">
                        <Icon size={14} strokeWidth={1.75} />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-neutral-900 dark:text-white">{meta.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-neutral-500 dark:text-neutral-400">{meta.subtitle}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {hasDetail && (
                        <button
                          type="button"
                          onClick={() => setExpanded(prev => ({ ...prev, [approval.requestId]: !prev[approval.requestId] }))}
                          title={isExpanded ? 'Hide details' : meta.detailLabel || 'Show details'}
                          aria-label={isExpanded ? 'Hide details' : meta.detailLabel || 'Show details'}
                          aria-expanded={isExpanded}
                          className="inline-flex size-7 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-black/5 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-white/10 dark:hover:text-neutral-200"
                        >
                          <ChevronDown size={14} className={`transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openWorkspace(meta.workspaceTab)}
                        title="Open Workspace"
                        aria-label="Open Workspace"
                        className="inline-flex size-7 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-black/5 hover:text-neutral-700 dark:text-neutral-500 dark:hover:bg-white/10 dark:hover:text-neutral-200"
                      >
                        <Briefcase size={13} />
                      </button>
                    </div>
                  </div>

                  {hasDetail && isExpanded && (
                    meta.isCode ? (
                      <pre className="mt-2.5 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-black/10 bg-neutral-50 p-2.5 font-mono text-[11px] leading-relaxed text-neutral-800 dark:border-white/[.08] dark:bg-black/40 dark:text-neutral-200">
                        {meta.detailText}
                      </pre>
                    ) : (
                      <p className="mt-2.5 max-h-28 overflow-auto break-words rounded-xl border border-black/10 bg-neutral-50 px-2.5 py-2 text-[11px] text-neutral-700 dark:border-white/[.08] dark:bg-black/40 dark:text-neutral-200">
                        {meta.detailText.slice(0, 1200)}
                      </p>
                    )
                  )}

                  {needsFilePicker && (
                    <label className="mt-2.5 inline-flex max-w-full cursor-pointer items-center gap-2 rounded-xl border border-black/10 bg-neutral-50 px-3 py-1.5 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-white/10 dark:bg-white/[.05] dark:text-neutral-200 dark:hover:bg-white/[.09]">
                      <Upload size={13} />
                      <span className="truncate">{pickedFile?.name || 'Choose source file'}</span>
                      <input
                        type="file"
                        disabled={isBusy}
                        aria-label="Choose source file"
                        accept={approval.name === 'edit_image' ? 'image/*' : undefined}
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0] || null;
                          setFiles(prev => ({ ...prev, [approval.requestId]: file }));
                        }}
                      />
                    </label>
                  )}

                  {approval.status === 'error' && approval.error && (
                    <p role="alert" className="mt-2 flex items-center gap-1.5 text-[11px] text-red-600 dark:text-red-300">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{approval.error}</span>
                    </p>
                  )}

                  <div className="mt-3 flex items-center justify-end gap-2">
                    {isBusy && approval.name === 'code_execution' && (
                      <button
                        type="button"
                        onClick={() => dispatchDecision(approval.requestId, 'abort')}
                        className="mr-auto inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-transparent px-2.5 py-1.5 text-[11px] font-medium text-neutral-600 transition-colors hover:bg-black/5 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/[.06]"
                      >
                        <Square size={10} />
                        Stop
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => dispatchDecision(approval.requestId, 'decline')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-transparent px-3 py-1.5 text-xs font-medium text-neutral-600 transition-colors hover:bg-black/5 disabled:pointer-events-none disabled:opacity-40 dark:border-white/12 dark:text-neutral-300 dark:hover:bg-white/[.07]"
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => dispatchDecision(approval.requestId, 'approve', pickedFile)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-40 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400"
                    >
                      {isBusy ? <Loader2 size={13} className="animate-spin motion-reduce:animate-none" /> : <ShieldCheck size={13} strokeWidth={2} />}
                      {isBusy ? meta.busyLabel : meta.approveLabel}
                    </button>
                  </div>
                </motion.section>
              );
            })}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </>
  );
}
