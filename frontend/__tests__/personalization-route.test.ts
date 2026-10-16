import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultPersonalization } from '@void/shared/personalization.mjs';
const mocks = vi.hoisted(() => ({ owner: 'owner-a', stored: '' as unknown, readError: null as unknown, writeError: null as unknown, filters: [] as unknown[], upsert: vi.fn(), denied: null as Response | null }));
vi.mock('@/lib/deployment-access', () => ({ requireDeploymentAccess: () => mocks.denied }));
vi.mock('@/lib/ai/server', () => ({ authenticatedUser: async () => mocks.owner, serviceDb: () => ({ from: (table: string) => {
  expect(table).toBe('profiles'); const query = { select: () => query, eq: (column: string, value: unknown) => { mocks.filters.push([column, value]); return query; }, maybeSingle: async () => ({ data: { system_prompt: mocks.stored }, error: mocks.readError }), upsert: mocks.upsert }; return query;
} }) }));
import { GET, PUT } from '@/app/api/ai/personalization/route';
const request = (config?: unknown, extra = {}) => new Request('http://localhost/api/ai/personalization', { method: 'PUT', body: JSON.stringify({ config, ...extra }) });
beforeEach(() => { mocks.owner = 'owner-a'; mocks.stored = ''; mocks.readError = null; mocks.denied = null; mocks.filters = []; mocks.upsert.mockReset().mockResolvedValue({ error: null }); });

describe('account-owned personalization storage', () => {
  it('requires deployment access and a signed-in owner', async () => {
    mocks.denied = new Response('Denied', { status: 401 }); expect((await GET(new Request('http://localhost'))).status).toBe(401);
    mocks.denied = null; mocks.owner = ''; expect((await GET(new Request('http://localhost'))).status).toBe(401); expect((await PUT(request(defaultPersonalization()))).status).toBe(401); expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it('loads only the authenticated owner and preserves old instructions', async () => {
    mocks.stored = 'Use concrete examples.'; const response = await GET(new Request('http://localhost?userId=other'));
    expect((await response.json()).config.instructions).toBe('Use concrete examples.'); expect(mocks.filters).toContainEqual(['id', 'owner-a']); expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it('saves only instruction fields for the verified owner, ignoring forged account IDs', async () => {
    const config = defaultPersonalization(); config.persona = { name: 'Tutor', instructions: 'Use examples.' };
    expect((await PUT(request(config, { userId: 'other', id: 'other' }))).status).toBe(200);
    expect(mocks.upsert).toHaveBeenCalledExactlyOnceWith({ id: 'owner-a', system_prompt: JSON.stringify(config) }, { onConflict: 'id' });
    mocks.stored = mocks.upsert.mock.calls[0][0].system_prompt;
    expect((await (await GET(new Request('http://localhost'))).json()).config).toEqual(config);
  });
  it('allows clearing and pausing without falling back to old profile text', async () => {
    const config = { ...defaultPersonalization(), enabled: false }; await PUT(request(config)); mocks.stored = mocks.upsert.mock.calls[0][0].system_prompt;
    expect((await (await GET(new Request('http://localhost'))).json()).config).toEqual(config);
  });
  it('rejects invalid or oversized input before writing', async () => {
    expect((await PUT(request({ ...defaultPersonalization(), instructions: 'x'.repeat(6001) }))).status).toBe(400);
    expect((await PUT(new Request('http://localhost', { method: 'PUT', body: '{broken' }))).status).toBe(400);
    expect((await PUT(new Request('http://localhost', { method: 'PUT', body: 'x'.repeat(100001) }))).status).toBe(400); expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it('reports storage failures instead of claiming a save or silently using defaults', async () => {
    mocks.readError = new Error('unavailable'); expect((await GET(new Request('http://localhost'))).status).toBe(503);
    mocks.upsert.mockResolvedValue({ error: new Error('unavailable') }); expect((await PUT(request(defaultPersonalization()))).status).toBe(503);
  });
});
