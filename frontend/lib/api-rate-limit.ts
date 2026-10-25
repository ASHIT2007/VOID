import 'server-only';

type Bucket = 'chat' | 'image' | 'tools' | 'providers' | 'uploads';
const limits: Record<Bucket, number> = { chat: 30, image: 12, tools: 90, providers: 40, uploads: 20 };
const windows = new Map<string, { count: number; until: number }>();

/** Per-account limits for the supported single-instance deployment. */
export function apiRateLimit(userId: string, bucket: Bucket): Response | null {
  const now = Date.now(), key = `${bucket}:${userId}`;
  let state = windows.get(key);
  if (!state || state.until <= now) {
    if (windows.size >= 10_000) {
      for (const [id, value] of windows) if (value.until <= now) windows.delete(id);
      if (windows.size >= 10_000) return Response.json({ error: 'The service is busy. Please retry.' }, { status: 429, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' } });
    }
    state = { count: 0, until: now + 60_000 }; windows.set(key, state);
  }
  if (++state.count <= limits[bucket]) return null;
  return Response.json({ error: 'Too many requests. Please wait before retrying.' }, { status: 429,
    headers: { 'Retry-After': String(Math.max(1, Math.ceil((state.until - now) / 1000))), 'Cache-Control': 'no-store' } });
}
