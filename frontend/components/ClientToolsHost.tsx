'use client';
import VoidSelect from './ui/VoidSelect';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import {
  X, FileText, Brain, Download, Upload, Loader2, Check, Trash2, Briefcase,
  ShieldCheck, Search, Plus, Pencil, Copy, RefreshCw, FileSpreadsheet, Presentation,
  FileCode, Film, StickyNote, ExternalLink, FileDown, FolderOpen,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { downloadDeviceFile } from './DeviceFileLink';
import { supabase } from '@/lib/supabase';
import { deviceDelete, deviceEntries, devicePut, isUsageRecord, usageSummary, type Price, type UsageRecord } from '@/lib/workspace/device-store';
import { getMemoryEnabled, setMemoryEnabled, listMemory, searchMemory, saveMemory, deleteMemory as removeMemory, type Memory } from '@/lib/workspace/memory';
import { runDeviceCode } from '@/lib/workspace/run-code';
import { generateDeviceFile, type GeneratedFile } from '@/lib/workspace/generate-file';
import { readDeviceFile } from '@/lib/workspace/read-file';
import { AUTOMATIC_CLIENT_TOOLS, type ClientToolApprovalStatus } from './ChatApprovalCard';

type Pending = { requestId: string; token: string; name: string; args: Record<string, unknown>; conversationId?: string; owner: string; expiresAt: number };
type Tab = 'Files' | 'Media' | 'Notes' | 'Memory';
type StoredFile = { key: string; file: GeneratedFile };
type WorkspaceNote = { title: string; content: string; updatedAt: string };
type StoredNote = { key: string; note: WorkspaceNote };
type WorkspaceMediaItem = { title: string; url: string; kind: 'video' | 'image'; createdAt: string };
type StoredMedia = { key: string; media: WorkspaceMediaItem };

const automaticTools = AUTOMATIC_CLIENT_TOOLS;
const emitApprovalState = (requestId: string, status: ClientToolApprovalStatus, error?: string) => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('void:client-tool-state', { detail: { requestId, status, error } }));
};

const tabs = [
  { name: 'Files', icon: FolderOpen },
  { name: 'Media', icon: Film },
  { name: 'Notes', icon: StickyNote },
  { name: 'Memory', icon: Brain },
] as const;

const fileAccept = '.pdf,.docx,.pptx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,.js,.jsx,.ts,.tsx,.py,.sql,.html,.css,.xml,.yaml,.yml,.log,image/*';
const emptyMemory = { key: '', value: '', tags: '' };
const emptyNote = { title: '', content: '' };
const emptyMedia = { title: '', url: '', kind: 'video' as 'video' | 'image' };
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

const operationTab = (name: string): Tab =>
  name.startsWith('memory_') ? 'Memory'
  : name === 'generate_image' || name === 'edit_image' ? 'Media'
  : 'Files';

const messageOf = (err: unknown) => err instanceof Error ? err.message : 'Operation failed.';
const fileKind = (name: string) => name.split('.').at(-1)?.toUpperCase() || 'FILE';
const fileIcon = (name: string) =>
  /\.(xlsx|xls|csv|tsv)$/i.test(name) ? FileSpreadsheet
  : /\.pptx$/i.test(name) ? Presentation
  : /\.(js|jsx|ts|tsx|py|html|css|json|sql)$/i.test(name) ? FileCode
  : FileText;
const formatSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;

function safeMediaHttpsUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export default function ClientToolsHost({ preview = false }: { preview?: boolean }) {
  const workspaceId = useId();
  const [open, setOpen] = useState(preview);
  const [tab, setTab] = useState<Tab>('Files');
  const [owner, setOwner] = useState(preview ? 'preview' : '');
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [results, setResults] = useState<Partial<Record<Tab, string>>>({});
  const [error, setError] = useState('');

  const [files, setFiles] = useState<StoredFile[]>([]);
  const [notes, setNotes] = useState<StoredNote[]>([]);
  const [mediaItems, setMediaItems] = useState<StoredMedia[]>([]);
  const [memory, setMemory] = useState<Memory[]>([]);
  const [memoryOn, setMemoryOn] = useState(true);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileSearch, setFileSearch] = useState('');
  const [fileFilter, setFileFilter] = useState('All');
  const [deleteFile, setDeleteFile] = useState('');

  const [noteSearch, setNoteSearch] = useState('');
  const [noteEditor, setNoteEditor] = useState(false);
  const [editingNoteKey, setEditingNoteKey] = useState('');
  const [noteDraft, setNoteDraft] = useState(emptyNote);
  const [deleteNoteKey, setDeleteNoteKey] = useState('');

  const [mediaEditor, setMediaEditor] = useState(false);
  const [mediaDraft, setMediaDraft] = useState(emptyMedia);

  const [memorySearch, setMemorySearch] = useState('');
  const [memoryEditor, setMemoryEditor] = useState(false);
  const [memoryDraft, setMemoryDraft] = useState(emptyMemory);
  const [editingKey, setEditingKey] = useState('');
  const [deleteKey, setDeleteKey] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const mounted = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const dialog = useRef<HTMLDivElement>(null);
  const panelScroll = useRef<HTMLDivElement>(null);
  const accountRef = useRef(owner);
  const pendingRef = useRef(pending);
  const running = useRef(false);
  const processed = useRef(new Set<string>());
  const codeAbort = useRef<AbortController | null>(null);
  const reducedMotion = useReducedMotion();

  const active = pending.find(item => item.owner === owner);
  const approval = active && !automaticTools.has(active.name);
  const locked = busy || mutating || !!active;
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  const output = results[tab] || '';

  const setOutput = useCallback((target: Tab, text: string, account?: string) => {
    if (account && accountRef.current !== account) return;
    setResults(previous => ({ ...previous, [target]: text }));
    setCopiedId('');
  }, []);

  const updateOwner = useCallback((account: string) => {
    if (accountRef.current === account) return;
    accountRef.current = account;
    codeAbort.current?.abort();
    setOwner(account);
    setPending(previous => previous.filter(item => item.owner === account));
    setFiles([]);
    setNotes([]);
    setMediaItems([]);
    setMemory([]);
    setResults({});
    setMemoryOn(true);
    setMemoryEditor(false);
    setMemoryDraft(emptyMemory);
    setEditingKey('');
    setDeleteKey('');
    setDeleteFile('');
    setNoteEditor(false);
    setNoteDraft(emptyNote);
    setEditingNoteKey('');
    setDeleteNoteKey('');
    setMediaEditor(false);
    setMediaDraft(emptyMedia);
    setSelectedFile(null);
    setError('');
    setFileSearch('');
    setFileFilter('All');
    setNoteSearch('');
    setMemorySearch('');
    setCopiedId('');
  }, []);

  useEffect(() => {
    const listener = (event: Event) => {
      const requested = (event as CustomEvent).detail?.tab;
      if (tabs.some(item => item.name === requested)) setTab(requested);
      setOpen(true);
    };
    window.addEventListener('void:open-workspace', listener);
    return () => window.removeEventListener('void:open-workspace', listener);
  }, []);

  useEffect(() => {
    if (preview) return;
    let live = true;
    let authUpdated = false;
    void supabase.auth.getSession()
      .then(({ data: { session } }) => { if (live && !authUpdated) updateOwner(session?.user.id || ''); })
      .catch(err => { if (live) setError(messageOf(err)); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (live) { authUpdated = true; updateOwner(session?.user.id || ''); }
    });
    return () => { live = false; subscription.unsubscribe(); };
  }, [preview, updateOwner]);

  const reload = useCallback(async (account = owner) => {
    if (!account) return;
    const [storedFiles, storedNotes, storedMedia, memories, enabled] = await Promise.all([
      deviceEntries<GeneratedFile>(account, 'file'),
      deviceEntries<WorkspaceNote>(account, 'note'),
      deviceEntries<WorkspaceMediaItem>(account, 'media'),
      listMemory(account),
      getMemoryEnabled(account),
    ]);
    if (accountRef.current !== account) return;
    setFiles(storedFiles.map(entry => ({ key: entry.key, file: entry.value })).reverse());
    setNotes(
      storedNotes
        .map(entry => ({ key: entry.key, note: entry.value }))
        .sort((a, b) => (b.note.updatedAt || '').localeCompare(a.note.updatedAt || '')),
    );
    setMediaItems(
      storedMedia
        .map(entry => ({ key: entry.key, media: entry.value }))
        .sort((a, b) => (b.media.createdAt || '').localeCompare(a.media.createdAt || '')),
    );
    setMemory(memories.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setMemoryOn(enabled);
  }, [owner]);

  useEffect(() => {
    if (owner) void reload(owner).catch(err => { if (accountRef.current === owner) setError(messageOf(err)); });
  }, [owner, open, reload]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      emitApprovalState(active.requestId, 'expired');
      setPending(previous => previous.filter(item => item.requestId !== active.requestId));
      setError('Operation expired.');
    }, Math.max(0, active.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (active) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTab(operationTab(active.name));
      setError('');
      setSelectedFile(null);
    }
  }, [active]);

  useEffect(() => {
    if (preview) return;
    const listener = async (event: Event) => {
      const data = (event as CustomEvent).detail;
      if (!data || typeof data !== 'object') return;
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user.id) return;
      const account = session.user.id;
      if (data.userId !== account || accountRef.current !== account) return;
      if (data.type === 'usage_record') {
        const record = { ...data, conversationId: String(data.conversationId || ''), createdAt: new Date().toISOString() };
        if (!isUsageRecord(record)) return;
        await devicePut(account, 'usage', record.id, record);
      } else if (data.type === 'client_tool' && typeof data.requestId === 'string' && typeof data.name === 'string' && typeof data.token === 'string' && data.args && typeof data.args === 'object') {
        setPending(previous => previous.some(item => item.requestId === data.requestId) ? previous : [...previous, { ...data, owner: account, expiresAt: data.expiresAt || Date.now() + 120000 }]);
      }
    };
    const safe = (event: Event) => { void listener(event).catch(err => setError(messageOf(err))); };
    window.addEventListener('void:workspace-event', safe);
    return () => window.removeEventListener('void:workspace-event', safe);
  }, [preview]);

  useEffect(() => {
    if (!open || !owner || !mounted) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.focus();
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
      if (event.key === 'Tab') {
        const focusable = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]') || [])].filter(item => item.tabIndex !== -1);
        const first = focusable[0], last = focusable.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', key);
      if (previous?.isConnected) previous.focus();
    };
  }, [open, owner, mounted]);

  useEffect(() => () => codeAbort.current?.abort(), []);
  useEffect(() => { panelScroll.current?.scrollTo({ top: 0 }); }, [tab]);

  const headers = useCallback(async (account = owner) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== account || accountRef.current !== account) throw new Error('Account changed. Sign in again.');
    return { 'Content-Type': 'application/json', 'x-void-user-token': session.access_token };
  }, [owner]);

  const reply = useCallback(async (operation: Pending, content: string, operationError?: string) => {
    if (operation.owner !== accountRef.current) throw new Error('Operation belongs to another account.');
    const response = await fetch('/api/client-tool', {
      method: 'POST',
      headers: await headers(operation.owner),
      body: JSON.stringify({ requestId: operation.requestId, token: operation.token, content: content.slice(0, 100000), error: operationError }),
    });
    if (!response.ok) throw new Error('Operation expired.');
    setPending(previous => previous.filter(item => item.requestId !== operation.requestId));
  }, [headers]);

  const chooseData = useCallback(async (file: File | null) => {
    if (!file) throw new Error('Choose a file first.');
    if (file.size > 15000000) throw new Error('Max file size is 15 MB.');
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
  }, []);

  const execute = useCallback(async (manualName?: string, targetOp?: Pending, pickedFile?: File | null) => {
    if (running.current || mutating || !owner) return;
    running.current = true;
    setBusy(true);
    setError('');
    const operation = targetOp ?? active;
    const fileInput = pickedFile ?? selectedFile;
    const account = owner;
    const name = operation?.name || manualName || 'file_read';
    const args = operation?.args || {};
    const target = operationTab(name);
    if (operation) emitApprovalState(operation.requestId, 'busy');
    setOutput(target, '');
    try {
      if (operation && (operation.owner !== account || operation.expiresAt <= Date.now())) throw new Error('Operation expired.');
      if (!preview) await headers(account);
      let result = '';
      if (name === 'code_execution') {
        const controller = new AbortController();
        codeAbort.current = controller;
        result = await runDeviceCode(String(args.code), String(args.language || 'python'), text => { if (accountRef.current === account) setOutput(target, text); }, controller.signal);
      } else if (name === 'file_write' || (name.startsWith('generate_') && name !== 'generate_image')) {
        const file = await generateDeviceFile(name, args);
        const id = crypto.randomUUID();
        await devicePut(account, 'file', id, file);
        result = `${file.summary}\n\n[Download ${file.filename.replace(/[\[\]\\]/g, '')}](#void-file-${id})`;
      } else if (name.startsWith('memory_')) {
        if ((args.key !== undefined && typeof args.key !== 'string') || (args.query !== undefined && typeof args.query !== 'string')) throw new Error('Invalid memory query.');
        if (name === 'memory_set') {
          if (typeof args.key !== 'string' || typeof args.value !== 'string' || (args.tags !== undefined && typeof args.tags !== 'string')) throw new Error('Supply memory name and content.');
          const item = await saveMemory(account, { key: args.key, value: args.value, tags: args.tags });
          result = `Saved memory “${item.key}”.`;
        } else if (name === 'memory_delete') {
          if (typeof args.key !== 'string') throw new Error('Supply memory key.');
          await removeMemory(account, args.key);
          result = `Deleted memory “${args.key}”.`;
        } else {
          const enabled = await getMemoryEnabled(account);
          const entries = name === 'memory_list' ? await listMemory(account) : await searchMemory(account, { key: args.key as string | undefined, query: args.query as string | undefined });
          result = JSON.stringify({ enabled, storage: 'device IndexedDB', cloudSync: false, ...(enabled ? { entries } : { count: entries.length, message: 'Memory is off.' }) });
        }
      } else if (name === 'usage_tracker') {
        const records = (await deviceEntries<UsageRecord>(account, 'usage')).map(entry => entry.value).filter(record => record.conversationId === String(operation?.conversationId || ''));
        const rates = await deviceEntries<Price>(account, 'price');
        result = JSON.stringify(usageSummary(records, Object.fromEntries(rates.map(entry => [entry.key, entry.value]))));
      } else if (name === 'provider_router') {
        localStorage.setItem(`void:routing:${account}`, String(args.modelId));
        result = 'Saved model preference.';
      } else if (name === 'file_read') {
        if (!fileInput) throw new Error('Choose a file first.');
        if (fileInput.size > 15000000) throw new Error('Max file size is 15 MB.');
        const localText = await readDeviceFile(fileInput);
        if (localText !== null) result = `${fileInput.name}\n\n${localText}`;
        else {
          if (preview) throw new Error('Sign in to read binary PDFs/images.');
          const data = await chooseData(fileInput);
          const response = await fetch('/api/file-read', {
            method: 'POST',
            headers: await headers(account),
            body: JSON.stringify({ attachment: { name: fileInput.name, type: fileInput.type || 'application/octet-stream', base64: data.split(',')[1] } }),
          });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || 'Could not read file.');
          result = `${fileInput.name}\n\n${body.content}${body.truncated ? '\n[Truncated]' : ''}`;
        }
      } else if (name === 'generate_image' || name === 'edit_image') {
        const image = name === 'edit_image' ? args.sourceImage || await chooseData(fileInput) : undefined;
        const response = await fetch('/api/generate-image', {
          method: 'POST',
          headers: await headers(account),
          body: JSON.stringify({ prompt: args.prompt, model: 'Auto', image }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Image service failed.');
        const url = body.url || body.imageUrl;
        if (!url) throw new Error('No image returned.');
        const safe = safeMediaHttpsUrl(String(url));
        if (safe) {
          await devicePut(account, 'media', crypto.randomUUID(), {
            title: String(args.prompt || 'Generated image').slice(0, 80),
            url: safe,
            kind: 'image',
            createdAt: new Date().toISOString(),
          });
        }
        result = `${body.notice || ''}\n${name === 'edit_image' ? 'Edited' : 'Generated'} image: ![${name === 'edit_image' ? 'Edited' : 'Generated'} image](${url})`;
      } else if (name === 'external_action_approve') {
        result = 'approved';
      } else {
        throw new Error('Unsupported workspace tool.');
      }
      if (accountRef.current === account) { setOutput(target, result); await reload(account); }
      if (operation) {
        await reply(operation, result);
        emitApprovalState(operation.requestId, 'approved');
      }
    } catch (err) {
      const message = messageOf(err);
      if (accountRef.current === account) setError(message === 'Execution stopped.' ? '' : message);
      if (operation) {
        emitApprovalState(operation.requestId, 'error', message);
        try { await reply(operation, message, 'workspace_failed'); } catch { /* noop */ }
      }
    } finally {
      codeAbort.current = null;
      running.current = false;
      setBusy(false);
    }
  }, [active, mutating, owner, preview, selectedFile, headers, reload, reply, setOutput, chooseData]);

  useEffect(() => {
    if (!active || busy || mutating || running.current || !automaticTools.has(active.name) || processed.current.has(active.requestId)) return;
    processed.current.add(active.requestId);
    void execute();
  }, [active, busy, mutating, execute]);

  const localAction = async (action: (account: string) => Promise<void>) => {
    if (locked) return;
    const account = owner;
    setMutating(true);
    setError('');
    try {
      if (!preview) await headers(account);
      await action(account);
      await reload(account);
    } catch (err) {
      if (accountRef.current === account) setError(messageOf(err));
    } finally {
      setMutating(false);
    }
  };

  const decline = useCallback(async (targetOp?: Pending) => {
    const operation = targetOp ?? active;
    if (!operation || busy) return;
    setBusy(true);
    emitApprovalState(operation.requestId, 'busy');
    try {
      await reply(operation, 'User declined this operation.', 'user_declined');
      emitApprovalState(operation.requestId, 'declined');
    } catch (err) {
      const message = messageOf(err);
      setError(message);
      emitApprovalState(operation.requestId, 'error', message);
    } finally {
      setBusy(false);
    }
  }, [active, busy, reply]);

  useEffect(() => {
    if (preview) return;
    const onDecision = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId?: string; decision?: 'approve' | 'decline' | 'abort'; file?: File | null }>).detail;
      if (!detail?.requestId) return;
      if (detail.decision === 'abort') { codeAbort.current?.abort(); return; }
      const match = pendingRef.current.find(item => item.requestId === detail.requestId && item.owner === accountRef.current);
      if (!match) return;
      if (detail.decision === 'approve') void execute(undefined, match, detail.file ?? null);
      else if (detail.decision === 'decline') void decline(match);
    };
    window.addEventListener('void:client-tool-decision', onDecision);
    return () => window.removeEventListener('void:client-tool-decision', onDecision);
  }, [preview, execute, decline]);

  const saveDraft = () => localAction(async account => {
    await saveMemory(account, memoryDraft);
    if (accountRef.current !== account) return;
    setMemoryEditor(false);
    setEditingKey('');
    setMemoryDraft(emptyMemory);
  });

  const saveNoteDraft = () => localAction(async account => {
    const title = noteDraft.title.trim() || 'Untitled';
    const content = noteDraft.content.trim();
    if (!content) throw new Error('Note cannot be empty.');
    const key = editingNoteKey || crypto.randomUUID();
    await devicePut(account, 'note', key, { title, content, updatedAt: new Date().toISOString() });
    if (accountRef.current !== account) return;
    setNoteEditor(false);
    setEditingNoteKey('');
    setNoteDraft(emptyNote);
  });

  const saveMediaDraft = () => localAction(async account => {
    const safe = safeMediaHttpsUrl(mediaDraft.url);
    if (!safe) throw new Error('Enter a valid HTTPS media URL.');
    await devicePut(account, 'media', crypto.randomUUID(), {
      title: mediaDraft.title.trim() || 'Media clip',
      url: safe,
      kind: mediaDraft.kind,
      createdAt: new Date().toISOString(),
    });
    if (accountRef.current !== account) return;
    setMediaEditor(false);
    setMediaDraft(emptyMedia);
  });

  const exportNoteToFile = (note: WorkspaceNote) => localAction(async account => {
    const slug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note';
    const file = await generateDeviceFile('file_write', { filename: `${slug}.md`, content: `# ${note.title}\n\n${note.content}\n` });
    await devicePut(account, 'file', crypto.randomUUID(), file);
    setTab('Files');
  });

  const copyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(current => current === id ? '' : current), 1600);
    } catch {
      setError('Could not copy to clipboard.');
    }
  };

  const switchTab = (name: Tab) => { setTab(name); setError(''); setCopiedId(''); };
  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    switchTab(tabs[next].name);
    document.getElementById(`${workspaceId}-tab-${tabs[next].name}`)?.focus();
  };

  const displayedFiles = files.filter(({ file }) =>
    (fileFilter === 'All' || fileKind(file.filename) === fileFilter)
    && `${file.filename} ${file.summary}`.toLowerCase().includes(fileSearch.toLowerCase()),
  );
  const displayedNotes = notes.filter(({ note }) =>
    `${note.title} ${note.content}`.toLowerCase().includes(noteSearch.toLowerCase()),
  );
  const displayedMemory = memory.filter(item =>
    `${item.key} ${item.value} ${item.tags}`.toLowerCase().includes(memorySearch.toLowerCase()),
  );

  if (!owner || !mounted) return null;

  const iconBtn = 'inline-flex size-8 shrink-0 items-center justify-center rounded-xl transition-colors disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500';
  const button = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500';
  const secondary = `${button} border border-black/10 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[.025] dark:hover:bg-white/[.07]`;
  const primary = `${button} bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white`;
  const input = 'w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-xs outline-none transition-colors focus:border-neutral-500 dark:border-white/10 dark:bg-white/[.025] dark:focus:border-neutral-500';
  const card = 'rounded-2xl border border-black/10 bg-white p-3.5 dark:border-white/10 dark:bg-white/[.02]';
  const muted = 'text-neutral-500 dark:text-neutral-400';

  const emptyIcon = (Icon: typeof FileText, label: string) => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 py-10 text-center dark:border-white/10">
      <span className="mb-2.5 flex size-10 items-center justify-center rounded-xl bg-black/[.04] dark:bg-white/5">
        <Icon size={18} strokeWidth={1.5} className={muted} />
      </span>
      <p className={`text-xs font-medium ${muted}`}>{label}</p>
    </div>
  );

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.14 }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-2 backdrop-blur-[4px] sm:p-6"
          onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}
        >
          <motion.div
            ref={dialog}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${workspaceId}-title`}
            initial={{ opacity: 0, y: reducedMotion ? 0 : 8, scale: reducedMotion ? 1 : 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : 6, scale: reducedMotion ? 1 : 0.985 }}
            transition={{ duration: reducedMotion ? 0 : 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-[min(88dvh,700px)] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-black/10 bg-[#fafafa] text-neutral-900 shadow-2xl outline-none dark:border-white/10 dark:bg-[#191919] dark:text-neutral-100"
          >
            {/* Compact Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
                  <Briefcase size={16} strokeWidth={1.7} />
                </span>
                <h2 id={`${workspaceId}-title`} className="text-base font-semibold tracking-tight">Workspace</h2>
                <span title="Local device storage" className={`inline-flex items-center justify-center rounded-full border border-black/10 p-1 dark:border-white/10 ${muted}`}>
                  <ShieldCheck size={12} />
                </span>
              </div>
              <button
                aria-label="Close workspace"
                title="Close"
                onClick={() => setOpen(false)}
                className={`${iconBtn} hover:bg-black/5 dark:hover:bg-white/10`}
              >
                <X size={17} />
              </button>
            </header>

            {/* Fixed-height Tab Bar with Straight Horizontal Slider */}
            <nav role="tablist" className="mx-5 mb-4 h-11 shrink-0 rounded-2xl border border-black/5 bg-black/[.03] p-1 dark:border-white/5 dark:bg-black/25 sm:mx-6" aria-label="Workspace sections">
              <div className="relative grid h-full w-full grid-cols-4 items-center">
                <motion.span
                  aria-hidden="true"
                  initial={false}
                  animate={{ x: `${Math.max(0, tabs.findIndex(item => item.name === tab)) * 100}%` }}
                  transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 38 }}
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-xl bg-white shadow-sm dark:bg-[#2d2d2d]"
                />
                {tabs.map(({ name, icon: Icon }, index) => (
                  <button
                    key={name}
                    id={`${workspaceId}-tab-${name}`}
                    role="tab"
                    aria-selected={name === tab}
                    aria-controls={`${workspaceId}-panel-${name}`}
                    tabIndex={name === tab ? 0 : -1}
                    onKeyDown={event => tabKey(event, index)}
                    onClick={() => switchTab(name)}
                    className={`relative z-10 flex h-full min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-500 ${name === tab ? 'text-neutral-900 dark:text-white' : `${muted} hover:text-neutral-900 dark:hover:text-white`}`}
                  >
                    <Icon size={14} className="shrink-0" />
                    <span className="hidden truncate min-[360px]:inline">{name}</span>
                  </button>
                ))}
              </div>
            </nav>

            {/* Panel Body */}
            <div ref={panelScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 sm:px-6">
              {approval && (
                <section className={`${card} mb-4 space-y-2.5`}>
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                    <div className="flex min-w-0 items-center gap-2">
                      <ShieldCheck size={15} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span className="truncate">{active.name === 'external_action_approve' ? `${String(active.args.source || 'External')} · ${String(active.args.toolName || 'Action')}` : active.name.replace(/_/g, ' ')}</span>
                    </div>
                  </div>
                  {active.name === 'code_execution' && (
                    <p className={`text-[11px] ${muted}`}>
                      {String(active.args.language || 'python')} · {String(active.args.code || '').trim().split(/\r?\n/).filter(Boolean).length} lines · local device sandbox
                    </p>
                  )}
                  <details className="text-[11px]">
                    <summary className={`cursor-pointer select-none font-medium ${muted}`}>Details</summary>
                    <pre className="mt-2 max-h-36 overflow-auto whitespace-pre-wrap rounded-xl bg-black/[.04] p-2.5 text-[11px] dark:bg-black/25">
                      {active.name === 'external_action_approve'
                        ? JSON.stringify(active.args.args || {}, null, 2)
                        : String(active.args.prompt || active.args.value || active.args.key || active.args.code || 'Select file').slice(0, 1500)}
                    </pre>
                  </details>
                  {(active.name === 'file_read' || (active.name === 'edit_image' && !active.args.sourceImage)) && (
                    <label className={`${secondary} w-fit cursor-pointer`}>
                      <Upload size={13} />
                      <span className="max-w-[200px] truncate">{selectedFile?.name || 'Pick file'}</span>
                      <input aria-label="Choose source file" disabled={busy} className="sr-only" type="file" accept={active.name === 'edit_image' ? 'image/*' : fileAccept} onChange={event => setSelectedFile(event.target.files?.[0] || null)} />
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button disabled={busy || mutating} onClick={() => void execute()} className={`${button} bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-neutral-950 dark:hover:bg-emerald-400`}>
                      {busy ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} strokeWidth={2} />}
                      Approve
                    </button>
                    <button disabled={busy} onClick={() => void decline()} className={secondary}>Decline</button>
                  </div>
                </section>
              )}

              <div role="tabpanel" id={`${workspaceId}-panel-${tab}`} aria-labelledby={`${workspaceId}-tab-${tab}`} className="space-y-3">
                {/* FILES TAB */}
                {tab === 'Files' && (
                  <>
                    <div className="flex items-center gap-2">
                      <label className="relative min-w-0 flex-1">
                        <Search size={14} className={`pointer-events-none absolute left-3 top-2.5 ${muted}`} />
                        <input aria-label="Search files" placeholder="Search" value={fileSearch} onChange={event => setFileSearch(event.target.value)} className={`${input} pl-8`} />
                      </label>
                      <VoidSelect containerClassName="w-24 shrink-0" aria-label="Filter file type" value={fileFilter} onChange={event => setFileFilter(event.target.value)} className={input}>
                        <option>All</option>
                        {[...new Set(files.map(entry => fileKind(entry.file.filename)))].sort().map(kind => <option key={kind}>{kind}</option>)}
                      </VoidSelect>
                      <button aria-label="Refresh files" title="Refresh" disabled={busy || mutating} onClick={() => void reload().catch(err => setError(messageOf(err)))} className={`${iconBtn} border border-black/10 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[.03]`}>
                        <RefreshCw size={14} />
                      </button>
                    </div>

                    {displayedFiles.length ? (
                      <div className="divide-y divide-black/5 overflow-hidden rounded-2xl border border-black/10 bg-white dark:divide-white/5 dark:border-white/10 dark:bg-white/[.02]">
                        {displayedFiles.map(({ key, file }) => {
                          const Icon = fileIcon(file.filename);
                          return (
                            <div key={key} className="p-3">
                              <div className="flex items-center gap-3">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-black/[.04] dark:bg-white/5">
                                  <Icon size={16} strokeWidth={1.6} className={muted} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs font-medium">{file.filename}</p>
                                  <p className={`text-[10px] ${muted}`}>{fileKind(file.filename)} · {formatSize(file.blob.size)}</p>
                                </div>
                                <div className="flex shrink-0 items-center gap-1">
                                  <button aria-label={`Download ${file.filename}`} title="Download" onClick={() => downloadDeviceFile(file)} className={`${iconBtn} hover:bg-black/5 dark:hover:bg-white/10`}>
                                    <Download size={14} />
                                  </button>
                                  <button aria-label={`Delete ${file.filename}`} title="Delete" disabled={locked} onClick={() => setDeleteFile(deleteFile === key ? '' : key)} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                              {deleteFile === key && (
                                <div className="mt-2 flex items-center justify-end gap-2 border-t border-black/5 pt-2 text-xs dark:border-white/5">
                                  <button disabled={locked} className={secondary} onClick={() => void localAction(async account => { await deviceDelete(account, 'file', key); setDeleteFile(''); })}>Delete</button>
                                  <button disabled={locked} className={button} onClick={() => setDeleteFile('')}>Cancel</button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : emptyIcon(FolderOpen, 'No files')}

                    {!active && (
                      <div className="flex items-center justify-between gap-2 rounded-2xl border border-black/10 bg-white px-3.5 py-2.5 dark:border-white/10 dark:bg-white/[.02]">
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-xs">
                          <Upload size={14} className={muted} />
                          <span className={`truncate ${selectedFile ? '' : muted}`}>{selectedFile?.name || 'Read local file (≤15 MB)'}</span>
                          <input aria-label="Choose file to read" disabled={locked} className="sr-only" type="file" accept={fileAccept} onChange={event => { setSelectedFile(event.target.files?.[0] || null); setError(''); }} />
                        </label>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {selectedFile && (
                            <button disabled={locked} aria-label="Clear file" title="Clear" className={`${iconBtn} ${muted}`} onClick={() => setSelectedFile(null)}>
                              <X size={14} />
                            </button>
                          )}
                          <button disabled={!selectedFile || locked} onClick={() => void execute('file_read')} title="Read file" className={primary}>
                            {busy ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                            Read
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* MEDIA VAULT TAB */}
                {tab === 'Media' && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-medium ${muted}`}>{mediaItems.length}</span>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={() => setMediaEditor(v => !v)} title="Save media URL" className={primary}>
                          <Plus size={14} />
                          Add URL
                        </button>
                        <button aria-label="Refresh media" title="Refresh" disabled={locked} onClick={() => void reload().catch(err => setError(messageOf(err)))} className={`${iconBtn} border border-black/10 bg-white dark:border-white/10 dark:bg-white/[.03]`}>
                          <RefreshCw size={14} />
                        </button>
                      </div>
                    </div>

                    {mediaEditor && (
                      <form className={`${card} space-y-2.5`} onSubmit={event => { event.preventDefault(); void saveMediaDraft(); }}>
                        <div className="grid gap-2 sm:grid-cols-3">
                          <input required maxLength={80} placeholder="Label" value={mediaDraft.title} onChange={e => setMediaDraft(p => ({ ...p, title: e.target.value }))} className={input} />
                          <VoidSelect value={mediaDraft.kind} onChange={e => setMediaDraft(p => ({ ...p, kind: e.target.value as 'video' | 'image' }))} className={input} options={[{ value: 'video', label: 'Video' }, { value: 'image', label: 'Image' }]} />
                          <input required type="url" placeholder="https://..." value={mediaDraft.url} onChange={e => setMediaDraft(p => ({ ...p, url: e.target.value }))} className={`${input} font-mono`} />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button type="button" className={secondary} onClick={() => setMediaEditor(false)}>Cancel</button>
                          <button type="submit" disabled={locked || !mediaDraft.url.trim()} className={primary}><Check size={13} />Save</button>
                        </div>
                      </form>
                    )}

                    {mediaItems.length ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {mediaItems.map(({ key, media }) => (
                          <div key={key} className="overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[.02]">
                            {media.kind === 'video' ? (
                              <video src={media.url} controls playsInline preload="metadata" className="aspect-video w-full bg-black object-contain" />
                            ) : (
                              <img src={media.url} alt={media.title} className="aspect-video w-full bg-black/5 object-cover" />
                            )}
                            <div className="flex items-center justify-between gap-2 px-3 py-2">
                              <span className="truncate text-xs font-medium">{media.title}</span>
                              <div className="flex shrink-0 items-center gap-1">
                                <button type="button" title="Copy URL" aria-label="Copy media URL" onClick={() => void copyText(key, media.url)} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  {copiedId === key ? <Check size={13} /> : <Copy size={13} />}
                                </button>
                                <a href={media.url} target="_blank" rel="noopener noreferrer" title="Open" aria-label="Open media" className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  <ExternalLink size={13} />
                                </a>
                                <button type="button" title="Remove" aria-label="Remove media" disabled={locked} onClick={() => void localAction(async account => { await deviceDelete(account, 'media', key); })} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : emptyIcon(Film, 'No saved media')}
                  </>
                )}

                {/* NOTES / SCRATCHPAD TAB */}
                {tab === 'Notes' && (
                  <>
                    <div className="flex items-center gap-2">
                      <label className="relative min-w-0 flex-1">
                        <Search size={14} className={`pointer-events-none absolute left-3 top-2.5 ${muted}`} />
                        <input aria-label="Search notes" placeholder="Search" value={noteSearch} onChange={event => setNoteSearch(event.target.value)} className={`${input} pl-8`} />
                      </label>
                      <button
                        type="button"
                        disabled={locked}
                        title="New note"
                        onClick={() => { setNoteEditor(true); setEditingNoteKey(''); setNoteDraft(emptyNote); }}
                        className={primary}
                      >
                        <Plus size={14} />
                        New
                      </button>
                    </div>

                    {noteEditor && (
                      <form className={`${card} space-y-2.5`} onSubmit={event => { event.preventDefault(); void saveNoteDraft(); }}>
                        <input maxLength={120} placeholder="Title" value={noteDraft.title} onChange={e => setNoteDraft(p => ({ ...p, title: e.target.value }))} className={input} />
                        <textarea required rows={4} maxLength={20000} placeholder="Write a prompt, draft, or snippet..." value={noteDraft.content} onChange={e => setNoteDraft(p => ({ ...p, content: e.target.value }))} className={`${input} resize-y`} />
                        <div className="flex justify-end gap-1.5">
                          <button type="button" className={secondary} onClick={() => setNoteEditor(false)}>Cancel</button>
                          <button type="submit" disabled={locked || !noteDraft.content.trim()} className={primary}><Check size={13} />Save</button>
                        </div>
                      </form>
                    )}

                    {displayedNotes.length ? (
                      <div className="space-y-2.5">
                        {displayedNotes.map(({ key, note }) => (
                          <section key={key} className={card}>
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="truncate text-xs font-semibold">{note.title}</h4>
                              <div className="flex shrink-0 items-center gap-1">
                                <button type="button" title="Copy" aria-label={`Copy ${note.title}`} onClick={() => void copyText(key, note.content)} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  {copiedId === key ? <Check size={13} /> : <Copy size={13} />}
                                </button>
                                <button type="button" title="Export to Files" aria-label={`Export ${note.title}`} disabled={locked} onClick={() => void exportNoteToFile(note)} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  <FileDown size={13} />
                                </button>
                                <button type="button" title="Edit" aria-label={`Edit ${note.title}`} disabled={locked} onClick={() => { setEditingNoteKey(key); setNoteDraft({ title: note.title, content: note.content }); setNoteEditor(true); }} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  <Pencil size={13} />
                                </button>
                                <button type="button" title="Delete" aria-label={`Delete ${note.title}`} disabled={locked} onClick={() => setDeleteNoteKey(deleteNoteKey === key ? '' : key)} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`}>
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                            <p className={`mt-1.5 line-clamp-3 whitespace-pre-wrap text-xs ${muted}`}>{note.content}</p>
                            {deleteNoteKey === key && (
                              <div className="mt-2 flex items-center justify-end gap-2 border-t border-black/5 pt-2 text-xs dark:border-white/5">
                                <button disabled={locked} className={secondary} onClick={() => void localAction(async account => { await deviceDelete(account, 'note', key); setDeleteNoteKey(''); })}>Delete</button>
                                <button className={button} onClick={() => setDeleteNoteKey('')}>Cancel</button>
                              </div>
                            )}
                          </section>
                        ))}
                      </div>
                    ) : emptyIcon(StickyNote, 'No notes')}
                  </>
                )}

                {/* MEMORY TAB */}
                {tab === 'Memory' && (
                  <>
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 dark:border-white/10 dark:bg-white/[.02]">
                      <div className="flex items-center gap-2">
                        <Brain size={15} />
                        <span className="text-xs font-medium">{memoryOn ? 'Memory active' : 'Memory paused'}</span>
                        <span className={`text-[11px] font-mono ${muted}`}>{memory.length}</span>
                      </div>
                      <button role="switch" aria-checked={memoryOn} aria-label="Enable memory" disabled={locked} onClick={() => void localAction(account => setMemoryEnabled(account, !memoryOn))} className={`relative h-6 w-11 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-500 disabled:opacity-40 ${memoryOn ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-300 dark:bg-neutral-600'}`}>
                        <span className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none dark:bg-neutral-900 ${memoryOn ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="relative min-w-0 flex-1">
                        <Search size={14} className={`pointer-events-none absolute left-3 top-2.5 ${muted}`} />
                        <input aria-label="Search memories" placeholder="Search" value={memorySearch} onChange={event => setMemorySearch(event.target.value)} className={`${input} pl-8`} />
                      </label>
                      <button disabled={locked || !memoryOn} className={primary} onClick={() => { setMemoryEditor(true); setEditingKey(''); setMemoryDraft(emptyMemory); }}>
                        <Plus size={14} />
                        Add
                      </button>
                    </div>

                    {memoryEditor && (
                      <form className={`${card} space-y-2.5`} onSubmit={event => { event.preventDefault(); void saveDraft(); }}>
                        <input aria-label="Memory name" required maxLength={120} disabled={locked || !!editingKey || !memoryOn} value={memoryDraft.key} onChange={event => setMemoryDraft(previous => ({ ...previous, key: event.target.value }))} placeholder="Key" className={input} />
                        <textarea aria-label="Memory content" required maxLength={10000} disabled={locked || !memoryOn} rows={3} value={memoryDraft.value} onChange={event => setMemoryDraft(previous => ({ ...previous, value: event.target.value }))} placeholder="Detail to remember" className={`${input} resize-y`} />
                        <input aria-label="Memory tags" maxLength={300} disabled={locked || !memoryOn} value={memoryDraft.tags} onChange={event => setMemoryDraft(previous => ({ ...previous, tags: event.target.value }))} placeholder="Tags (optional)" className={input} />
                        <div className="flex justify-end gap-1.5">
                          <button type="button" disabled={mutating} className={secondary} onClick={() => setMemoryEditor(false)}>Cancel</button>
                          <button type="submit" disabled={locked || !memoryOn || !memoryDraft.key.trim() || !memoryDraft.value.trim()} className={primary}>
                            {mutating ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                            Save
                          </button>
                        </div>
                      </form>
                    )}

                    {displayedMemory.length ? displayedMemory.map(item => (
                      <section key={item.key} className={card}>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="truncate text-xs font-semibold">{item.key}</h4>
                          <div className="flex shrink-0 items-center gap-1">
                            <button aria-label={`Edit memory ${item.key}`} title="Edit" disabled={locked || !memoryOn} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`} onClick={() => { setEditingKey(item.key); setMemoryDraft({ key: item.key, value: item.value, tags: item.tags }); setMemoryEditor(true); }}>
                              <Pencil size={13} />
                            </button>
                            <button aria-label={`Delete memory ${item.key}`} title="Delete" disabled={locked} className={`${iconBtn} ${muted} hover:bg-black/5 dark:hover:bg-white/10`} onClick={() => setDeleteKey(deleteKey === item.key ? '' : item.key)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <p className={`mt-1.5 whitespace-pre-wrap break-words text-xs ${muted}`}>{item.value}</p>
                        {deleteKey === item.key && (
                          <div className="mt-2 flex items-center justify-end gap-2 border-t border-black/5 pt-2 text-xs dark:border-white/5">
                            <button disabled={locked} className={secondary} onClick={() => void localAction(async account => { await removeMemory(account, item.key); setDeleteKey(''); })}>Delete</button>
                            <button className={button} onClick={() => setDeleteKey('')}>Cancel</button>
                          </div>
                        )}
                      </section>
                    )) : emptyIcon(Brain, 'No memories')}
                  </>
                )}
              </div>

              {output && (
                <section className="mt-4 overflow-hidden rounded-2xl border border-black/10 dark:border-white/10">
                  <div className="flex items-center justify-between gap-2 border-b border-black/5 bg-white px-3.5 py-2 dark:border-white/5 dark:bg-white/[.025]">
                    <span className={`text-[11px] font-medium ${muted}`}>Output</span>
                    <div className="flex gap-1">
                      <button aria-label="Copy output" title="Copy" onClick={() => void copyText('output', output)} className={`${iconBtn} ${muted}`}>
                        {copiedId === 'output' ? <Check size={13} /> : <Copy size={13} />}
                      </button>
                      <button aria-label="Clear output" title="Clear" disabled={busy} onClick={() => setOutput(tab, '')} className={`${iconBtn} ${muted}`}>
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                  <pre role="status" className="max-h-56 overflow-auto whitespace-pre-wrap break-words bg-white p-3.5 font-mono text-xs leading-relaxed dark:bg-[#141414]">{output}</pre>
                </section>
              )}

              {error && (
                <p role="alert" className="mt-3 rounded-xl border border-black/10 bg-white p-3 text-xs dark:border-white/10 dark:bg-white/[.03]">{error}</p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
