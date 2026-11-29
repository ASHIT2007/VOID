import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const mocks = vi.hoisted(() => ({ auth: vi.fn(async (request: Request) => {
  const token = request.headers.get('x-void-user-token'); return token === 'alice-token' ? 'alice' : token === 'bob-token' ? 'bob' : null;
}) }));
vi.mock('@/lib/ai/server', () => ({ authenticatedUser: mocks.auth }));
vi.mock('@/lib/deployment-access', () => ({ requireDeploymentAccess: () => null }));
import { authenticatedMediaUser, MEDIA_COOKIE } from '../lib/media-auth';
import { PUT, DELETE } from '../app/api/auth/media/route';
import { GET } from '../app/api/generated-image/[id]/route';
import { GET as proxyGet } from '../app/api/image-proxy/route';
import { storeGeneratedImage } from '../lib/generated-image-store';
let root = '';
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), 'void-media-test-')); vi.stubEnv('VOID_STORAGE_DIR', root); });
afterAll(async () => { vi.unstubAllEnvs(); if (root && path.dirname(root) === path.resolve(tmpdir())) await rm(root, { recursive: true, force: true }); });
describe('account-private media', () => {
  it('uses a verified bearer header or read-only same-site cookie, never a cookie for mutations', async () => {
    const cookie = `${MEDIA_COOKIE}=alice-token`;
    expect(await authenticatedMediaUser(new Request('http://localhost/api/generated-image/x', { headers: { cookie } }))).toBe('alice');
    expect(await authenticatedMediaUser(new Request('http://localhost/api/generated-image/x', { method: 'POST', headers: { cookie } }))).toBeNull();
    expect(await authenticatedMediaUser(new Request('http://localhost/api/generated-image/x', { headers: { cookie, 'sec-fetch-site': 'cross-site' } }))).toBeNull();
    expect(await authenticatedMediaUser(new Request('http://localhost/api/generated-image/x', { headers: { cookie, 'x-void-user-token': 'invalid-token' } }))).toBeNull();
  });
  it('sets a secure HttpOnly cookie only for a validated session, and supports logout', async () => {
    const response = await PUT(new Request('https://void.test/api/auth/media', { method: 'PUT', headers: { 'x-void-user-token': 'alice-token' } }));
    expect(response.status).toBe(204); const cookie = response.headers.get('set-cookie')!;
    for (const flag of ['HttpOnly', 'SameSite=Strict', 'Path=/api/', 'Secure']) expect(cookie).toContain(flag);
    expect((await PUT(new Request('https://void.test/api/auth/media', { method: 'PUT' }))).status).toBe(401);
    expect((await PUT(new Request('https://void.test/api/auth/media', { method: 'PUT', headers: { 'x-void-user-token': 'alice-token', 'sec-fetch-site': 'cross-site' } }))).status).toBe(403);
    expect((await DELETE(new Request('https://void.test/api/auth/media', { method: 'DELETE' }))).headers.get('set-cookie')).toContain('Max-Age=0');
  });
  it('round-trips real PNG bytes for their owner and denies a different account or anonymous download', async () => {
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j9xkAAAAASUVORK5CYII=', 'base64');
    const stored = await storeGeneratedImage(bytes, 'image/png', 'alice'); const url = `http://localhost/api/generated-image/${stored.id}`;
    const context = { params: Promise.resolve({ id: stored.id }) };
    const response = await GET(new Request(url, { headers: { cookie: `${MEDIA_COOKIE}=alice-token` } }), context);
    expect(response.status).toBe(200); expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect((await GET(new Request(url, { headers: { 'x-void-user-token': 'bob-token' } }), context)).status).toBe(404);
    expect((await GET(new Request(url), context)).status).toBe(401);
    expect((await proxyGet(new Request('http://localhost/api/image-proxy?url=https://example.com/a.png'))).status).toBe(401);
    await expect(storeGeneratedImage(bytes, 'image/png', '../alice')).rejects.toThrow();
  });
});
