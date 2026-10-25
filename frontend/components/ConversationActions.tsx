"use client";

import { useRef, useState } from 'react';
import { MoreHorizontal, Pin, PinOff, FolderPlus, Folder, Trash2, Check, ChevronLeft } from 'lucide-react';

import VoidMenu from './ui/VoidMenu';

export type ChatFolder = { id: string; name: string };
export default function ConversationActions({ title, folderId, pinned, folders, onPin, onMove, onDelete }: {
  title: string; folderId: string | null; pinned: boolean; folders: ChatFolder[];
  onPin: () => void; onMove: (folderId: string | null) => void; onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [choosingFolder, setChoosingFolder] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const action = (callback: () => void) => {
    setOpen(false); setChoosingFolder(false); callback();
    requestAnimationFrame(() => {
      // Pinning moves the row between groups, so its old trigger may unmount.
      const current = [...document.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]')]
        .find(button => button.getAttribute('aria-label') === `Actions for ${title || 'New chat'}`);
      if (current) current.focus();
      else document.querySelector<HTMLInputElement>('.void-chat-history input')?.focus();
    });
  };
  const item = 'void-menu-option flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs hover:bg-black/5 focus-visible:bg-black/5 focus-visible:outline-none dark:hover:bg-white/10 dark:focus-visible:bg-white/10';
  return <div className="relative shrink-0" onClick={event => event.stopPropagation()}>
    <button ref={trigger} type="button" aria-label={`Actions for ${title || 'New chat'}`} aria-haspopup="menu" aria-expanded={open}
      onClick={() => {
        setOpen(value => !value); setChoosingFolder(false);
      }}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-black/5 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gray-500 dark:hover:bg-white/10 dark:hover:text-white">
      <MoreHorizontal size={18} />
    </button>
    <VoidMenu open={open} anchorRef={trigger} onClose={() => setOpen(false)} label="Chat actions" focusKey={choosingFolder}>
      {choosingFolder ? <>
        <button type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => setChoosingFolder(false)}><ChevronLeft size={15} /> Back</button>
        <div className="max-h-40 overflow-y-auto">
          {folders.map(folder => <button key={folder.id} type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => action(() => onMove(folder.id))}><Folder size={15} /><span className="min-w-0 flex-1 truncate">{folder.name}</span>{folderId === folder.id && <Check size={14} />}</button>)}
          {folderId && <button type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => action(() => onMove(null))}><Folder size={15} /> Remove from folder</button>}
          {!folders.length && <p className="px-3 py-2 text-xs leading-relaxed text-gray-500">Create a folder from the sidebar first.</p>}
        </div>
      </> : <>
        <button type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => action(onPin)}>{pinned ? <PinOff size={15} /> : <Pin size={15} />}{pinned ? 'Unpin chat' : 'Pin chat'}</button>
        <button type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => setChoosingFolder(true)}><FolderPlus size={15} /> Add to folder</button>
        <div className="my-1 border-t border-gray-200 dark:border-white/10" />
        <button type="button" tabIndex={-1} role="menuitem" className={item} onClick={() => action(onDelete)}><Trash2 size={15} /> Delete chat</button>
      </>}
    </VoidMenu>
  </div>;
}
