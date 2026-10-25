import 'server-only';
import { authenticatedUser } from '@/lib/ai/server';

export const MEDIA_COOKIE = 'void_media_session';

/** Cookies authorize read-only media only. Mutating APIs still require the header. */
export async function authenticatedMediaUser(request: Request): Promise<string | null> {
  if (request.headers.get('x-void-user-token')) return authenticatedUser(request);
  if (!['GET', 'HEAD'].includes(request.method) || request.headers.get('sec-fetch-site') === 'cross-site') return null;
  const value = (request.headers.get('cookie') || '').split(';').map(item => item.trim()).find(item => item.startsWith(`${MEDIA_COOKIE}=`))?.slice(MEDIA_COOKIE.length + 1);
  if (!value || value.length > 8000) return null;
  try {
    const headers = new Headers(request.headers);
    headers.set('x-void-user-token', decodeURIComponent(value));
    return authenticatedUser(new Request(request.url, { headers }));
  } catch { return null; }
}
