import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@void/shared/safe-fetch.mjs', () => ({ safePublicFetch: mocks.fetch }));
import { registerWebFetchTools } from '../../agent/tools/web-fetch.js';
import { registerCalculatorTools } from '../../agent/tools/calculator.js';
import { getTool } from '../../agent/tool-registry.js';
beforeEach(() => { mocks.fetch.mockReset(); registerWebFetchTools(); registerCalculatorTools(); });
describe('bounded real tool output', () => {
  it('extracts actual page text and source metadata without running or quoting page scripts', async () => {
    mocks.fetch.mockResolvedValue(new Response('<html><title>Actual title</title><main><h1>Actual heading</h1><p>Real source evidence.</p><script>globalThis.pwned = true</script></main></html>', { headers: { 'Content-Type': 'text/html' } }));
    const result = await getTool('web_fetch')!.handler({ url: 'https://example.com' });
    expect(result.content).toContain('Actual heading'); expect(result.content).not.toContain('pwned');
    expect(result.sources).toEqual([expect.objectContaining({ title: 'Actual title', url: 'https://example.com' })]);
    expect(mocks.fetch).toHaveBeenCalledWith('https://example.com', expect.objectContaining({ maxBytes: 2097152, signal: expect.any(AbortSignal) }));
  });
  it('reports non-success responses and public-fetch rejection as failures, never sources', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    const absent = await getTool('web_fetch')!.handler({ url: 'https://example.com/missing' }); expect(absent.error).toContain('404'); expect(absent.sources).toBeUndefined();
    mocks.fetch.mockRejectedValueOnce(new Error('Private network URLs are forbidden'));
    expect((await getTool('web_fetch')!.handler({ url: 'http://127.0.0.1' })).error).toContain('Private network');
  });
  it('rejects binary and empty pages and marks long text explicitly', async () => {
    mocks.fetch.mockResolvedValueOnce(new Response('bytes', { headers: { 'Content-Type': 'application/pdf' } }));
    expect((await getTool('web_fetch')!.handler({ url: 'https://example.com/file.pdf' })).error).toContain('not a readable text page');
    mocks.fetch.mockResolvedValueOnce(new Response(' '.repeat(10))); expect((await getTool('web_fetch')!.handler({ url: 'https://example.com' })).error).toContain('no readable text');
    mocks.fetch.mockResolvedValueOnce(new Response('a'.repeat(20000))); expect((await getTool('web_fetch')!.handler({ url: 'https://example.com' })).content).toContain('[Page text truncated');
  });
  it('calculates useful scalar math and rejects allocations, assignments, imports and unbounded expression size', async () => {
    const calculate = getTool('calculator')!.handler;
    expect((await calculate({ expression: 'sqrt(81) + mean(2,4,6) + 2^3' })).content).toBe('Result: 21');
    for (const expression of ['ones(1000000000)', 'a=1', 'import("node:fs")', '[1,2,3]', '1:999999999', 'factorial(999999999)', 'f(x)=x*x', '9'.repeat(1001)]) {
      expect((await calculate({ expression })).error, expression).toBeTruthy();
    }
  });
});
