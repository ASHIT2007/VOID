import { requireDeploymentAccess } from '@/lib/deployment-access';
import { authenticatedUser } from '@/lib/ai/server';
import { MEDIA_COOKIE } from '@/lib/media-auth';

function cookie(request: Request, token = '') {
  const secure = process.env.NODE_ENV === 'production' || new URL(request.url).protocol === 'https:';
  return `${MEDIA_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/api/; Max-Age=${token ? 3600 : 0}${secure ? '; Secure' : ''}`;
}
export async function PUT(request: Request) {
  const denied = requireDeploymentAccess(request); if (denied) return denied;
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 });
  const token = request.headers.get('x-void-user-token') || '';
  if (!token || token.length > 8000 || !await authenticatedUser(request)) return new Response(null, { status: 401 });
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(request, token), 'Cache-Control': 'no-store' } });
}
export async function DELETE(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(request), 'Cache-Control': 'no-store' } });
}
