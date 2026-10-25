export class DeadlineError extends Error {
  constructor() { super('The response time budget was reached.'); this.name = 'DeadlineError'; }
}
const extensions = new WeakMap<AbortSignal, (milliseconds: number) => void>();
/** Browser approval/runtime work has its own bounded expiry. Reserve time for its result. */
export function extendDeadline(signal: AbortSignal | undefined, milliseconds: number): void {
  if (signal && !signal.aborted && Number.isFinite(milliseconds)) extensions.get(signal)?.(Math.min(660_000, Math.max(0, milliseconds)));
}

/** Stop awaiting providers/tools that ignore cancellation; callers gate late events by signal. */
export async function withDeadline<T>(operation: (signal: AbortSignal) => Promise<T>, milliseconds: number, parent?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: () => void = () => {};
  let expiresAt = Date.now() + milliseconds;
  const stopped = new Promise<never>((_, reject) => {
    abort = () => { controller.abort(parent?.reason); reject(parent?.reason || new Error('Request cancelled')); };
    if (parent?.aborted) { abort(); return; }
    parent?.addEventListener('abort', abort, { once: true });
    const schedule = (additional: number) => {
      expiresAt = Math.max(expiresAt, Date.now() + additional);
      clearTimeout(timer);
      timer = setTimeout(() => { const error = new DeadlineError(); controller.abort(error); reject(error); }, Math.max(0, expiresAt - Date.now()));
    };
    extensions.set(controller.signal, schedule); schedule(0);
  });
  try { return await Promise.race([stopped, Promise.resolve().then(() => { controller.signal.throwIfAborted(); return operation(controller.signal); })]); }
  finally { clearTimeout(timer); extensions.delete(controller.signal); parent?.removeEventListener('abort', abort); }
}
