import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getQuickJS } from 'quickjs-emscripten';
import { loadPyodide } from 'pyodide';

describe('actual bundled language engines (Node integration, not browser approval/CSP)', () => {
  it('runs JavaScript in QuickJS without host APIs and interrupts a non-terminating program', async () => {
    const engine = await getQuickJS(); const runtime = engine.newRuntime();
    runtime.setMemoryLimit(64 * 1024 * 1024); runtime.setMaxStackSize(512 * 1024);
    const vm = runtime.newContext();
    try {
      const actual = vm.evalCode('JSON.stringify({sum:[1,2,3].reduce((a,b)=>a+b,0),host:[typeof fetch,typeof process,typeof document,typeof require]})');
      if (actual.error) throw new Error(vm.dump(actual.error));
      expect(JSON.parse(vm.dump(actual.value))).toEqual({ sum: 6, host: ['undefined', 'undefined', 'undefined', 'undefined'] }); actual.value.dispose();
      const deadline = Date.now() + 50; runtime.setInterruptHandler(() => Date.now() > deadline);
      const stopped = vm.evalCode('for (;;) {}'); expect(stopped.error).toBeTruthy();
      if (stopped.error) { expect(vm.dump(stopped.error).message).toContain('interrupted'); stopped.error.dispose(); }
    } finally { vm.dispose(); runtime.dispose(); }
  });
  it('initializes the shipped Python WASM and executes actual standard-library calculations without remote downloads', async () => {
    const require = createRequire(import.meta.url);
    const python = await loadPyodide({ indexURL: path.dirname(require.resolve('pyodide/pyodide.js')) });
    const answer = await python.runPythonAsync('import statistics, json\njson.dumps({"sum": sum(range(11)), "mean": statistics.mean([2, 4, 6])})');
    expect(JSON.parse(String(answer))).toEqual({ sum: 55, mean: 4 });
  }, 30_000);
});
