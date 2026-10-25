const active = new Map<string, number>();
const sessions = new Set<string>();
let total = 0;
/** Bound simultaneous expensive turns and prevent two writers mutating one session. */
export function acquireTurn(owner: string, sessionId?: string): (() => void) | null {
  const key = sessionId ? `${owner}:${sessionId}` : undefined;
  if (total >= 32 || (active.get(owner) || 0) >= 3 || (key && sessions.has(key))) return null;
  total++; active.set(owner, (active.get(owner) || 0) + 1); if (key) sessions.add(key);
  let released = false;
  return () => {
    if (released) return; released = true;
    total--; const count = (active.get(owner) || 1) - 1;
    if (count) active.set(owner, count); else active.delete(owner);
    if (key) sessions.delete(key);
  };
}
