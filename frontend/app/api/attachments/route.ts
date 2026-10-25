import { authenticatedUser } from '@/lib/ai/server';
import { apiRateLimit } from '@/lib/api-rate-limit';
import { requireDeploymentAccess } from '@/lib/deployment-access';
import { backendUrl, backendHeaders } from '@/lib/backend';

export const runtime = 'nodejs';

// Stream multipart bytes to disk on the backend; never base64 a large file
// into the chat JSON body or buffer the whole upload in the Next.js process.
export async function POST(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  const userId = await authenticatedUser(request);
  if (!userId) return Response.json({ error: 'Sign in to upload files.' }, { status: 401 });
  const limited = apiRateLimit(userId, 'uploads'); if (limited) return limited;
  try {
    const response = await fetch(backendUrl('/api/attachments'), {
      method: 'POST', headers: backendHeaders({ 'x-void-user-id': userId, 'Content-Type': request.headers.get('content-type') || 'application/octet-stream' }),
      body: request.body, signal: request.signal, duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    return new Response(response.body, { status: response.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Attachment upload was interrupted. Please retry.' }, { status: 503 });
  }
}
