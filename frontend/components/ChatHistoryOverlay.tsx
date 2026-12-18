"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Search, MessageSquare, Pin, Trash2, X } from 'lucide-react';
import ConversationActions, { type ChatFolder } from './ConversationActions';
import Skeleton from './ui/Skeleton';

export const DELETE_ALL_HOLD_MS = 1200;

const emptySubscribe = () => () => {};

export type HistoryConversation = { id: string; title: string; created_at: string; folder_id: string | null };
export default function ChatHistoryOverlay({ open, onClose, conversations, folders, pinnedIds, loading, activeId, onSelect, onPin, onMove, onDelete, onDeleteAll, error }: {
  open: boolean; onClose: () => void; conversations: HistoryConversation[]; folders: ChatFolder[];
  pinnedIds: string[]; loading: boolean; activeId: string | null; onSelect: (id: string) => void;
  onPin: (id: string) => void; onMove: (id: string, folderId: string | null) => void; onDelete: (id: string) => void;
  onDeleteAll?: () => Promise<void> | void; error?: string | null;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [query, setQuery] = useState('');
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState<string | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number | null>(null);

  const cancelHold = useCallback(() => {
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    holdStartRef.current = null;
    setIsHolding(false);
    setHoldProgress(0);
  }, []);

  const triggerDeleteAll = useCallback(async () => {
    if (!onDeleteAll || isDeletingAll) return;
    setIsDeletingAll(true);
    setDeleteAllError(null);
    try {
      await onDeleteAll();
    } catch (err) {
      setDeleteAllError(err instanceof Error ? err.message : 'Could not delete your recent chats.');
    } finally {
      setIsDeletingAll(false);
      cancelHold();
    }
  }, [onDeleteAll, isDeletingAll, cancelHold]);

  const startHold = useCallback(() => {
    if (!onDeleteAll || isDeletingAll || holdRafRef.current !== null) return;
    setDeleteAllError(null);
    setIsHolding(true);
    holdStartRef.current = performance.now();

    const step = (now: number) => {
      const start = holdStartRef.current;
      if (start === null) return;
      const progress = Math.min(1, (now - start) / DELETE_ALL_HOLD_MS);
      setHoldProgress(progress);
      if (progress >= 1) {
        holdRafRef.current = null;
        holdStartRef.current = null;
        setIsHolding(false);
        void triggerDeleteAll();
        return;
      }
      holdRafRef.current = requestAnimationFrame(step);
    };

    holdRafRef.current = requestAnimationFrame(step);
  }, [onDeleteAll, isDeletingAll, triggerDeleteAll]);

  useEffect(() => () => { cancelHold(); }, [cancelHold]);
  useEffect(() => {
    const node = dialog.current;
    if (!mounted || !node) return;
    if (open && !node.open) { queueMicrotask(() => { setQuery(''); setDeleteAllError(null); cancelHold(); }); node.showModal(); }
    if (!open && node.open) { queueMicrotask(cancelHold); node.close(); }
  }, [open, mounted, cancelHold]);

  const filtered = conversations.filter(chat => (chat.title || 'New chat').toLowerCase().includes(query.trim().toLowerCase()));
  const groups = [
    { name: 'Pinned', chats: filtered.filter(chat => pinnedIds.includes(chat.id)) },
    { name: 'Recent', chats: filtered.filter(chat => !pinnedIds.includes(chat.id)) },
  ];
  const activeError = deleteAllError || error;
  if (!mounted) return null;
  return createPortal(<dialog ref={dialog} aria-labelledby="recent-chats-title" onCancel={onClose} onClose={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    className="void-chat-history fixed inset-0 m-auto w-[min(640px,calc(100vw-2rem))] max-h-[min(720px,85dvh)] overflow-visible rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-[#202020] dark:text-gray-100">
    <div className="flex max-h-[min(720px,85dvh)] flex-col overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between gap-3 px-5 pb-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 id="recent-chats-title" className="text-lg font-semibold tracking-tight">Recent Chats</h2>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Pick up where you left off.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onDeleteAll && conversations.length > 0 && (
            <button
              type="button"
              disabled={isDeletingAll}
              aria-label={isDeletingAll ? 'Deleting all chats' : isHolding ? 'Keep holding to delete all chats' : 'Hold to delete all chats'}
              title="Press and hold to delete all recent chats"
              onPointerDown={event => {
                if (event.button !== 0) return;
                event.preventDefault();
                startHold();
              }}
              onPointerUp={cancelHold}
              onPointerLeave={cancelHold}
              onPointerCancel={cancelHold}
              onBlur={cancelHold}
              onKeyDown={event => {
                if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                  event.preventDefault();
                  startHold();
                } else if (event.key === 'Escape' && isHolding) {
                  event.stopPropagation();
                  cancelHold();
                }
              }}
              onKeyUp={event => {
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault();
                  cancelHold();
                }
              }}
              onContextMenu={event => event.preventDefault()}
              className={`relative inline-flex h-8 select-none touch-none items-center gap-1.5 overflow-hidden rounded-lg border px-2.5 text-xs font-medium transition-transform duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gray-500 disabled:cursor-not-allowed disabled:opacity-50 ${
                isHolding
                  ? 'scale-[0.97] border-neutral-900 text-neutral-950 dark:border-white/40 dark:text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300 hover:bg-gray-100 dark:border-white/12 dark:bg-[#272727] dark:text-gray-200 dark:hover:border-white/25 dark:hover:bg-[#303030]'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 bg-neutral-900/15 dark:bg-white/20"
                style={{ width: `${Math.round(holdProgress * 100)}%` }}
              />
              <Trash2 size={13} aria-hidden="true" className="relative z-10 shrink-0" />
              <span className="relative z-10 whitespace-nowrap">
                {isDeletingAll ? 'Deleting…' : isHolding ? 'Keep holding…' : 'Hold to delete all'}
              </span>
            </button>
          )}
          <button autoFocus type="button" aria-label="Close recent chats" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-black/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gray-500 dark:hover:bg-white/10"><X size={18} /></button>
        </div>
      </div>
      <div className="mx-5 mb-4 flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 dark:border-white/10 dark:bg-[#272727] sm:mx-6">
        <Search size={16} className="shrink-0 text-gray-500" />
        <input aria-label="Search recent chats" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search your chats" className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-gray-500" />
      </div>
      {activeError && <p role="alert" className="px-6 pb-3 text-xs text-gray-600 dark:text-gray-300">{activeError}</p>}
      <div className="min-h-24 overflow-y-auto overscroll-contain px-3 pb-5 sm:px-4">
        {loading ? (
          <div role="status" aria-label="Loading chats" aria-busy="true" className="space-y-1 px-1 py-2">
            <span className="sr-only">Loading chats…</span>
            <Skeleton className="mx-2 mb-2 mt-1 h-3 w-14 rounded" />
            {[0, 1, 2, 3].map(id => (
              <div key={id} className="flex items-center gap-3 rounded-xl px-2 py-3">
                <Skeleton className="size-4 shrink-0 rounded" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-48 max-w-full rounded" />
                  <Skeleton className="h-2.5 w-24 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : !filtered.length ? <p className="px-3 py-8 text-center text-sm text-gray-500">{query ? 'No chats match your search.' : 'Your conversations will appear here.'}</p> : groups.map(group => group.chats.length > 0 && <section key={group.name} aria-label={group.name}>
          <h3 className="px-3 pb-2 pt-3 text-[11px] font-medium uppercase tracking-wider text-gray-500">{group.name}</h3>
          {group.chats.map(chat => <div key={chat.id} className={`mb-1 flex items-center gap-1 rounded-xl px-1 ${activeId === chat.id ? 'bg-black/5 dark:bg-white/10' : 'hover:bg-black/[.035] dark:hover:bg-white/[.04]'}`}>
            <button type="button" onClick={() => { onSelect(chat.id); onClose(); }} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-3 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gray-500">
              {pinnedIds.includes(chat.id) ? <Pin size={16} className="shrink-0 text-gray-500" /> : <MessageSquare size={16} className="shrink-0 text-gray-500" />}
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{chat.title || 'New chat'}</span><span className="mt-0.5 block truncate text-xs text-gray-500">{folders.find(folder => folder.id === chat.folder_id)?.name || 'Conversation'}</span></span>
            </button>
            <ConversationActions title={chat.title} folderId={chat.folder_id} pinned={pinnedIds.includes(chat.id)} folders={folders} onPin={() => onPin(chat.id)} onMove={folder => onMove(chat.id, folder)} onDelete={() => onDelete(chat.id)} />
          </div>)}
        </section>)}
      </div>
      <p className="shrink-0 border-t border-gray-200 px-6 py-3 text-[11px] text-gray-500 dark:border-white/10">Pins are saved on this device.</p>
    </div>
  </dialog>, document.body);
}
