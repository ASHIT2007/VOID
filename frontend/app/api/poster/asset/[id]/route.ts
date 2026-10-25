import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { requireDeploymentAccess } from '@/lib/deployment-access';
import { authenticatedMediaUser } from '@/lib/media-auth';
import { privateDirectory } from '@/lib/private-storage';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = requireDeploymentAccess(request); if (denied) return denied;
  const userId = await authenticatedMediaUser(request);
  if (!userId) return new Response(null, { status: 401 });
  const { id } = await context.params;
  if (!/^poster_[a-zA-Z0-9_-]+\.(?:svg|png|pdf)$/.test(id)) return new Response(null, { status: 404 });
  try {
    const bytes = await readFile(path.join(privateDirectory('posters', userId), id));
    return new Response(bytes, { headers: { 'Content-Type': id.endsWith('.pdf') ? 'application/pdf' : id.endsWith('.png') ? 'image/png' : 'image/svg+xml',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'" } });
  } catch { return new Response(null, { status: 404 }); }
}
