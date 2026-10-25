import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { requireInternalAccess } from '../../middleware/requireInternalAccess.js';

let server: Server | undefined;
let temporaryRoot = '', base = '';
const headers = { 'x-void-user-id': 'attachment-test-owner', 'x-void-internal-key': 'attachment-regression-service-key-'.repeat(2) };

beforeAll(async () => {
  temporaryRoot = await mkdtemp(path.join(tmpdir(), 'void-attachments-test-'));
  vi.stubEnv('ATTACHMENT_STORAGE_DIR', path.join(temporaryRoot, '.private', 'attachments'));
  vi.stubEnv('VOID_INTERNAL_KEY', headers['x-void-internal-key']);
  const { attachmentsRouter } = await import('../../routes/attachments.js');
  const app = express(); app.use('/api/attachments', requireInternalAccess, attachmentsRouter);
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server!.on('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

afterAll(async () => {
  if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); }
  vi.unstubAllEnvs();
  if (temporaryRoot && path.dirname(temporaryRoot) === path.resolve(tmpdir())) await rm(temporaryRoot, { recursive: true, force: true });
});

async function upload(content: string, type = 'text/plain') {
  const form = new FormData(); form.append('file', new Blob([content], { type }), 'source.txt');
  const response = await fetch(`${base}/api/attachments`, { method: 'POST', headers, body: form });
  expect(response.status).toBe(200);
  return await response.json() as { url: string };
}

describe('private attachment storage', () => {
  it('downloads uploaded bytes from a configured root beneath a hidden parent', async () => {
    const { url } = await upload('private attachment bytes');
    expect(url).toMatch(/^\/api\/attachments\/[a-f0-9-]{36}$/);
    const response = await fetch(base + url, { headers });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(await response.text()).toBe('private attachment bytes');
  });
  it('keeps service authentication, strict identifiers, and path traversal protections', async () => {
    const { url } = await upload('account-private data');
    expect((await fetch(base + url)).status).toBe(401);
    for (const id of ['not-an-id', '00000000-0000-0000-0000-000000000000', '%2e%2e%2foutside.txt']) {
      expect((await fetch(`${base}/api/attachments/${id}`, { headers })).status).toBe(404);
    }
    const { attachmentPath } = await import('../../lib/attachment-store.js');
    expect(() => attachmentPath('../outside.txt', 'attachment-test-owner')).toThrow('Invalid attachment ID');
  });
  it('downloads untrusted HTML as an attachment regardless of its supplied MIME', async () => {
    const html = '<script>untrusted content</script>'; const { url } = await upload(html, 'text/html');
    const response = await fetch(base + url, { headers });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(response.headers.get('content-disposition')).toBe('attachment');
    expect(await response.text()).toBe(html);
  });
  it('rejects another account even when it knows the exact attachment URL', async () => {
    const { url } = await upload('only the uploader can read this');
    expect((await fetch(base + url, { headers: { ...headers, 'x-void-user-id': 'other-account' } })).status).toBe(404);
    expect((await fetch(base + url, { headers: { 'x-void-internal-key': headers['x-void-internal-key'] } })).status).toBe(401);
    const response = await fetch(base + url, { headers }); expect(response.headers.get('cache-control')).toBe('private, no-store');
  });
});
