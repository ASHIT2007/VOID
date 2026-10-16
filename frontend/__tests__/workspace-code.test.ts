import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runDeviceCode } from '../lib/workspace/run-code';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('device code lifecycle', () => {
  const listeners = new Set<(event: MessageEvent) => void>();
  let frame: { contentWindow: { postMessage: ReturnType<typeof vi.fn> }; sandbox: { add: ReturnType<typeof vi.fn> }; remove: ReturnType<typeof vi.fn> };
  const receive = (data: unknown, source: unknown = frame.contentWindow) => { for (const listener of listeners) listener({ data, source } as MessageEvent); };
  beforeEach(() => {
    listeners.clear();
    frame = { contentWindow: { postMessage: vi.fn() }, sandbox: { add: vi.fn() }, remove: vi.fn() };
    vi.stubGlobal('document', { createElement: () => frame, body: { appendChild: vi.fn() } });
    vi.stubGlobal('window', { addEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.add(listener), removeEventListener: (_: string, listener: (event: MessageEvent) => void) => listeners.delete(listener) });
  });
  it('binds messages to the isolated frame and run, then cleans up a completed execution', async () => {
    const status = vi.fn(); const run = runDeviceCode('console.log(6)', 'javascript', status);
    receive({ type: 'ready' }, {}); expect(frame.contentWindow.postMessage).not.toHaveBeenCalled();
    receive({ type: 'ready' }); const id = frame.contentWindow.postMessage.mock.calls[0][0].id;
    receive({ type: 'status', id: 'other', text: 'Ignored' }); expect(status).not.toHaveBeenCalled();
    receive({ type: 'status', id, text: 'Running JavaScript…' }); expect(status).toHaveBeenCalledWith('Running JavaScript…');
    receive({ type: 'result', id, success: true, output: '6' }); expect(await run).toBe('6');
    expect(frame.remove).toHaveBeenCalledTimes(1); expect(listeners.size).toBe(0);
  });
  it('stops immediately, removes the frame and ignores late results', async () => {
    const controller = new AbortController(); const run = runDeviceCode('while(true) {}', 'javascript', undefined, controller.signal);
    const rejected = expect(run).rejects.toThrow('Execution stopped.');
    controller.abort(); await rejected;
    receive({ type: 'result', success: true, output: 'late' });
    expect(frame.remove).toHaveBeenCalledTimes(1); expect(listeners.size).toBe(0);
    await expect(runDeviceCode('print(1)', 'python', undefined, controller.signal)).rejects.toThrow('Execution stopped.');
  });
  it('times out a frame that never starts and releases every listener', async () => {
    vi.useFakeTimers();
    const run = runDeviceCode('print(1)', 'python'); const rejected = expect(run).rejects.toThrow('35 seconds');
    await vi.advanceTimersByTimeAsync(35000); await rejected;
    expect(frame.remove).toHaveBeenCalledTimes(1); expect(listeners.size).toBe(0);
  });
});

describe('actual device code runtimes', () => {
  let handler: (event: MessageEvent) => Promise<void>;
  const messages: Array<{ type: string; output?: string; success?: boolean; error?: string }> = [];
  const worker = { onmessage: null as unknown as typeof handler, postMessage: (value: typeof messages[number]) => messages.push(value) };
  const base = fileURLToPath(new URL('../../node_modules/@jitl/quickjs-wasmfile-release-sync/dist', import.meta.url));
  beforeEach(async () => {
    messages.length = 0; vi.stubGlobal('self', worker);
    if (!handler) { await import('../lib/workspace/sandbox-worker'); handler = worker.onmessage; }
  });
  const execute = async (code: string) => { await handler({ data: { code, language: 'javascript', base } } as MessageEvent); return messages.at(-1)!; };
  it('runs synchronous code and prints structured values readably', async () => {
    expect(await execute('console.info({ sum: [1, 2, 3].reduce((a, b) => a + b, 0) });')).toMatchObject({ success: true, output: '{"sum":6}\n' });
  });
  it('drains async work and reports the resolved value without destroying handles twice', async () => {
    expect(await execute('(async () => { const value = await Promise.resolve(6); console.log("sum", value); return value * 2; })()')).toMatchObject({ success: true, output: 'sum 6\n12\n' });
  });
  it('reports a rejected or unresolved Promise as a failure', async () => {
    expect(await execute('(async () => { await Promise.resolve(); throw new Error("Async failure"); })()')).toMatchObject({ success: false, error: 'Async failure' });
    expect(await execute('new Promise(() => {})')).toMatchObject({ success: false, error: expect.stringContaining('unresolved Promise') });
  });
  it('has no browser, network or Node host globals inside the interpreter', async () => {
    expect(await execute('console.log(typeof window, typeof document, typeof fetch, typeof process, typeof require)')).toMatchObject({ success: true, output: 'undefined undefined undefined undefined undefined\n' });
  });
  it('loads the bundled Python standard library and returns its actual output', async () => {
    const { loadPyodide } = await import('pyodide');
    vi.stubGlobal('importScripts', vi.fn()); vi.stubGlobal('self', { ...worker, loadPyodide });
    const pythonBase = fileURLToPath(new URL('../../node_modules/pyodide', import.meta.url));
    await handler({ data: { code: 'import math\nprint(sum([1, 2, 3]))\nprint(math.sqrt(81))', language: 'python', base: pythonBase } } as MessageEvent);
    expect(messages.at(-1)).toMatchObject({ success: true, output: '6\n9.0\n' });
  }, 20000);
});
