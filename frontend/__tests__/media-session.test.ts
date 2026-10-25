import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncMediaSession } from '../lib/media-session';
afterEach(() => vi.unstubAllGlobals());
describe('private media session handoff', () => {
  it('serializes account changes so an older response cannot restore the previous account cookie', async () => {
    let finish!: (response: Response) => void;
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; })).mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const old = syncMediaSession('old-token'), next = syncMediaSession('new-token');
    await Promise.resolve(); await Promise.resolve(); expect(fetch).toHaveBeenCalledTimes(1);
    finish(new Response(null, { status: 204 })); await Promise.all([old, next]);
    expect(fetch.mock.calls.map(call => call[1].headers['x-void-user-token'])).toEqual(['old-token', 'new-token']);
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
  it('reports failed synchronization and still allows a subsequent logout to clear the cookie', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 204 })); vi.stubGlobal('fetch', fetch);
    await expect(syncMediaSession('invalid')).rejects.toThrow('could not be synchronized');
    await expect(syncMediaSession(null)).resolves.toBeUndefined(); expect(fetch.mock.calls[1][1].method).toBe('DELETE');
  });
});
