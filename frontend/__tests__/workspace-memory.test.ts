import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceDelete, deviceEntries, devicePut, isUsageRecord, usageSummary, type UsageRecord } from '../lib/workspace/device-store';
import { deleteMemory, getMemoryEnabled, listMemory, normalizeMemoryKey, saveMemory, searchMemory, setMemoryEnabled } from '../lib/workspace/memory';

type Row = { id: string; owner: string; kind: string; key?: string; value: unknown };
type MockRequest = { result?: unknown; onsuccess: (() => void) | null; onerror: (() => void) | null };

// A controlled IndexedDB fixture exercises request-success followed by transaction
// commit or rollback, including the abort path that previously never settled deletes.
function storageFixture(seed: Row[] = [], upgrade = false) {
  const rows = new Map(seed.map(row => [row.id, row]));
  const close = vi.fn();
  let abortNext = false;
  let blockedNext = false;
  const getAll = vi.fn();
  const createIndex = vi.fn();
  const upgradeStore = { indexNames: { contains: () => false }, createIndex };
  const database = {
    close,
    onversionchange: null,
    objectStoreNames: { contains: () => seed.length > 0 },
    createObjectStore: vi.fn(() => upgradeStore),
    transaction: vi.fn(() => {
      const transaction = { oncomplete: null as (() => void) | null, onerror: null as (() => void) | null, onabort: null as (() => void) | null,
        objectStore: () => store };
      const abort = abortNext;
      abortNext = false;
      const action = (result: unknown, commit?: () => void) => {
        const request: MockRequest = { result, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          request.onsuccess?.();
          queueMicrotask(() => {
            if (abort) transaction.onabort?.();
            else { commit?.(); transaction.oncomplete?.(); }
          });
        });
        return request;
      };
      const store = {
        getAll,
        index: (name: string) => {
          expect(name).toBe('owner-kind');
          return { getAll: ([owner, kind]: string[]) => action([...rows.values()].filter(row => row.owner === owner && row.kind === kind)) };
        },
        put: (row: Row) => action(row.id, () => rows.set(row.id, row)),
        delete: (id: string) => action(undefined, () => rows.delete(id)),
      };
      return transaction;
    }),
  };
  const open = vi.fn(() => {
    const blocked = blockedNext;
    blockedNext = false;
    const request = { result: database, transaction: { objectStore: () => upgradeStore }, onupgradeneeded: null as (() => void) | null,
      onsuccess: null as (() => void) | null, onerror: null as (() => void) | null, onblocked: null as (() => void) | null };
    queueMicrotask(() => {
      if (blocked) request.onblocked?.();
      else { if (upgrade) request.onupgradeneeded?.(); request.onsuccess?.(); }
    });
    return request;
  });
  vi.stubGlobal('indexedDB', { open });
  return { rows, close, open, database, createIndex, getAll, abort: () => { abortNext = true; }, block: () => { blockedNext = true; } };
}

afterEach(() => vi.unstubAllGlobals());

describe('device storage integrity', () => {
  it('upgrades saved data in place and reads through the account/collection index', async () => {
    const old = { id: 'alice:memory:note', owner: 'alice', kind: 'memory', value: 'keep' };
    const fixture = storageFixture([old], true);
    expect((await deviceEntries('alice', 'memory'))[0].value).toBe('keep');
    expect(fixture.open).toHaveBeenCalledWith('void-device-workspace', 2);
    expect(fixture.createIndex).toHaveBeenCalledWith('owner-kind', ['owner', 'kind']);
    expect(fixture.database.createObjectStore).not.toHaveBeenCalled();
    expect(fixture.getAll).not.toHaveBeenCalled();
    expect(fixture.rows.get(old.id)).toEqual(old);
    const fresh = storageFixture([], true);
    await devicePut('alice', 'memory', 'first', 'New browser');
    expect(fresh.database.createObjectStore).toHaveBeenCalledWith('entries', { keyPath: 'id' });
    expect(fresh.createIndex).toHaveBeenCalledWith('owner-kind', ['owner', 'kind']);
    expect(fresh.rows.get('alice:memory:first')?.value).toBe('New browser');
  });

  it('keeps account and collection reads isolated and preserves older saved keys', async () => {
    storageFixture([
      { id: 'alice:memory:preference', owner: 'alice', kind: 'memory', value: 'old memory' },
      { id: 'bob:memory:preference', owner: 'bob', kind: 'memory', value: 'private' },
      { id: 'alice:price:provider/model', owner: 'alice', kind: 'price', value: { input: 1, output: 2 } },
    ]);
    expect(await deviceEntries('alice', 'memory')).toEqual([{ id: 'alice:memory:preference', owner: 'alice', kind: 'memory', key: 'preference', value: 'old memory' }]);
    expect((await deviceEntries('alice', 'price'))[0].key).toBe('provider/model');
  });

  it('avoids composite namespace collisions while retaining ordinary account file IDs', async () => {
    const fixture = storageFixture();
    await devicePut('alice:memory', 'file', 'same', 'first');
    await devicePut('alice', 'memory:file', 'same', 'second');
    await devicePut('alice', 'file', 'download-id', 'download');
    expect(fixture.rows.size).toBe(3);
    expect((await deviceEntries('alice:memory', 'file'))[0].value).toBe('first');
    expect((await deviceEntries('alice', 'memory:file'))[0].value).toBe('second');
    expect(fixture.rows.has('alice:file:download-id')).toBe(true);
  });

  it('rejects successful requests that later abort without publishing partial results', async () => {
    const fixture = storageFixture([{ id: 'alice:memory:note', owner: 'alice', kind: 'memory', value: 'keep' }]);
    fixture.abort();
    await expect(devicePut('alice', 'memory', 'new', 'must not save')).rejects.toThrow('cancelled');
    expect(fixture.rows.has('alice:memory:new')).toBe(false);
    fixture.abort();
    await expect(deviceDelete('alice', 'memory', 'note')).rejects.toThrow('cancelled');
    expect(fixture.rows.has('alice:memory:note')).toBe(true);
    fixture.abort();
    await expect(deviceEntries('alice', 'memory')).rejects.toThrow('cancelled');
    expect(fixture.close).toHaveBeenCalledTimes(3);
  });

  it('reports unavailable and blocked storage instead of hanging or using a shared account', async () => {
    const fixture = storageFixture();
    await expect(deviceEntries('', 'memory')).rejects.toThrow('Sign in');
    expect(fixture.open).not.toHaveBeenCalled();
    fixture.block();
    await expect(deviceEntries('alice', 'memory')).rejects.toThrow('Another VOID tab');
    vi.stubGlobal('indexedDB', undefined);
    await expect(devicePut('alice', 'memory', 'key', 'value')).rejects.toThrow('unavailable');
  });
});

describe('account memory preference and retrieval', () => {
  beforeEach(() => storageFixture());

  it('starts enabled, persists independently per account, and retains memories while paused', async () => {
    expect(await getMemoryEnabled('alice')).toBe(true);
    await saveMemory('alice', { key: 'style', value: 'Concise answers', tags: 'writing' });
    await setMemoryEnabled('alice', false);
    expect(await getMemoryEnabled('alice')).toBe(false);
    expect(await getMemoryEnabled('bob')).toBe(true);
    await expect(searchMemory('alice', { query: 'answers' })).rejects.toThrow('Memory is off');
    await expect(saveMemory('alice', { key: 'new', value: 'Cannot save when paused' })).rejects.toThrow('Memory is off');
    expect((await listMemory('alice'))[0].value).toBe('Concise answers');
    await setMemoryEnabled('alice', true);
    expect((await searchMemory('alice', { key: 'style' }))[0].value).toBe('Concise answers');
    await setMemoryEnabled('alice', false);
    await deleteMemory('alice', 'style');
    expect(await listMemory('alice')).toEqual([]);
  });

  it('updates exact keys, searches all fields, and never returns another account’s entries', async () => {
    await saveMemory('alice', { key: ' preferred language ', value: 'English', tags: 'locale' });
    await saveMemory('alice', { key: 'preferred language', value: 'Hindi', tags: 'locale' });
    await saveMemory('alice', { key: 'language for code', value: 'Python', tags: 'engineering' });
    await saveMemory('bob', { key: 'preferred language', value: 'Private preference' });
    expect(await listMemory('alice')).toHaveLength(2);
    expect((await searchMemory('alice', { key: 'preferred language' })).map(item => item.value)).toEqual(['Hindi']);
    expect((await searchMemory('alice', { query: ' ENGINEERING ' })).map(item => item.value)).toEqual(['Python']);
    expect((await searchMemory('alice', { query: 'hindi' })).map(item => item.key)).toEqual(['preferred language']);
    expect(await searchMemory('alice', { query: 'Private' })).toEqual([]);
    expect(await searchMemory('alice', { key: 'preferred language', query: 'Python' })).toEqual([]);
  });

  it('recalls, edits, and deletes an older spaced key without changing a distinct trimmed memory', async () => {
    storageFixture([
      { id: 'alice:memory: style ', owner: 'alice', kind: 'memory', value: { key: ' style ', value: 'Old spaced name', tags: '', updatedAt: '2026-01-01T00:00:00.000Z' } },
      { id: 'alice:memory:style', owner: 'alice', kind: 'memory', value: { key: 'style', value: 'Distinct trimmed name', tags: '', updatedAt: '2026-01-01T00:00:00.000Z' } },
    ]);
    expect((await searchMemory('alice', { key: ' style ' })).map(item => item.value)).toEqual(['Old spaced name']);
    const edited = await saveMemory('alice', { key: ' style ', value: 'Updated legacy memory' });
    expect(edited.key).toBe(' style ');
    expect(await listMemory('alice')).toHaveLength(2);
    expect((await searchMemory('alice', { key: ' style ' }))[0].value).toBe('Updated legacy memory');
    expect((await searchMemory('alice', { key: 'style' }))[0].value).toBe('Distinct trimmed name');
    await setMemoryEnabled('alice', false);
    await deleteMemory('alice', ' style ');
    expect((await listMemory('alice')).map(item => item.key)).toEqual(['style']);
    await setMemoryEnabled('alice', true);
    await saveMemory('alice', { key: ' new name ', value: 'New names are trimmed' });
    expect((await searchMemory('alice', { key: 'new name' }))[0].key).toBe('new name');
  });

  it('rejects missing or oversized keys and values rather than truncating or overwriting a different entry', async () => {
    expect(() => normalizeMemoryKey(undefined)).toThrow('Enter a name');
    await expect(saveMemory('alice', { key: ' ', value: 'remember' })).rejects.toThrow('Enter a name');
    await expect(saveMemory('alice', { key: 'a'.repeat(121), value: 'remember' })).rejects.toThrow('120');
    await expect(saveMemory('alice', { key: 'valid', value: ' ' })).rejects.toThrow('Enter something');
    await expect(saveMemory('alice', { key: 'valid', value: 'a'.repeat(10001) })).rejects.toThrow('10,000');
    await expect(saveMemory('alice', { key: 'valid', value: 'remember', tags: 'a'.repeat(301) })).rejects.toThrow('300');
    expect(await listMemory('alice')).toEqual([]);
  });

  it('ignores malformed legacy memory and tolerates older entries without tags or timestamps', async () => {
    storageFixture([
      { id: 'alice:memory:old', owner: 'alice', kind: 'memory', value: { key: 'old', value: 'Older saved preference' } },
      { id: 'alice:memory:bad', owner: 'alice', kind: 'memory', value: null },
    ]);
    expect(await listMemory('alice')).toEqual([{ key: 'old', value: 'Older saved preference', tags: '', updatedAt: '' }]);
  });
});

describe('usage accounting validation', () => {
  const record: UsageRecord = { id: 'usage-1', conversationId: 'chat', providerId: 'provider', modelId: 'model', inputTokens: 1000, outputTokens: 2000, estimated: false };

  it('rejects malformed or negative token records before they can distort totals', () => {
    expect(isUsageRecord(record)).toBe(true);
    expect(isUsageRecord({ ...record, inputTokens: -1 })).toBe(false);
    expect(isUsageRecord({ ...record, outputTokens: Infinity })).toBe(false);
    expect(isUsageRecord({ ...record, providerId: '' })).toBe(false);
    expect(isUsageRecord({ ...record, estimated: undefined })).toBe(false);
    const totals = usageSummary([record, { ...record, inputTokens: -2000 }, { ...record, outputTokens: NaN }], { 'provider/model': { input: 2, output: 8 } });
    expect(totals.inputTokens).toBe(1000);
    expect(totals.outputTokens).toBe(2000);
    expect(totals.estimatedCostUsd).toBeCloseTo(.018);
  });

  it('keeps unknown pricing separate from free pricing and identifies estimated totals', () => {
    const totals = usageSummary([record, { ...record, id: 'usage-2', modelId: 'unknown', estimated: true }], { 'provider/model': { input: 0, output: 0 } });
    expect(totals.estimatedCostUsd).toBeNull();
    expect(totals.models.find(model => model.model === 'model')?.estimatedCostUsd).toBe(0);
    expect(totals.models.find(model => model.model === 'unknown')?.estimated).toBe(true);
  });
});
