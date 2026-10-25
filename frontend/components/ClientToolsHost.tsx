'use client';
import VoidSelect from './ui/VoidSelect';
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { X, Terminal, FileText, Brain, Receipt, Download, Play, Upload, Loader2, Check, Trash2, Briefcase, ShieldCheck, Search, Plus, Pencil, Copy, Square, RefreshCw, FileSpreadsheet, Presentation, FileCode } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { downloadDeviceFile } from './DeviceFileLink';
import { supabase } from '@/lib/supabase';
import { deviceDelete, deviceEntries, devicePut, isUsageRecord, usageSummary, type Price, type UsageRecord } from '@/lib/workspace/device-store';
import { getMemoryEnabled, setMemoryEnabled, listMemory, searchMemory, saveMemory, deleteMemory as removeMemory, type Memory } from '@/lib/workspace/memory';
import { runDeviceCode } from '@/lib/workspace/run-code';
import { generateDeviceFile, type GeneratedFile } from '@/lib/workspace/generate-file';
import { readDeviceFile } from '@/lib/workspace/read-file';

type Pending = { requestId: string; token: string; name: string; args: Record<string, unknown>; conversationId?: string; owner: string; expiresAt: number };
type Tab = 'Code' | 'Files' | 'Memory' | 'Usage';
type Language = 'python' | 'javascript';
type StoredFile = { key: string; file: GeneratedFile };
const automaticTools = new Set(['generate_document', 'generate_presentation', 'generate_spreadsheet', 'generate_pdf', 'file_write', 'memory_get', 'memory_list', 'usage_tracker']);
const tabs = [
  { name: 'Code', icon: Terminal, description: 'A quiet place to calculate, experiment, and build.' },
  { name: 'Files', icon: FileText, description: 'Everything you create, ready to download.' },
  { name: 'Memory', icon: Brain, description: 'Keep the preferences and details that matter.' },
  { name: 'Usage', icon: Receipt, description: 'Understand your models, tokens, and estimated costs.' },
] as const;
const initialCode = { python: 'print(sum([1, 2, 3]))', javascript: 'console.log([1, 2, 3].reduce((sum, n) => sum + n, 0));' };
const fileAccept = '.pdf,.docx,.pptx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,.js,.jsx,.ts,.tsx,.py,.sql,.html,.css,.xml,.yaml,.yml,.log,image/*';
const emptyMemory = { key: '', value: '', tags: '' };
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
const operationTab = (name: string): Tab => name.startsWith('memory_') ? 'Memory' : ['usage_tracker', 'provider_router'].includes(name) ? 'Usage' : name === 'code_execution' ? 'Code' : 'Files';
const messageOf = (err: unknown) => err instanceof Error ? err.message : 'The operation failed. Please try again.';
const fileKind = (name: string) => name.split('.').at(-1)?.toUpperCase() || 'FILE';
const fileIcon = (name: string) => /\.(xlsx|xls|csv|tsv)$/i.test(name) ? FileSpreadsheet : /\.pptx$/i.test(name) ? Presentation : /\.(js|jsx|ts|tsx|py|html|css|json|sql)$/i.test(name) ? FileCode : FileText;
const formatSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;

export default function ClientToolsHost({ preview = false }: { preview?: boolean }) {
  const workspaceId = useId();
  const [open, setOpen] = useState(preview), [tab, setTab] = useState<Tab>('Files'), [owner, setOwner] = useState(preview ? 'preview' : '');
  const [pending, setPending] = useState<Pending[]>([]), [busy, setBusy] = useState(false), [mutating, setMutating] = useState(false);
  const [results, setResults] = useState<Partial<Record<Tab, string>>>({}), [error, setError] = useState('');
  const [language, setLanguage] = useState<Language>('python'), [codeDrafts, setCodeDrafts] = useState(initialCode);
  const [files, setFiles] = useState<StoredFile[]>([]), [memory, setMemory] = useState<Memory[]>([]), [memoryOn, setMemoryOn] = useState(true), [usage, setUsage] = useState<UsageRecord[]>([]);
  const [prices, setPrices] = useState<Record<string, Price>>({}), [rateDrafts, setRateDrafts] = useState<Record<string, { input: string; output: string }>>({}), [conversation, setConversation] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null), [fileSearch, setFileSearch] = useState(''), [fileFilter, setFileFilter] = useState('All'), [memorySearch, setMemorySearch] = useState('');
  const [memoryEditor, setMemoryEditor] = useState(false), [memoryDraft, setMemoryDraft] = useState(emptyMemory), [editingKey, setEditingKey] = useState('');
  const [deleteKey, setDeleteKey] = useState(''), [deleteFile, setDeleteFile] = useState(''), [savedRate, setSavedRate] = useState(''), [copied, setCopied] = useState(false);
  const mounted = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const dialog = useRef<HTMLDivElement>(null), panelScroll = useRef<HTMLDivElement>(null), accountRef = useRef(owner), running = useRef(false), processed = useRef(new Set<string>()), codeAbort = useRef<AbortController | null>(null);
  const reducedMotion = useReducedMotion();
  const active = pending.find(item => item.owner === owner), approval = active && !automaticTools.has(active.name), locked = busy || mutating || !!active;
  const output = results[tab] || '', code = codeDrafts[language];
  const setOutput = useCallback((target: Tab, text: string, account?: string) => {
    if (account && accountRef.current !== account) return;
    setResults(previous => ({ ...previous, [target]: text })); setCopied(false);
  }, []);
  const updateOwner = useCallback((account: string) => {
    if (accountRef.current === account) return;
    accountRef.current = account; codeAbort.current?.abort(); setOwner(account);
    setPending(previous => previous.filter(item => item.owner === account));
    setFiles([]); setMemory([]); setUsage([]); setPrices({}); setRateDrafts({}); setResults({});
    setMemoryOn(true); setMemoryEditor(false); setMemoryDraft(emptyMemory); setEditingKey(''); setDeleteKey(''); setDeleteFile(''); setSelectedFile(null); setConversation(''); setError('');
    setCodeDrafts(initialCode); setLanguage('python'); setFileSearch(''); setFileFilter('All'); setMemorySearch(''); setSavedRate(''); setCopied(false);
  }, []);
  useEffect(() => {
    const listener = (event: Event) => { const requested = (event as CustomEvent).detail?.tab; if (tabs.some(item => item.name === requested)) setTab(requested); setOpen(true); };
    window.addEventListener('void:open-workspace', listener); return () => window.removeEventListener('void:open-workspace', listener);
  }, []);
  useEffect(() => {
    if (preview) return;
    let live = true, authUpdated = false;
    void supabase.auth.getSession().then(({ data: { session } }) => { if (live && !authUpdated) updateOwner(session?.user.id || ''); }).catch(err => { if (live) setError(messageOf(err)); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { if (live) { authUpdated = true; updateOwner(session?.user.id || ''); } });
    return () => { live = false; subscription.unsubscribe(); };
  }, [preview, updateOwner]);
  const [runningCode, setRunningCode] = useState(false);
  const reload = useCallback(async (account = owner) => {
    if (!account) return;
    const [storedFiles, memories, records, storedPrices, enabled] = await Promise.all([deviceEntries<GeneratedFile>(account, 'file'), listMemory(account), deviceEntries<UsageRecord>(account, 'usage'), deviceEntries<Price>(account, 'price'), getMemoryEnabled(account)]);
    if (accountRef.current !== account) return;
    setFiles(storedFiles.map(entry => ({ key: entry.key, file: entry.value })).reverse());
    setMemory(memories.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))); setMemoryOn(enabled);
    setUsage(records.map(entry => entry.value).filter(isUsageRecord)); setPrices(Object.fromEntries(storedPrices.map(entry => [entry.key, entry.value])));
  }, [owner]);
  useEffect(() => { if (owner) void reload(owner).catch(err => { if (accountRef.current === owner) setError(messageOf(err)); }); }, [owner, open, reload]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => { setPending(previous => previous.filter(item => item.requestId !== active.requestId)); setError('This chat operation expired. Request it again; completed local results are still available.'); }, Math.max(0, active.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [active]);
  useEffect(() => {
    // Select the panel when a queued chat operation becomes active so its approval has the correct source picker.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (active) { setTab(operationTab(active.name)); setError(''); setSelectedFile(null); }
  }, [active]);
  useEffect(() => {
    if (preview) return;
    const listener = async (event: Event) => {
      const data = (event as CustomEvent).detail;
      if (!data || typeof data !== 'object') return;
      const { data: { session } } = await supabase.auth.getSession(); if (!session?.user.id) return;
      const account = session.user.id;
      if (data.userId !== account || accountRef.current !== account) return;
      if (data.type === 'usage_record') {
        const record = { ...data, conversationId: String(data.conversationId || ''), createdAt: new Date().toISOString() };
        if (!isUsageRecord(record)) return;
        await devicePut(account, 'usage', record.id, record); await reload(account);
      } else if (data.type === 'client_tool' && typeof data.requestId === 'string' && typeof data.name === 'string' && typeof data.token === 'string' && data.args && typeof data.args === 'object') {
        setPending(previous => previous.some(item => item.requestId === data.requestId) ? previous : [...previous, { ...data, owner: account, expiresAt: data.expiresAt || Date.now() + 120000 }]);
        if (!automaticTools.has(data.name)) setOpen(true);
      }
    };
    const safe = (event: Event) => { void listener(event).catch(err => setError(messageOf(err))); };
    window.addEventListener('void:workspace-event', safe); return () => window.removeEventListener('void:workspace-event', safe);
  }, [preview, reload]);
  useEffect(() => {
    if (!open || !owner || !mounted) return;
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; dialog.current?.focus();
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
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key); if (previous?.isConnected) previous.focus(); };
  }, [open, owner, mounted]);
  useEffect(() => () => codeAbort.current?.abort(), []);
  useEffect(() => { panelScroll.current?.scrollTo({ top: 0 }); }, [tab]);
  const headers = useCallback(async (account = owner) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session || session.user.id !== account || accountRef.current !== account) throw new Error('Your account changed. Sign in again before running this operation.');
    return { 'Content-Type': 'application/json', 'x-void-user-token': session.access_token };
  }, [owner]);
  const reply = useCallback(async (operation: Pending, content: string, operationError?: string) => {
    if (operation.owner !== accountRef.current) throw new Error('This operation belongs to a different account.');
    const response = await fetch('/api/client-tool', { method: 'POST', headers: await headers(operation.owner), body: JSON.stringify({ requestId: operation.requestId, token: operation.token, content: content.slice(0, 100000), error: operationError }) });
    if (!response.ok) throw new Error('This chat operation expired. The local result is still available here.');
    setPending(previous => previous.filter(item => item.requestId !== operation.requestId));
  }, [headers]);
  const chooseData = useCallback(async (file: File | null) => {
    if (!file) throw new Error('Choose the source file first.');
    if (file.size > 15000000) throw new Error('Choose a file smaller than 15 MB.');
    return await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Could not read the selected file.')); reader.readAsDataURL(file); });
  }, []);
  const execute = useCallback(async (manualName?: string) => {
    if (running.current || mutating || !owner) return;
    running.current = true; setBusy(true); setError('');
    const operation = active, account = owner, name = operation?.name || manualName || 'code_execution', args = operation?.args || { code, language }, target = operationTab(name);
    setOutput(target, '');
    try {
      if (operation && (operation.owner !== account || operation.expiresAt <= Date.now())) throw new Error('This operation has expired or belongs to another account. Request it again.');
      if (!preview) await headers(account);
      let result = '';
      if (name === 'code_execution') {
        const controller = new AbortController(); codeAbort.current = controller; setRunningCode(true);
        result = await runDeviceCode(String(args.code), String(args.language || 'python'), text => { if (accountRef.current === account) setOutput(target, text); }, controller.signal);
      } else if (name === 'file_write' || name.startsWith('generate_') && name !== 'generate_image') {
        const file = await generateDeviceFile(name, args), id = crypto.randomUUID(); await devicePut(account, 'file', id, file);
        result = `${file.summary}\n\n[Download ${file.filename.replace(/[\[\]\\]/g, '')}](#void-file-${id})`;
      } else if (name.startsWith('memory_')) {
        if (args.key !== undefined && typeof args.key !== 'string' || args.query !== undefined && typeof args.query !== 'string') throw new Error('Memory names and searches must be text.');
        if (name === 'memory_set') {
          if (typeof args.key !== 'string' || typeof args.value !== 'string' || args.tags !== undefined && typeof args.tags !== 'string') throw new Error('Supply a memory name and content as text.');
          const item = await saveMemory(account, { key: args.key, value: args.value, tags: args.tags }); result = `Saved memory “${item.key}” on this device.`;
        } else if (name === 'memory_delete') { if (typeof args.key !== 'string') throw new Error('Supply the memory name to delete.'); await removeMemory(account, args.key); result = `Deleted memory “${args.key}”.`; }
        else { const enabled = await getMemoryEnabled(account); const entries = name === 'memory_list' ? await listMemory(account) : await searchMemory(account, { key: args.key as string | undefined, query: args.query as string | undefined }); result = JSON.stringify({ enabled, storage: 'device/account IndexedDB', cloudSync: false, ...(enabled ? { entries } : { count: entries.length, message: 'Memory is off. Enable it in Workspace to recall details.' }) }); }
      } else if (name === 'usage_tracker') {
        const records = (await deviceEntries<UsageRecord>(account, 'usage')).map(entry => entry.value).filter(record => record.conversationId === String(operation?.conversationId || ''));
        const rates = await deviceEntries<Price>(account, 'price'); result = JSON.stringify(usageSummary(records, Object.fromEntries(rates.map(entry => [entry.key, entry.value]))));
      } else if (name === 'provider_router') { localStorage.setItem(`void:routing:${account}`, String(args.modelId)); result = 'Saved this connected-model preference. It applies to your next message.'; }
      else if (name === 'file_read') {
        if (!selectedFile) throw new Error('Choose the source file first.');
        if (selectedFile.size > 15000000) throw new Error('Choose a file smaller than 15 MB.');
        const localText = await readDeviceFile(selectedFile);
        if (localText !== null) result = `${selectedFile.name}\n\n${localText}`;
        else {
          if (preview) throw new Error('This file requires your connected service. Open Workspace from your signed-in account to read it.');
          const data = await chooseData(selectedFile);
          const response = await fetch('/api/file-read', { method: 'POST', headers: await headers(account), body: JSON.stringify({ attachment: { name: selectedFile.name, type: selectedFile.type || 'application/octet-stream', base64: data.split(',')[1] } }) });
          const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not read this file.');
          result = `${selectedFile.name}\n\n${body.content}${body.truncated ? '\n[Preview truncated at 95,000 characters.]' : ''}`;
        }
      } else if (name === 'generate_image' || name === 'edit_image') {
        const image = name === 'edit_image' ? args.sourceImage || await chooseData(selectedFile) : undefined;
        const response = await fetch('/api/generate-image', { method: 'POST', headers: await headers(account), body: JSON.stringify({ prompt: args.prompt, model: 'Auto', image }) });
        const body = await response.json(); if (!response.ok) throw new Error(body.error || 'The image service failed.');
        const url = body.url || body.imageUrl; if (!url) throw new Error('The image service returned no image.');
        result = `${body.notice || ''}\n${name === 'edit_image' ? 'Edited' : 'Generated'} image: ![${name === 'edit_image' ? 'Edited' : 'Generated'} image](${url})`;
      } else throw new Error('This workspace tool is unsupported.');
      if (accountRef.current === account) { setOutput(target, result); await reload(account); }
      if (operation) await reply(operation, result);
    } catch (err) {
      const message = messageOf(err);
      if (accountRef.current === account) {
        if (name === 'code_execution') setOutput(target, message === 'Execution stopped.' ? message : '', account);
        setError(message === 'Execution stopped.' ? '' : message);
      }
      if (operation) { try { await reply(operation, message, 'workspace_failed'); } catch { /* Completed local results remain available. */ } }
    } finally { codeAbort.current = null; setRunningCode(false); running.current = false; setBusy(false); }
  }, [active, owner, mutating, preview, code, language, selectedFile, headers, reload, reply, setOutput, chooseData]);
  useEffect(() => {
    if (!active || busy || mutating || running.current || !automaticTools.has(active.name) || processed.current.has(active.requestId)) return;
    processed.current.add(active.requestId); void execute();
  }, [active, busy, mutating, execute]);
  const localAction = async (action: (account: string) => Promise<void>) => {
    if (locked) return;
    const account = owner; setMutating(true); setError('');
    try { if (!preview) await headers(account); await action(account); await reload(account); }
    catch (err) { if (accountRef.current === account) setError(messageOf(err)); }
    finally { setMutating(false); }
  };
  const decline = async () => {
    if (!active || busy) return; setBusy(true);
    try { await reply(active, 'The user declined this operation. No action was performed.', 'user_declined'); }
    catch (err) { setError(messageOf(err)); } finally { setBusy(false); }
  };
  const previewFiles = () => localAction(async account => {
    for (const name of ['generate_document', 'generate_presentation', 'generate_spreadsheet', 'generate_pdf']) {
      const file = await generateDeviceFile(name, { title: 'VOID sample', sections: [{ heading: 'Results', text: 'Local generator verification.', table: [['Category', 'Value'], ['A', '12'], ['B', '27']] }], slides: [{ title: 'Overview', text: 'Local generator verification.', notes: 'Explain the sample.' }, { title: 'Comparison', chart: { type: 'bar', labels: ['A', 'B'], values: [12, 27] } }], sheets: [{ name: 'Values', rows: [['Category', 'Value'], ['A', 12], ['B', 27], ['Total', { formula: 'SUM(B2:B3)', result: 39 }]], chart: { type: 'bar', labels: ['A', 'B'], values: [12, 27] } }] });
      await devicePut(account, 'file', `preview-${name}`, file);
    }
    setOutput('Files', 'Created four sample files.', account);
  });
  const previewUsage = () => localAction(async account => {
    await devicePut(account, 'usage', 'preview-usage-1', { id: 'preview-usage-1', providerId: 'Example provider', modelId: 'Example model', conversationId: 'Sample conversation', inputTokens: 1200, outputTokens: 650, estimated: false, createdAt: new Date().toISOString() });
    setOutput('Usage', 'Sample usage loaded. These are illustrative counts.', account);
  });
  const saveDraft = () => localAction(async account => {
    const item = await saveMemory(account, memoryDraft);
    if (accountRef.current !== account) return;
    setMemoryEditor(false); setEditingKey(''); setOutput('Memory', `Saved “${item.key}”.`, account); setMemoryDraft(emptyMemory);
  });
  const saveScript = () => localAction(async account => {
    const file = await generateDeviceFile('file_write', { filename: `void-script.${language === 'python' ? 'py' : 'js'}`, content: code });
    await devicePut(account, 'file', crypto.randomUUID(), file); setOutput('Code', 'Script saved to Files.', account);
  });
  const saveRates = (key: string) => localAction(async account => {
    const draft = rateDrafts[key], price = draft ? { input: draft.input.trim() ? Number(draft.input) : NaN, output: draft.output.trim() ? Number(draft.output) : NaN } : prices[key];
    if (!price || !Number.isFinite(price.input) || !Number.isFinite(price.output) || price.input < 0 || price.output < 0) throw new Error('Enter both non-negative token prices.');
    await devicePut(account, 'price', key, price);
    if (accountRef.current !== account) return;
    setSavedRate(key);
    setRateDrafts(previous => { const next = { ...previous }; delete next[key]; return next; });
  });
  const switchTab = (name: Tab) => { setTab(name); setError(''); setCopied(false); };
  const tabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault(); switchTab(tabs[next].name); document.getElementById(`${workspaceId}-tab-${tabs[next].name}`)?.focus();
  };
  const copyOutput = async () => { try { await navigator.clipboard.writeText(output); setCopied(true); } catch { setError('Could not copy. Select the result text and copy it manually.'); } };
  const displayedFiles = files.filter(({ file }) => (fileFilter === 'All' || fileKind(file.filename) === fileFilter) && `${file.filename} ${file.summary}`.toLowerCase().includes(fileSearch.toLowerCase()));
  const displayedMemory = memory.filter(item => `${item.key} ${item.value} ${item.tags}`.toLowerCase().includes(memorySearch.toLowerCase()));
  const visibleUsage = conversation ? usage.filter(record => record.conversationId === conversation) : usage, totals = usageSummary(visibleUsage, prices);
  const conversations = [...new Set(usage.map(record => record.conversationId).filter(Boolean))];
  const exportUsage = () => {
    const cell = (value: string | number | boolean) => `"${String(value).replace(/"/g, '""')}"`;
    const content = [['Provider', 'Model', 'Conversation', 'Input tokens', 'Output tokens', 'Estimated'], ...visibleUsage.map(record => [record.providerId, record.modelId, record.conversationId, record.inputTokens, record.outputTokens, record.estimated])].map(row => row.map(cell).join(',')).join('\r\n');
    downloadDeviceFile({ filename: 'void-usage.csv', blob: new Blob([content], { type: 'text/csv;charset=utf-8' }), summary: 'Usage records' });
  };
  if (!owner || !mounted) return null;
  const button = 'inline-flex items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-500';
  const secondary = `${button} border border-black/10 bg-white hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[.025] dark:hover:bg-white/[.07]`;
  const primary = `${button} bg-neutral-900 text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white`;
  const input = 'w-full rounded-xl border border-black/10 bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-neutral-500 dark:border-white/10 dark:bg-white/[.025] dark:focus:border-neutral-500';
  const card = 'rounded-2xl border border-black/10 bg-white p-4 dark:border-white/10 dark:bg-white/[.02] sm:p-5', muted = 'text-neutral-500 dark:text-neutral-400';
  const empty = (Icon: typeof FileText, title: string, description: string) => <div className="flex flex-col items-center rounded-2xl border border-dashed border-black/10 px-5 py-12 text-center dark:border-white/10"><span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-black/[.035] dark:bg-white/5"><Icon size={22} strokeWidth={1.5} className={muted} /></span><h3 className="text-sm font-medium">{title}</h3><p className={`mt-2 max-w-sm text-xs leading-relaxed ${muted}`}>{description}</p></div>;
  return createPortal(<AnimatePresence>{open && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reducedMotion ? 0 : .18 }} className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-2 backdrop-blur-sm sm:p-6" onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
    <motion.div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={`${workspaceId}-title`} initial={{ opacity: 0, y: reducedMotion ? 0 : 12, scale: reducedMotion ? 1 : .98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: reducedMotion ? 0 : 8, scale: reducedMotion ? 1 : .98 }} transition={{ duration: reducedMotion ? 0 : .2 }} className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-black/10 bg-[#fafafa] text-neutral-900 shadow-2xl outline-none dark:border-white/10 dark:bg-[#1c1c1c] dark:text-neutral-100">
      <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-5 pt-6 sm:px-7"><div className="flex min-w-0 items-center gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900"><Briefcase size={21} strokeWidth={1.5} /></span><div><h2 id={`${workspaceId}-title`} className="text-xl font-semibold tracking-tight">Workspace</h2><p className={`mt-1 text-xs ${muted}`}>Your tools. Your files. Your space.</p></div></div><div className="flex items-center gap-2"><span className={`hidden items-center gap-1.5 rounded-full border border-black/10 px-2.5 py-1.5 text-[10px] dark:border-white/10 sm:flex ${muted}`}><ShieldCheck size={12} />On this device</span><button aria-label="Close workspace" onClick={() => setOpen(false)} className={`${button} size-9 shrink-0 p-0 hover:bg-black/5 dark:hover:bg-white/5`}><X size={18} /></button></div></header>
      <nav role="tablist" className="mx-5 mb-5 grid shrink-0 grid-cols-4 gap-1 rounded-2xl border border-black/5 bg-black/[.025] p-1 dark:border-white/5 dark:bg-black/20 sm:mx-7" aria-label="Workspace sections">{tabs.map(({ name, icon: Icon }, index) => <button key={name} id={`${workspaceId}-tab-${name}`} role="tab" aria-selected={name === tab} aria-controls={`${workspaceId}-panel-${name}`} tabIndex={name === tab ? 0 : -1} onKeyDown={event => tabKey(event, index)} onClick={() => switchTab(name)} className={`relative flex min-w-0 items-center justify-center gap-2 rounded-xl px-1 py-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-500 sm:text-sm ${name === tab ? 'text-neutral-900 dark:text-white' : `${muted} hover:text-neutral-900 dark:hover:text-white`}`}>
        {name === tab && <motion.span layoutId={`workspace-tab-${workspaceId}`} transition={{ duration: reducedMotion ? 0 : .2 }} className="absolute inset-0 rounded-xl bg-white shadow-sm dark:bg-[#343434]" />}<Icon size={15} className="relative hidden shrink-0 min-[380px]:block" /><span className="relative">{name}</span></button>)}</nav>
      <div ref={panelScroll} className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-7">
        {approval && <section className={`${card} mb-5`}><div className="mb-2 flex items-center gap-2 text-sm font-medium"><ShieldCheck size={17} />Review {active.name.replace(/_/g, ' ')}</div><p className={`text-xs leading-relaxed ${muted}`}>{['generate_image', 'edit_image', 'file_read'].includes(active.name) ? 'This action may send selected content to your connected service and incur its charges.' : 'Review this action before VOID runs it on your device.'}</p>{active.name === 'code_execution' ? <pre className="my-3 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-black/[.035] p-3 text-xs dark:bg-black/20">{String(active.args.code || '')}</pre> : <p className="my-3 break-words text-sm">{String(active.args.prompt || active.args.value || active.args.key || active.args.modelId || 'Choose the source file to continue.').slice(0, 2000)}</p>}
          {(active.name === 'file_read' || active.name === 'edit_image' && !active.args.sourceImage) && <label className={`${secondary} mb-3 max-w-full cursor-pointer`}><Upload size={15} /><span className="truncate">{selectedFile?.name || 'Choose source file'}</span><input aria-label="Choose source file" disabled={busy} className="sr-only" type="file" accept={active.name === 'edit_image' ? 'image/*' : fileAccept} onChange={event => setSelectedFile(event.target.files?.[0] || null)} /></label>}
          <div className="flex flex-wrap gap-2"><button disabled={busy || mutating} onClick={() => void execute()} className={primary}>{busy ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" /> : <Play size={15} />}{busy ? 'Working…' : 'Approve and run'}</button><button disabled={busy} onClick={() => void decline()} className={secondary}>Decline</button>{busy && runningCode && <button onClick={() => codeAbort.current?.abort()} className={secondary}><Square size={13} />Stop</button>}</div>
        </section>}
        <motion.section key={tab} role="tabpanel" id={`${workspaceId}-panel-${tab}`} aria-labelledby={`${workspaceId}-tab-${tab}`} initial={{ opacity: 0, y: reducedMotion ? 0 : 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : .16 }}>
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-base font-semibold tracking-tight">{tab === 'Code' ? 'Code playground' : tab === 'Files' ? 'Your files' : tab === 'Memory' ? 'Personal memory' : 'Usage overview'}</h3><p className={`mt-1 text-xs leading-relaxed ${muted}`}>{tabs.find(item => item.name === tab)?.description}</p></div>{tab === 'Files' && <span className={`text-xs ${muted}`}>{files.length} file{files.length === 1 ? '' : 's'} · {formatSize(files.reduce((sum, entry) => sum + entry.file.blob.size, 0))}</span>}{tab === 'Memory' && <span className={`text-xs ${muted}`}>{memory.length} saved</span>}</div>
          {tab === 'Code' && !approval && <div className="space-y-4"><div className="overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#171717]"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 px-3 py-2.5 dark:border-white/5"><div className="flex gap-1">{(['python', 'javascript'] as const).map(value => <button key={value} aria-label={`Use ${value}`} aria-pressed={language === value} disabled={locked} onClick={() => setLanguage(value)} className={`${button} px-3 py-1.5 ${language === value ? 'bg-black/[.06] dark:bg-white/10' : muted}`}>{value === 'python' ? 'Python' : 'JavaScript'}</button>)}</div><span className={`text-[10px] ${muted}`}>Isolated runtime</span></div>
            <textarea aria-label="Code to run" spellCheck={false} disabled={locked} value={code} maxLength={30000} onChange={event => setCodeDrafts(previous => ({ ...previous, [language]: event.target.value }))} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !locked && code.trim()) { event.preventDefault(); void execute(); } }} rows={10} className="min-h-52 w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-7 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-500 sm:p-5" /><div className={`flex flex-wrap items-center justify-between gap-2 border-t border-black/5 px-4 py-3 text-[10px] dark:border-white/5 ${muted}`}><span>Standard libraries · 30-second limit</span><span>{code.length.toLocaleString()} / 30,000</span></div></div>
            <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2"><button disabled={locked || !code.trim()} className={secondary} onClick={() => void saveScript()}><FileCode size={14} />Save to Files</button><button disabled={locked} className={`${button} ${muted}`} onClick={() => { setCodeDrafts(previous => ({ ...previous, [language]: initialCode[language] })); setOutput('Code', ''); }}>Reset</button></div>{busy && runningCode ? <button onClick={() => codeAbort.current?.abort()} className={secondary}><Square size={13} />Stop execution</button> : <button disabled={locked || !code.trim()} onClick={() => void execute()} className={primary}><Play size={14} />Run code<span className="ml-1 hidden text-[10px] opacity-50 sm:inline">Ctrl ↵</span></button>}</div>
          </div>}
          {tab === 'Files' && <div className="space-y-4">
            <div className="flex flex-wrap gap-2"><label className="relative min-w-0 flex-1 basis-full sm:basis-auto"><Search size={15} className={`pointer-events-none absolute left-3 top-3 ${muted}`} /><input aria-label="Search files" placeholder="Search your files" value={fileSearch} onChange={event => setFileSearch(event.target.value)} className={`${input} pl-9`} /></label><VoidSelect containerClassName="w-28 max-w-full shrink-0" aria-label="Filter file type" value={fileFilter} onChange={event => setFileFilter(event.target.value)} className={input}><option>All</option>{[...new Set(files.map(entry => fileKind(entry.file.filename)))].sort().map(kind => <option key={kind}>{kind}</option>)}</VoidSelect><button aria-label="Refresh workspace files" disabled={busy || mutating} onClick={() => void reload().catch(err => setError(messageOf(err)))} className={secondary}><RefreshCw size={14} /></button></div>
            {displayedFiles.length ? <div className="overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[.02]">{displayedFiles.map(({ key, file }) => { const Icon = fileIcon(file.filename); return <div key={key} className="border-b border-black/5 p-4 last:border-0 dark:border-white/5"><div className="flex flex-wrap items-start gap-3 sm:flex-nowrap"><span className="hidden size-10 shrink-0 sm:flex items-center justify-center rounded-xl bg-black/[.04] dark:bg-white/5"><Icon size={19} strokeWidth={1.5} className={muted} /></span><div className="min-w-0 flex-1"><h4 className="break-words text-sm font-medium">{file.filename}</h4><p className={`mt-1 break-words text-xs leading-relaxed ${muted}`}>{file.summary}</p><p className={`mt-2 text-[10px] ${muted}`}>{fileKind(file.filename)} · {formatSize(file.blob.size)}</p></div><div className="flex w-full shrink-0 justify-end gap-1 sm:w-auto"><button aria-label={`Download ${file.filename}`} onClick={() => downloadDeviceFile(file)} className={`${button} p-2 hover:bg-black/5 dark:hover:bg-white/5`}><Download size={15} /></button><button aria-label={`Delete file ${file.filename}`} disabled={locked} onClick={() => setDeleteFile(key)} className={`${button} p-2 ${muted} hover:bg-black/5 dark:hover:bg-white/5`}><Trash2 size={15} /></button></div></div>{deleteFile === key && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 text-xs dark:border-white/5"><span className={muted}>Remove this file from this device?</span><button disabled={locked} className={secondary} onClick={() => void localAction(async account => { await deviceDelete(account, 'file', key); setDeleteFile(''); })}>Delete file</button><button disabled={locked} className={button} onClick={() => setDeleteFile('')}>Cancel</button></div>}</div>; })}</div> : empty(FileText, files.length ? 'No matching files' : 'Make something worth keeping', files.length ? 'Try another search or file type.' : 'Ask VOID for a document, presentation, spreadsheet, or PDF. Your downloads will be collected here.')}
            {preview && <button disabled={locked} className={secondary} onClick={() => void previewFiles()}>{mutating ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Plus size={14} />}Generate sample files</button>}
            {!active && <section className={card}><div className="mb-3 flex items-center gap-2"><Upload size={16} className={muted} /><h4 className="text-sm font-medium">Read a file</h4></div><p className={`mb-4 text-xs leading-relaxed ${muted}`}>Text, Word, PowerPoint, and Excel are read on this device. PDFs and images may use your connected service. Up to 15 MB.</p><div className="flex flex-wrap gap-2"><label className={`${secondary} min-w-0 max-w-full cursor-pointer`}><Upload size={14} /><span className="truncate">{selectedFile?.name || 'Choose file'}</span><input aria-label="Choose file to read" disabled={locked} className="sr-only" type="file" accept={fileAccept} onChange={event => { setSelectedFile(event.target.files?.[0] || null); setError(''); }} /></label><button disabled={!selectedFile || locked} onClick={() => void execute('file_read')} className={primary}>{busy ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <FileText size={14} />}Read file</button>{selectedFile && <button disabled={locked} aria-label="Clear selected file" className={button} onClick={() => setSelectedFile(null)}><X size={14} /></button>}</div></section>}
          </div>}
          {tab === 'Memory' && <div className="space-y-4">
            <section className={card}><div className="flex items-center justify-between gap-4"><div><h4 className="flex items-center gap-2 text-sm font-medium"><Brain size={16} />Memory is {memoryOn ? 'on' : 'off'}</h4><p className={`mt-2 text-xs leading-relaxed ${muted}`}>{memoryOn ? 'VOID can save and recall details you choose to remember.' : 'New memories and recall are paused. Your saved entries remain here.'}</p></div><button role="switch" aria-checked={memoryOn} aria-label="Enable memory" disabled={locked} onClick={() => void localAction(account => setMemoryEnabled(account, !memoryOn))} className={`relative h-6 w-11 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-500 focus-visible:ring-offset-2 disabled:opacity-40 ${memoryOn ? 'bg-neutral-900 dark:bg-neutral-100' : 'bg-neutral-300 dark:bg-neutral-600'}`}><span className={`absolute left-0.5 top-0.5 size-5 rounded-full shadow-sm transition-transform motion-reduce:transition-none ${memoryOn ? 'translate-x-5 bg-white dark:bg-neutral-900' : 'translate-x-0 bg-white'}`} /></button></div><p className={`mt-4 border-t border-black/5 pt-3 text-[10px] leading-relaxed dark:border-white/5 ${muted}`}>Private to this account and browser. Memory stays on this device; matching details are shared with your connected model when recalled.</p></section>
            <div className="flex flex-wrap gap-2"><label className="relative min-w-0 flex-1 basis-full sm:basis-auto"><Search size={15} className={`pointer-events-none absolute left-3 top-3 ${muted}`} /><input aria-label="Search memories" placeholder="Search saved memories" value={memorySearch} onChange={event => setMemorySearch(event.target.value)} className={`${input} pl-9`} /></label><button disabled={locked || !memoryOn} className={primary} onClick={() => { setMemoryEditor(true); setEditingKey(''); setMemoryDraft(emptyMemory); }}><Plus size={14} />Add memory</button></div>
            {memoryEditor && <form className={`${card} space-y-3`} onSubmit={event => { event.preventDefault(); void saveDraft(); }}><h4 className="text-sm font-medium">{editingKey ? 'Edit memory' : 'New memory'}</h4><label className={`block text-xs ${muted}`}>Name<input aria-label="Memory name" required maxLength={120} disabled={locked || !!editingKey || !memoryOn} value={memoryDraft.key} onChange={event => setMemoryDraft(previous => ({ ...previous, key: event.target.value }))} placeholder="e.g. Preferred writing style" className={`${input} mt-1.5 text-neutral-900 dark:text-neutral-100`} /></label><label className={`block text-xs ${muted}`}>What should VOID remember?<textarea aria-label="Memory content" required maxLength={10000} disabled={locked || !memoryOn} rows={3} value={memoryDraft.value} onChange={event => setMemoryDraft(previous => ({ ...previous, value: event.target.value }))} placeholder="Keep responses concise and use plain language." className={`${input} mt-1.5 resize-y text-neutral-900 dark:text-neutral-100`} /></label><label className={`block text-xs ${muted}`}>Tags <span className="opacity-70">(optional)</span><input aria-label="Memory tags" maxLength={300} disabled={locked || !memoryOn} value={memoryDraft.tags} onChange={event => setMemoryDraft(previous => ({ ...previous, tags: event.target.value }))} placeholder="Writing, preferences" className={`${input} mt-1.5 text-neutral-900 dark:text-neutral-100`} /></label><div className="flex gap-2"><button type="submit" disabled={locked || !memoryOn || !memoryDraft.key.trim() || !memoryDraft.value.trim()} className={primary}>{mutating ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <Check size={14} />}Save memory</button><button type="button" disabled={mutating} className={secondary} onClick={() => setMemoryEditor(false)}>Cancel</button></div></form>}
            {displayedMemory.length ? displayedMemory.map(item => <section key={item.key} className={card}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words text-sm font-medium">{item.key}</h4><p className={`mt-1 text-[10px] ${muted}`}>Updated {Number.isFinite(Date.parse(item.updatedAt)) ? new Date(item.updatedAt).toLocaleDateString() : 'on this device'}</p></div><div className="flex shrink-0 gap-1"><button aria-label={`Edit memory ${item.key}`} disabled={locked || !memoryOn} className={`${button} p-2 ${muted}`} onClick={() => { setEditingKey(item.key); setMemoryDraft({ key: item.key, value: item.value, tags: item.tags }); setMemoryEditor(true); }}><Pencil size={14} /></button><button aria-label={`Delete memory ${item.key}`} disabled={locked} onClick={() => setDeleteKey(item.key)} className={`${button} p-2 ${muted}`}><Trash2 size={14} /></button></div></div><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">{item.value}</p>{item.tags && <p className={`mt-3 break-words text-[11px] ${muted}`}>{item.tags}</p>}{deleteKey === item.key && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 text-xs dark:border-white/5"><span className={muted}>Delete this memory?</span><button disabled={locked} className={secondary} onClick={() => void localAction(async account => { await removeMemory(account, item.key); setDeleteKey(''); })}>Delete memory</button><button className={button} onClick={() => setDeleteKey('')}>Cancel</button></div>}</section>) : empty(Brain, memory.length ? 'No matching memories' : 'A little context goes a long way', memory.length ? 'Try searching for a name, detail, or tag.' : 'Add a useful preference here, or ask VOID to remember it in chat.')}
          </div>}
          {tab === 'Usage' && <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><label className={`flex min-w-0 items-center gap-2 text-xs ${muted}`}><span className="shrink-0">Scope</span><VoidSelect containerClassName="min-w-0 max-w-56 flex-1" aria-label="Usage conversation" value={conversation} onChange={event => setConversation(event.target.value)} className={`${input} max-w-56 text-xs text-neutral-900 dark:text-neutral-100`}><option value="">All conversations</option>{conversations.map(id => <option key={id} value={id}>{id === 'Sample conversation' ? id : `Conversation ${id.slice(0, 8)}`}</option>)}</VoidSelect></label><button disabled={!visibleUsage.length} className={secondary} onClick={exportUsage}><Download size={14} />Export CSV</button></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{[{ label: 'Input tokens', value: totals.inputTokens.toLocaleString() }, { label: 'Output tokens', value: totals.outputTokens.toLocaleString() }, { label: 'Estimated cost', value: totals.estimatedCostUsd === null ? '—' : `$${totals.estimatedCostUsd.toFixed(6)}` }].map(stat => <section key={stat.label} className={`${card} min-w-0 last:col-span-2 sm:last:col-span-1`}><p className={`text-[11px] ${muted}`}>{stat.label}</p><p className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">{stat.value}</p></section>)}</div>
            {totals.models.map(row => { const key = `${row.provider}/${row.model}`, draft = rateDrafts[key] || { input: Number.isFinite(prices[key]?.input) ? String(prices[key].input) : '', output: Number.isFinite(prices[key]?.output) ? String(prices[key].output) : '' }; return <section key={key} className={card}><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words text-sm font-medium">{row.model}</h4><p className={`mt-1 break-words text-xs ${muted}`}>{row.provider} · {row.estimated ? 'Estimated tokens' : 'Provider reported'}</p></div><span className={`text-xs ${muted}`}>{row.estimatedCostUsd === null ? 'Rates needed' : `$${row.estimatedCostUsd.toFixed(6)}`}</span></div><p className={`mt-3 text-xs ${muted}`}>{row.inputTokens.toLocaleString()} input · {row.outputTokens.toLocaleString()} output</p><div className="mt-4 flex flex-wrap items-end gap-3">{(['input', 'output'] as const).map(direction => <label key={direction} className={`min-w-28 flex-1 text-[11px] ${muted}`}>{direction === 'input' ? 'Input' : 'Output'} USD / 1M<input type="number" min="0" step="any" disabled={locked} aria-label={`${direction === 'input' ? 'Input' : 'Output'} price for ${key}`} value={draft[direction]} onChange={event => { const value = event.target.value; setSavedRate(''); setRateDrafts(previous => ({ ...previous, [key]: { ...draft, [direction]: value } })); }} placeholder="0.00" className={`${input} mt-1.5 min-w-0 text-neutral-900 dark:text-neutral-100`} /></label>)}<button disabled={locked} className={secondary} onClick={() => void saveRates(key)}>{savedRate === key ? <Check size={14} /> : null}{savedRate === key ? 'Saved' : 'Save rates'}</button></div></section>; })}
            {!totals.models.length && empty(Receipt, 'A clearer picture of your usage', 'Token records appear after an AI response. Add your provider’s rates to calculate an estimate.')}
            {preview && <button disabled={locked} className={secondary} onClick={() => void previewUsage()}><Plus size={14} />Load sample usage</button>}
            <p className={`text-[10px] leading-relaxed ${muted}`}>{totals.disclosure}</p><button disabled={locked} className={`${button} ${muted}`} onClick={() => { try { localStorage.removeItem(`void:routing:${owner}`); setOutput('Usage', 'Provider settings will apply to your next message.'); } catch (err) { setError(messageOf(err)); } }}>Reset model preference</button>
          </div>}
        </motion.section>
        {output && <section className="mt-5 overflow-hidden rounded-2xl border border-black/10 dark:border-white/10"><div className="flex items-center justify-between gap-2 border-b border-black/5 bg-white px-4 py-2.5 dark:border-white/5 dark:bg-white/[.025]"><h3 className={`text-[11px] font-medium ${muted}`}>{busy && (active ? operationTab(active.name) === tab : runningCode && tab === 'Code') ? 'Progress' : 'Result'}</h3><div className="flex gap-1"><button aria-label="Copy result" onClick={() => void copyOutput()} className={`${button} px-2 py-1.5 ${muted}`}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button><button aria-label="Clear result" disabled={busy} onClick={() => setOutput(tab, '')} className={`${button} px-2 py-1.5 ${muted}`}><X size={13} /></button></div></div><pre role="status" className="max-h-64 overflow-auto whitespace-pre-wrap break-words bg-white p-4 font-mono text-xs leading-relaxed dark:bg-[#171717]">{output}</pre></section>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-black/10 bg-white p-3 text-xs leading-relaxed dark:border-white/10 dark:bg-white/[.03]">{error}</p>}
      </div>
      <footer className={`flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-black/5 px-5 py-3 text-[10px] dark:border-white/5 sm:px-7 ${muted}`}><span className="flex items-center gap-1.5"><ShieldCheck size={12} />Account-scoped storage on this browser</span><span>Memory {memoryOn ? 'on' : 'off'} · Download files to keep a copy</span></footer>
    </motion.div>
  </motion.div>}</AnimatePresence>, document.body);
}
