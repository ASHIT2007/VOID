let pending: Promise<void> = Promise.resolve();

/** Serialize account changes so a slow old request cannot restore an old cookie. */
export function syncMediaSession(token?: string | null): Promise<void> {
  const update = async () => {
    const response = await fetch('/api/auth/media', { method: token ? 'PUT' : 'DELETE',
      headers: token ? { 'x-void-user-token': token } : {}, credentials: 'same-origin', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('Private media sign-in could not be synchronized.');
  };
  pending = pending.catch(() => {}).then(update);
  return pending;
}
