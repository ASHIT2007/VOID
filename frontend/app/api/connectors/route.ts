import { requireDeploymentAccess } from '@/lib/deployment-access';
import { backendHeaders, backendUrl } from '@/lib/backend';
import { authenticatedUser, sealKey, serviceDb } from '@/lib/ai/server';
import { CONNECTOR_CATALOG, type ServiceConnectorId } from '@void/shared/integrations.mjs';
import { isSupportedConnectorId, toPublicConnector } from '@/lib/ai/integrations';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };

async function validateWithBackend(
  connectorId: ServiceConnectorId,
  token: string,
): Promise<{ accountLabel: string; scopes: string[] }> {
  const res = await fetch(backendUrl('/api/integrations/connectors/validate'), {
    method: 'POST',
    headers: backendHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ connectorId, token }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof body?.error === 'string' ? body.error : `Could not validate ${connectorId} token.`);
  }
  return {
    accountLabel: typeof body?.accountLabel === 'string' ? body.accountLabel : connectorId,
    scopes: Array.isArray(body?.scopes) ? body.scopes : [],
  };
}

export async function GET(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const { data, error } = await serviceDb()
      .from('service_connectors')
      .select('id,connector_id,account_label,masked_token,scopes,enabled_actions,enabled,status,last_error,updated_at')
      .eq('user_id', userId)
      .order('connector_id', { ascending: true });
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return Response.json({ catalog: CONNECTOR_CATALOG, connectors: [], migrationRequired: true }, { headers });
      }
      throw error;
    }
    return Response.json({
      catalog: CONNECTOR_CATALOG,
      connectors: (data || []).map(row => toPublicConnector(row)),
    }, { headers });
  } catch {
    return Response.json({ error: 'Could not load connectors.' }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const body = await request.json().catch(() => ({}));
    const rawConnectorId: unknown = body?.connectorId;
    if (!isSupportedConnectorId(rawConnectorId)) {
      return Response.json({ error: 'Unsupported connector type.' }, { status: 400, headers });
    }
    const connectorId: ServiceConnectorId = rawConnectorId;
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    if (!token) return Response.json({ error: 'Paste an access token to connect.' }, { status: 400, headers });

    let verified: { accountLabel: string; scopes: string[] };
    try {
      verified = await validateWithBackend(connectorId, token);
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : 'Token validation failed.' }, { status: 400, headers });
    }

    const catalogActions = CONNECTOR_CATALOG[connectorId].actions.map(a => a.id);
    const enabledActions = Array.isArray(body?.enabledActions)
      ? body.enabledActions.filter((a: unknown): a is string => typeof a === 'string' && catalogActions.includes(a))
      : catalogActions;

    const sealed = sealKey(token);
    const now = new Date().toISOString();
    const { data, error } = await serviceDb()
      .from('service_connectors')
      .upsert({
        user_id: userId,
        connector_id: connectorId,
        auth_kind: 'token',
        account_label: verified.accountLabel,
        encrypted_token: sealed.encrypted_api_key,
        token_iv: sealed.key_iv,
        token_auth_tag: sealed.key_auth_tag,
        masked_token: sealed.masked_key,
        scopes: verified.scopes,
        enabled_actions: enabledActions,
        enabled: true,
        status: 'connected',
        last_error: null,
        updated_at: now,
      }, { onConflict: 'user_id,connector_id' })
      .select('id,connector_id,account_label,masked_token,scopes,enabled_actions,enabled,status,last_error,updated_at')
      .single();

    if (error || !data) throw error || new Error('Upsert failed');
    return Response.json({ connector: toPublicConnector(data) }, { status: 201, headers });
  } catch (err) {
    const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : '';
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('ENCRYPTION_KEY')) {
      return Response.json({ error: 'Server ENCRYPTION_KEY is not loaded. Start via app-supervisor or load root .env.' }, { status: 503, headers });
    }
    if (code === '23514') {
      return Response.json({ error: 'Database connector constraint is outdated. Apply migration 20261211000000_expand_connectors.sql.' }, { status: 503, headers });
    }
    if (code === 'PGRST205' || code === '42P01') {
      return Response.json({ error: 'Connector database table is missing. Apply pending Supabase migrations.' }, { status: 503, headers });
    }
    return Response.json({ error: 'Could not save connector. Please retry.' }, { status: 503, headers });
  }
}

export async function PATCH(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const body = await request.json().catch(() => ({}));
    const rawConnectorId: unknown = body?.connectorId;
    if (!isSupportedConnectorId(rawConnectorId)) {
      return Response.json({ error: 'Missing or unsupported connectorId.' }, { status: 400, headers });
    }
    const connectorId: ServiceConnectorId = rawConnectorId;
    const validActions = new Set(CONNECTOR_CATALOG[connectorId].actions.map(a => a.id));
    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body?.enabled === 'boolean') updates.enabled = body.enabled;
    if (Array.isArray(body?.enabledActions)) {
      updates.enabled_actions = body.enabledActions.filter((a: unknown): a is string => typeof a === 'string' && validActions.has(a));
    }

    const { data, error } = await serviceDb()
      .from('service_connectors')
      .update(updates)
      .eq('user_id', userId)
      .eq('connector_id', connectorId)
      .select('id,connector_id,account_label,masked_token,scopes,enabled_actions,enabled,status,last_error,updated_at')
      .single();
    if (error || !data) return Response.json({ error: 'Connector not found.' }, { status: 404, headers });
    return Response.json({ connector: toPublicConnector(data) }, { headers });
  } catch {
    return Response.json({ error: 'Could not update connector.' }, { status: 503, headers });
  }
}

export async function DELETE(request: Request) {
  const denied = requireDeploymentAccess(request);
  if (denied) return denied;
  try {
    const userId = await authenticatedUser(request);
    if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401, headers });
    const url = new URL(request.url);
    const body = url.searchParams.get('connectorId') ? null : await request.json().catch(() => null);
    const connectorId = url.searchParams.get('connectorId') || body?.connectorId;
    if (!isSupportedConnectorId(connectorId)) {
      return Response.json({ error: 'Missing or unsupported connectorId.' }, { status: 400, headers });
    }

    const { error } = await serviceDb()
      .from('service_connectors')
      .delete()
      .eq('user_id', userId)
      .eq('connector_id', connectorId);
    if (error) throw error;
    return Response.json({ ok: true }, { headers });
  } catch {
    return Response.json({ error: 'Could not disconnect service.' }, { status: 503, headers });
  }
}
