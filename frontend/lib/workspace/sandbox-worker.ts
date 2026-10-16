import { RELEASE_SYNC, newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten';
declare function importScripts(...urls: string[]): void;
declare const self: { onmessage: ((event: MessageEvent) => void) | null; postMessage(value: unknown): void; loadPyodide?: (options: object) => Promise<{ runPythonAsync(code: string): Promise<unknown> }> };
self.onmessage = async ({ data }) => {
  let output = '';
  const append = (value: string) => { output = (output + value + '\n').slice(0, 40000); };
  try {
    if (!['python', 'javascript'].includes(data.language) || typeof data.code !== 'string' || data.code.length > 30000) throw new Error('Unsupported program.');
    self.postMessage({ type: 'status', text: 'Loading the local runtime…' });
    if (data.language === 'javascript') {
      const engine = await newQuickJSWASMModuleFromVariant(newVariant(RELEASE_SYNC, { wasmLocation: `${data.base}/emscripten-module.wasm` }));
      const runtime = engine.newRuntime(); runtime.setMemoryLimit(64 * 1024 * 1024); runtime.setMaxStackSize(512 * 1024);
      const deadline = Date.now() + 10000; runtime.setInterruptHandler(() => Date.now() > deadline);
      const vm = runtime.newContext();
      try {
        const format = (value: unknown) => typeof value === 'string' ? value : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
        const log = vm.newFunction('log', (...args) => append(args.map(arg => format(vm.dump(arg))).join(' ')));
        const consoleObject = vm.newObject();
        for (const method of ['log', 'error', 'warn', 'info', 'debug']) vm.setProp(consoleObject, method, log);
        vm.setProp(vm.global, 'console', consoleObject);
        consoleObject.dispose(); log.dispose();
        self.postMessage({ type: 'status', text: 'Running JavaScript…' });
        const result = vm.evalCode(data.code);
        if (result.error) { const error = vm.dump(result.error); if (result.error.alive) result.error.dispose(); throw new Error(error?.message || String(error) || 'JavaScript failed.'); }
        try {
          // QuickJS owns its Promise queue. Flush it before reporting a result,
          // otherwise async functions appear to finish without their output.
          while (runtime.hasPendingJob()) {
            if (Date.now() > deadline) throw new Error('JavaScript execution exceeded 10 seconds.');
            const jobs = runtime.executePendingJobs(100);
            if (jobs.error) { const error = vm.dump(jobs.error); if (jobs.error.alive) jobs.error.dispose(); throw new Error(error?.message || String(error) || 'JavaScript failed.'); }
          }
          const state = vm.getPromiseState(result.value);
          if (state.type === 'pending') throw new Error('The program left an unresolved Promise. Only local JavaScript operations are supported.');
          if (state.type === 'rejected') { const error = vm.dump(state.error); if (state.error.alive) state.error.dispose(); throw new Error(error?.message || String(error) || 'JavaScript failed.'); }
          try { const value = vm.dump(state.value); if (value !== undefined) append(format(value)); }
          finally { if (state.value.alive) state.value.dispose(); }
        } finally { if (result.value.alive) result.value.dispose(); }
      } finally { vm.dispose(); runtime.dispose(); }
    } else {
      importScripts(`${data.base}/pyodide.js`);
      const python = await self.loadPyodide!({ indexURL: data.base + '/', stdout: append, stderr: append });
      // No host bindings are provided. The enclosing opaque-origin worker CSP
      // blocks network except immutable local runtime assets, and has no DOM/storage.
      self.postMessage({ type: 'status', text: 'Running Python…' });
      const result = await python.runPythonAsync(data.code);
      if (result !== undefined && result !== null) append(String(result));
      if (result && typeof result === 'object' && 'destroy' in result && typeof result.destroy === 'function') result.destroy();
    }
    self.postMessage({ type: 'result', output: output || '(No output)', success: true });
  } catch (error) { self.postMessage({ type: 'result', output, success: false, error: error instanceof Error ? error.message.slice(0, 1500) : 'Execution failed.' }); }
};
