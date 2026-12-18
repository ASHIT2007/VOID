import { requireDeploymentAccess } from '@/lib/deployment-access';
import { backendHeaders, backendUrl } from '@/lib/backend';
import { authenticatedUser, serviceDb } from '@/lib/ai/server';
import {
  assertPublicHttpsMcpUrl,
  isSupportedTransport,
  openMcpHeaders,
  sanitizeMcpHeaders,
  sealMcpHeaders,
  toPublicMcpServer,
  type PublicMcpTool,
} from '@/lib/ai/integrations';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };

async function discoverFromBackend(
  endpointUrl: string,
  transport: string,
  customHeaders?: Record<string, string>,
): Promise<PublicMcpTool[]> {
  const res = await fetch(backendUrl('/api/integrations/mcp/discover'), {
    method: 'POST',
    headers: backendHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ endpointUrl, transport, ...(customHeaders ? { headers: customHeaders } : {}) }),
    signal: AbortSignal.timeout(22_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body?.error === 'string' ? body.error : 'Could not inspect MCP server tools.');
  }
  return Array.isArray(body?.tools) ? body.tools : [];
}

export async function GET(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const { data, error } = await serviceDb()
      .from('mcp_servers')
      .select('id,name,endpoint_url,transport,encrypted_headers,cached_tools,enabled_tools,enabled,status,last_error,last_synced_at,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return Response.json({ servers: [], migrationRequired: true }, { headers });
      }
      throw error;
    }
    return Response.json({ servers: (data || []).map(row => toPublicMcpServer(row)) }, { headers });
  } catch {
    return Response.json({ error: 'Could not load MCP servers.' }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const body = await request.json().catch(() => ({}));
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const transport = isSupportedTransport(body?.transport) ? body.transport : 'streamable_http';
    if (!name) return Response.json({ error: 'Enter a name for this MCP server.' }, { status: 400, headers });

    let endpointUrl: string;
    try {
      endpointUrl = await assertPublicHttpsMcpUrl(String(body?.endpointUrl || ''));
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : 'Invalid MCP URL.' }, { status: 400, headers });
    }

    const customHeaders = sanitizeMcpHeaders(body?.headers);
    let tools: PublicMcpTool[];
    try {
      tools = await discoverFromBackend(endpointUrl, transport, customHeaders || undefined);
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : 'Could not inspect MCP server.' }, { status: 400, headers });
    }

    const enabledTools = Array.isArray(body?.enabledTools)
      ? body.enabledTools.filter((t: unknown): t is string => typeof t === 'string')
      : tools.map(t => t.name);

    const sealed = sealMcpHeaders(customHeaders);
    const now = new Date().toISOString();
    const { data, error } = await serviceDb()
      .from('mcp_servers')
      .insert({
        user_id: userId,
        name,
        endpoint_url: endpointUrl,
        transport,
        ...sealed,
        cached_tools: tools,
        enabled_tools: enabledTools,
        enabled: true,
        status: 'connected',
        last_error: null,
        last_synced_at: now,
        updated_at: now,
      })
      .select('id,name,endpoint_url,transport,encrypted_headers,cached_tools,enabled_tools,enabled,status,last_error,last_synced_at,created_at')
      .single();

    if (error || !data) throw error || new Error('Insert failed');
    return Response.json({ server: toPublicMcpServer(data) }, { status: 201, headers });
  } catch {
    return Response.json({ error: 'Could not save MCP server. Please retry.' }, { status: 503, headers });
  }
}

export async function PATCH(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id : '';
    if (!id) return Response.json({ error: 'Missing MCP server id.' }, { status: 400, headers });

    const { data: existing, error: fetchError } = await serviceDb()
      .from('mcp_servers')
      .select('*')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!existing) return Response.json({ error: 'MCP server not found.' }, { status: 404, headers });

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 80);
    if (typeof body?.enabled === 'boolean') updates.enabled = body.enabled;
    if (Array.isArray(body?.enabledTools)) {
      updates.enabled_tools = body.enabledTools.filter((t: unknown): t is string => typeof t === 'string').slice(0, 80);
    }
    if (body?.headers !== undefined) {
      const sanitized = sanitizeMcpHeaders(body.headers);
      Object.assign(updates, sealMcpHeaders(sanitized));
    }

    if (body?.action === 'sync') {
      const endpointUrl = await assertPublicHttpsMcpUrl(String(existing.endpoint_url));
      const storedHeaders = body?.headers !== undefined
        ? (sanitizeMcpHeaders(body.headers) || undefined)
        : openMcpHeaders(existing);
      try {
        const tools = await discoverFromBackend(endpointUrl, String(existing.transport), storedHeaders);
        const toolNames = new Set(tools.map(t => t.name));
        const currentEnabled = Array.isArray(existing.enabled_tools) ? (existing.enabled_tools as string[]) : [];
        const preserved = currentEnabled.filter(name => toolNames.has(name));
        updates.cached_tools = tools;
        updates.enabled_tools = preserved.length ? preserved : tools.map(t => t.name);
        updates.status = 'connected';
        updates.last_error = null;
        updates.last_synced_at = new Date().toISOString();
      } catch (err) {
        return Response.json({ error: err instanceof Error ? err.message : 'Sync failed.' }, { status: 400, headers });
      }
    }

    const { data, error } = await serviceDb()
      .from('mcp_servers')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('id,name,endpoint_url,transport,encrypted_headers,cached_tools,enabled_tools,enabled,status,last_error,last_synced_at,created_at')
      .single();
    if (error || !data) throw error || new Error('Update failed');
    return Response.json({ server: toPublicMcpServer(data) }, { headers });
  } catch {
    return Response.json({ error: 'Could not update MCP server.' }, { status: 503, headers });
  }
}

export async function DELETE(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const url = new URL(request.url);
    const body = url.searchParams.get('id') ? null : await request.json().catch(() => null);
    const id = url.searchParams.get('id') || (typeof body?.id === 'string' ? body.id : '');
    if (!id) return Response.json({ error: 'Missing MCP server id.' }, { status: 400, headers });

    const { error } = await serviceDb().from('mcp_servers').delete().eq('id', id).eq('user_id', userId);
    if (error) throw error;
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ error: 'Could not remove MCP server.' }, { status: 503, headers });
  }
}
