export type DeviceEntry<T = unknown> = { id: string; owner: string; kind: string; key: string; value: T };
type StoredEntry<T> = Omit<DeviceEntry<T>, 'key'> & { key?: string };

function namespace(owner: string, kind: string) {
  if (!owner.trim()) throw new Error('Sign in before using device storage.');
  if (!kind.trim()) throw new Error('Choose a device storage collection.');
  // Escaping namespace separators avoids one account overwriting another.
  // Ordinary account UUIDs retain their existing IDs and downloadable file links.
  return `${encodeURIComponent(owner)}:${encodeURIComponent(kind)}:`;
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Device storage is unavailable in this browser.'));
      return;
    }
    let settled = false;
    const request = indexedDB.open('void-device-workspace', 2);
    request.onupgradeneeded = () => {
      const store = request.result.objectStoreNames.contains('entries')
        ? request.transaction!.objectStore('entries')
        : request.result.createObjectStore('entries', { keyPath: 'id' });
      if (!store.indexNames.contains('owner-kind')) store.createIndex('owner-kind', ['owner', 'kind']);
    };
    request.onsuccess = () => {
      if (settled) { request.result.close(); return; }
      settled = true;
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => { settled = true; reject(new Error('Device storage is unavailable.')); };
    request.onblocked = () => {
      settled = true;
      reject(new Error('Another VOID tab is blocking device storage. Close it and try again.'));
    };
  });
}

async function storageRequest<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>, message: string): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('entries', mode);
      const request = action(transaction.objectStore('entries'));
      let result: T;
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(new Error(message));
      // A successful request can still be rolled back. Publish only a committed result.
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(new Error(message));
      transaction.onabort = () => reject(new Error(`${message} The storage transaction was cancelled.`));
    });
  } finally { db.close(); }
}

export async function deviceEntries<T>(owner: string, kind: string): Promise<DeviceEntry<T>[]> {
  const prefix = namespace(owner, kind);
  // Avoid cloning every file Blob and every account's usage history to read one collection.
  const entries = await storageRequest<StoredEntry<T>[]>('readonly', store => store.index('owner-kind').getAll([owner, kind]), 'Could not read device storage.');
  return entries.filter(entry => entry.owner === owner && entry.kind === kind && typeof entry.id === 'string').map(entry => ({
    ...entry,
    key: entry.key ?? entry.id.slice(entry.id.startsWith(prefix) ? prefix.length : `${owner}:${kind}:`.length),
  }));
}

export async function devicePut(owner: string, kind: string, key: string, value: unknown): Promise<void> {
  const prefix = namespace(owner, kind);
  if (!key) throw new Error('A device storage key is required.');
  await storageRequest('readwrite', store => store.put({ id: `${prefix}${key}`, owner, kind, key, value }), 'Could not save to device storage.');
}

export async function deviceDelete(owner: string, kind: string, key: string): Promise<void> {
  const prefix = namespace(owner, kind);
  if (!key) throw new Error('A device storage key is required.');
  await storageRequest('readwrite', store => store.delete(`${prefix}${key}`), 'Could not delete the saved item.');
}

export type UsageRecord = { id: string; providerId: string; modelId: string; conversationId: string; inputTokens: number; outputTokens: number; estimated: boolean; createdAt?: string };
export type Price = { input: number; output: number };

export function isUsageRecord(record: unknown): record is UsageRecord {
  if (!record || typeof record !== 'object') return false;
  const value = record as Partial<UsageRecord>;
  return typeof value.id === 'string' && !!value.id.trim()
    && typeof value.providerId === 'string' && !!value.providerId.trim()
    && typeof value.modelId === 'string' && !!value.modelId.trim()
    && typeof value.conversationId === 'string' && typeof value.estimated === 'boolean'
    && typeof value.inputTokens === 'number' && Number.isFinite(value.inputTokens) && value.inputTokens >= 0
    && typeof value.outputTokens === 'number' && Number.isFinite(value.outputTokens) && value.outputTokens >= 0;
}

export function usageSummary(records: UsageRecord[], prices: Record<string, Price>) {
  const groups = new Map<string, { provider: string; model: string; inputTokens: number; outputTokens: number; estimated: boolean; estimatedCostUsd: number | null }>();
  for (const record of records) {
    if (!isUsageRecord(record)) continue;
    const key = `${record.providerId}/${record.modelId}`;
    const price = prices[key];
    const known = price && Number.isFinite(price.input) && Number.isFinite(price.output) && price.input >= 0 && price.output >= 0;
    const group = groups.get(key) || { provider: record.providerId, model: record.modelId, inputTokens: 0, outputTokens: 0, estimated: false, estimatedCostUsd: known ? 0 : null };
    group.inputTokens += record.inputTokens; group.outputTokens += record.outputTokens; group.estimated ||= record.estimated;
    if (group.estimatedCostUsd !== null) group.estimatedCostUsd += (record.inputTokens * price.input + record.outputTokens * price.output) / 1e6;
    groups.set(key, group);
  }
  const models = [...groups.values()];
  return { inputTokens: models.reduce((sum, row) => sum + row.inputTokens, 0), outputTokens: models.reduce((sum, row) => sum + row.outputTokens, 0),
    estimatedCostUsd: !models.length || models.some(row => row.estimatedCostUsd === null) ? null : models.reduce((sum, row) => sum + (row.estimatedCostUsd || 0), 0),
    models, disclosure: 'Stored on this device. USD costs use your configured per-million-token rates; estimates are not an invoice. Provider-reported counts are used when available; otherwise token counts are estimated. Unreported failed attempts, images and voice charges are not included.' };
}
export function workspaceStreamEvent(event: Record<string, unknown>) {
  if (event.type === 'client_tool' || event.type === 'usage_record') window.dispatchEvent(new CustomEvent('void:workspace-event', { detail: event }));
}
export function openWorkspace(tab = 'Files') {
  window.dispatchEvent(new CustomEvent('void:open-workspace', { detail: { tab } }));
}
