import { deviceDelete, deviceEntries, devicePut } from './device-store';

export type Memory = { key: string; value: string; tags: string; updatedAt: string };
export type MemoryInput = { key: string; value: string; tags?: string };
export type MemorySearch = { key?: string; query?: string };

export function normalizeMemoryKey(key: unknown): string {
  if (typeof key !== 'string' || !key.trim()) throw new Error('Enter a name for this memory.');
  const normalized = key.trim();
  if (normalized.length > 120) throw new Error('Keep memory names within 120 characters.');
  return normalized;
}

function normalizeMemory(input: MemoryInput): Memory {
  const key = normalizeMemoryKey(input.key);
  if (typeof input.value !== 'string' || !input.value.trim()) throw new Error('Enter something for VOID to remember.');
  if (input.value.length > 10000) throw new Error('Keep each memory within 10,000 characters.');
  const tags = input.tags ?? '';
  if (typeof tags !== 'string' || tags.length > 300) throw new Error('Keep memory tags within 300 characters.');
  return { key, value: input.value.trim(), tags: tags.trim(), updatedAt: new Date().toISOString() };
}

export async function getMemoryEnabled(owner: string): Promise<boolean> {
  const preference = (await deviceEntries<{ enabled: boolean }>(owner, 'preference')).find(entry => entry.key === 'memory');
  // Memory is available immediately for new accounts, and existing saved memories remain usable.
  return preference?.value?.enabled !== false;
}

export async function setMemoryEnabled(owner: string, enabled: boolean): Promise<void> {
  if (typeof enabled !== 'boolean') throw new Error('Choose whether memory is on or off.');
  await devicePut(owner, 'preference', 'memory', { enabled });
}

async function requireMemoryEnabled(owner: string) {
  if (!await getMemoryEnabled(owner)) throw new Error('Memory is off for this account on this device. Turn it on in Workspace to save or use memories.');
}

/** Audit and management stay available while memory is paused. */
export async function listMemory(owner: string): Promise<Memory[]> {
  const entries = await deviceEntries<Memory>(owner, 'memory');
  return entries.map(entry => entry.value).filter(item => item && typeof item.key === 'string' && typeof item.value === 'string')
    .map(item => ({ ...item, tags: typeof item.tags === 'string' ? item.tags : '', updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '' }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.key.localeCompare(b.key));
}

/** Retrieval for a chat tool; returned memories may be sent to the connected model. */
export async function searchMemory(owner: string, { key, query }: MemorySearch = {}): Promise<Memory[]> {
  await requireMemoryEnabled(owner);
  const normalizedKey = key === undefined ? undefined : normalizeMemoryKey(key);
  if (query !== undefined && typeof query !== 'string') throw new Error('Use text to search memory.');
  const text = query?.trim().toLocaleLowerCase() || '';
  const memories = await listMemory(owner);
  // Older tool versions saved names verbatim. Prefer the requested existing name
  // so editing or recalling it cannot accidentally target a newer trimmed name.
  const exactKey = key !== undefined && memories.some(item => item.key === key) ? key : normalizedKey;
  return memories.filter(item => (exactKey === undefined || item.key === exactKey)
    && (!text || `${item.key} ${item.tags} ${item.value}`.toLocaleLowerCase().includes(text)));
}

export async function saveMemory(owner: string, input: MemoryInput): Promise<Memory> {
  const item = normalizeMemory(input);
  await requireMemoryEnabled(owner);
  if (input.key !== item.key && (await listMemory(owner)).some(memory => memory.key === input.key)) item.key = input.key;
  await devicePut(owner, 'memory', item.key, item);
  return item;
}

export async function deleteMemory(owner: string, key: string): Promise<void> {
  const normalizedKey = normalizeMemoryKey(key);
  const existingKey = key !== normalizedKey && (await listMemory(owner)).some(memory => memory.key === key) ? key : normalizedKey;
  await deviceDelete(owner, 'memory', existingKey);
}
