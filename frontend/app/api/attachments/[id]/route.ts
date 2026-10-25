import { authenticatedMediaUser } from '@/lib/media-auth';
import { requireDeploymentAccess } from '@/lib/deployment-access';
import { backendUrl, backendHeaders } from '@/lib/backend';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  const userId = await authenticatedMediaUser(request);
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await context.params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) return new Response(null, { status: 400 });
  try {
    const response = await fetch(backendUrl(`/api/attachments/${id}`), { headers: backendHeaders({ 'x-void-user-id': userId }), signal: request.signal });
    return new Response(response.body, { status: response.status, headers: {
      'Content-Type': response.headers.get('content-type') || 'application/octet-stream',
      'Content-Disposition': response.headers.get('content-disposition') || 'attachment',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
    } });
  } catch { return new Response(null, { status: 503 }); }
}
