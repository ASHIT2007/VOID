import { requireDeploymentAccess } from '@/lib/deployment-access';
import { authenticatedUser } from '@/lib/ai/server';
import { loadPersonalization, savePersonalization } from '@/lib/ai/personalization';
import { compilePersonalization, parsePersonalization } from '@void/shared/personalization.mjs';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };
export async function GET(request: Request) {
  const denied = requireDeploymentAccess(request); if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in to personalize VOID.' }, { status: 401, headers });
    return Response.json({ config: await loadPersonalization(userId) }, { headers });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Could not load personalization.' }, { status: 503, headers }); }
}
export async function PUT(request: Request) {
  const denied = requireDeploymentAccess(request); if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in to personalize VOID.' }, { status: 401, headers });
    let config;
    try {
      const raw = await request.text(); if (raw.length > 100000) throw new Error('The personalization setup is too large.');
      config = parsePersonalization(JSON.parse(raw).config); compilePersonalization(config);
    } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Invalid personalization setup.' }, { status: 400, headers }); }
    return Response.json({ config: await savePersonalization(userId, config) }, { headers });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Could not save personalization.' }, { status: 503, headers }); }
}
