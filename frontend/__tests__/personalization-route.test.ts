import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultPersonalization } from '@void/shared/personalization.mjs';
const mocks = vi.hoisted(() => ({ owner: 'owner-a', stored: '' as unknown, exists: true, readError: null as unknown, writeError: null as unknown, filters: [] as unknown[], update: vi.fn(), upsert: vi.fn(), getUser: vi.fn(), denied: null as Response | null }));
vi.mock('@/lib/deployment-access', () => ({ requireDeploymentAccess: () => mocks.denied }));
vi.mock('@/lib/ai/server', () => ({ authenticatedUser: async () => mocks.owner, serviceDb: () => ({
  auth: { admin: { getUserById: mocks.getUser } },
  from: (table: string) => {
    expect(table).toBe('profiles'); let operation = 'read', payload: Record<string, unknown> = {};
    const result = async () => {
      if (operation === 'read') return { data: mocks.exists ? { system_prompt: mocks.stored } : null, error: mocks.readError };
      if (mocks.writeError) return { data: null, error: mocks.writeError };
      if (operation === 'update' && !mocks.exists) return { data: null, error: null };
      // Reproduce a legacy NOT NULL email constraint on INSERT / UPSERT.
      if (operation === 'upsert' && !payload.email) return { data: null, error: { code: '23502' } };
      mocks.stored = payload.system_prompt; mocks.exists = true;
      return { data: { system_prompt: mocks.stored }, error: null };
    };
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => { mocks.filters.push([column, value]); return query; },
      maybeSingle: result, single: result,
      update: (row: Record<string, unknown>) => { operation = 'update'; payload = row; mocks.update(row); return query; },
      upsert: (row: Record<string, unknown>, options: unknown) => { operation = 'upsert'; payload = row; mocks.upsert(row, options); return query; },
    }; return query;
  },
}) }));
import { GET, PUT } from '@/app/api/ai/personalization/route';
const request = (config?: unknown, extra = {}) => new Request('http://localhost/api/ai/personalization', { method: 'PUT', body: JSON.stringify({ config, ...extra }) });
beforeEach(() => {
  mocks.owner = 'owner-a'; mocks.stored = ''; mocks.exists = true; mocks.readError = null; mocks.writeError = null; mocks.denied = null; mocks.filters = [];
  mocks.upsert.mockReset(); mocks.update.mockReset(); mocks.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'owner-a', email: 'verified@example.com' } }, error: null });
});

describe('account-owned personalization storage', () => {
  it('requires deployment access and a signed-in owner', async () => {
    mocks.denied = new Response('Denied', { status: 401 }); expect((await GET(new Request('http://localhost'))).status).toBe(401);
    mocks.denied = null; mocks.owner = ''; expect((await GET(new Request('http://localhost'))).status).toBe(401); expect((await PUT(request(defaultPersonalization()))).status).toBe(401); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('loads only the authenticated owner and preserves old instructions', async () => {
    mocks.stored = 'Use concrete examples.'; const response = await GET(new Request('http://localhost?userId=other'));
    expect((await response.json()).config.instructions).toBe('Use concrete examples.'); expect(mocks.filters).toContainEqual(['id', 'owner-a']); expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it('updates only instructions for existing profiles with required email, ignoring forged account IDs', async () => {
    const config = defaultPersonalization(); config.persona = { name: 'Tutor', instructions: 'Use examples.' };
    const response = await PUT(request(config, { userId: 'other', id: 'other', email: 'forged@example.com' }));
    expect(response.status).toBe(200); expect((await response.json()).config).toEqual(config);
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith({ system_prompt: JSON.stringify(config) });
    expect(mocks.filters).toContainEqual(['id', 'owner-a']); expect(mocks.upsert).not.toHaveBeenCalled(); expect(mocks.getUser).not.toHaveBeenCalled();
    expect((await (await GET(new Request('http://localhost'))).json()).config).toEqual(config);
  });
  it('repairs a missing profile using verified identity instead of a client email', async () => {
    mocks.exists = false; const config = defaultPersonalization();
    expect((await PUT(request(config, { email: 'forged@example.com' }))).status).toBe(200);
    expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith('owner-a');
    expect(mocks.upsert).toHaveBeenCalledExactlyOnceWith({ id: 'owner-a', email: 'verified@example.com', system_prompt: JSON.stringify(config) }, { onConflict: 'id' });
  });
  it('refuses profile repair if identity lookup fails or returns a different account', async () => {
    mocks.exists = false;
    for (const result of [{ data: { user: null }, error: new Error('unavailable') }, { data: { user: { id: 'other', email: 'other@example.com' } }, error: null }]) {
      mocks.getUser.mockResolvedValue(result); expect((await PUT(request(defaultPersonalization()))).status).toBe(503);
    }
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it('allows clearing and pausing without falling back to old profile text', async () => {
    const config = { ...defaultPersonalization(), enabled: false }; await PUT(request(config));
    expect((await (await GET(new Request('http://localhost'))).json()).config).toEqual(config);
  });
  it('rejects invalid or oversized input before writing', async () => {
    expect((await PUT(request({ ...defaultPersonalization(), instructions: 'x'.repeat(6001) }))).status).toBe(400);
    expect((await PUT(new Request('http://localhost', { method: 'PUT', body: '{broken' }))).status).toBe(400);
    expect((await PUT(new Request('http://localhost', { method: 'PUT', body: 'x'.repeat(100001) }))).status).toBe(400); expect(mocks.update).not.toHaveBeenCalled();
  });
  it('reports storage failures instead of claiming a save or silently using defaults', async () => {
    mocks.readError = new Error('unavailable'); expect((await GET(new Request('http://localhost'))).status).toBe(503);
    mocks.writeError = new Error('unavailable'); expect((await PUT(request(defaultPersonalization()))).status).toBe(503);
  });
});
