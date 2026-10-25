import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { renderPosterAsset, renderPosterSvg } from '../lib/poster/canvas_renderer';
import type { PosterLayoutJSON } from '../lib/poster/llm_router';
import { GET } from '../app/api/poster/asset/[id]/route';
vi.mock('@/lib/deployment-access', () => ({ requireDeploymentAccess: () => null }));
vi.mock('@/lib/media-auth', () => ({ authenticatedMediaUser: (request: Request) => Promise.resolve(request.headers.get('x-test-owner')) }));
let root = '';
beforeAll(async () => { root = await mkdtemp(path.join(tmpdir(), 'void-poster-export-')); vi.stubEnv('VOID_STORAGE_DIR', root); });
afterAll(async () => { vi.unstubAllEnvs(); if (root && path.dirname(root) === path.resolve(tmpdir())) await rm(root, { recursive: true, force: true }); });
describe('complete private infographic exports', () => {
  it('writes a real PNG and a PDF of the complete design, and protects both with account ownership', async () => {
    const layout: PosterLayoutJSON = { title: 'Real chart evidence', format: 'infographic', style: 'minimal', composition: 'editorial-asymmetric',
      palette: { background: '#ffffff', surface: '#eeeeee', text: '#111111', muted: '#444444', primary: '#222222', secondary: '#333333', accent: '#555555' },
      sections: Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, title: `Section ${i + 1}`, type: 'findings' as const, bodyText: 'Every section must survive the exported design. '.repeat(12),
        ...(i === 6 ? { chart: { type: 'bar' as const, data: [{ label: 'A', value: 12 }, { label: 'B', value: 27 }] } } : {}) })) };
    const svg = renderPosterSvg(layout); expect(svg).toContain('Section 7'); expect(svg).toContain('27');
    const artifact = await renderPosterAsset(layout, undefined, 'alice');
    expect(artifact.pngUrl).toMatch(/\/api\/poster\/asset\/poster_[a-f0-9-]+\.png$/);
    const png = await readFile(artifact.pngPath), pdf = await readFile(artifact.pdfPath);
    expect((await sharp(png).metadata()).format).toBe('png'); expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('/Subtype /Image');
    for (const url of [artifact.pngUrl, artifact.pdfUrl]) {
      const context = { params: Promise.resolve({ id: url.split('/').at(-1)! }) };
      const response = await GET(new Request('http://localhost' + url, { headers: { 'x-test-owner': 'alice' } }), context);
      expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect((await GET(new Request('http://localhost' + url, { headers: { 'x-test-owner': 'bob' } }), context)).status).toBe(404);
    }
  });
});
