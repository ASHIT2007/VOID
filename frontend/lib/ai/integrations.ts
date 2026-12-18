import 'server-only';
import { lookup } from 'node:dns/promises';
import { isPublicAddress } from '@void/shared/safe-fetch.mjs';
import { CONNECTOR_IDS, MCP_TRANSPORTS, type McpTransportKind, type ServiceConnectorId } from '@void/shared/integrations.mjs';
import { openKey, sealKey } from './server';

export interface PublicMcpTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  readOnly: boolean;
}

export interface PublicMcpServer {
  id: string;
  name: string;
  endpointUrl: string;
  transport: McpTransportKind;
  hasHeaders: boolean;
  cachedTools: PublicMcpTool[];
  enabledTools: string[];
  enabled: boolean;
  status: string;
  lastError: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface PublicConnector {
  id: string;
  connectorId: ServiceConnectorId;
  accountLabel: string;
  maskedToken: string;
  scopes: string[];
  enabledActions: string[];
  enabled: boolean;
  status: string;
  lastError: string | null;
  updatedAt: string;
}

export async function assertPublicHttpsMcpUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid HTTPS MCP server URL.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol !== 'https:'
    || parsed.username
    || parsed.password
    || host === 'localhost'
    || host.endsWith('.localhost')
    || host.endsWith('.local')
    || !host.includes('.')
  ) {
    throw new Error('MCP servers require a public HTTPS endpoint URL.');
  }
  const records = await lookup(host, { all: true }).catch(() => []);
  if (!records.length || records.some(rec => !isPublicAddress(rec.address))) {
    throw new Error('MCP server hostname did not resolve to a public address.');
  }
  return parsed.toString();
}

export function sanitizeMcpHeaders(input: unknown): Record<string, string> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(input)) {
    const k = rawKey.trim();
    if (!k || k.length > 100) continue;
    if (typeof rawValue !== 'string' || rawValue.length > 4096) continue;
    out[k] = rawValue;
  }
  return Object.keys(out).length ? out : null;
}

export function sealMcpHeaders(headers: Record<string, string> | null): {
  encrypted_headers: string | null;
  headers_iv: string | null;
  headers_auth_tag: string | null;
} {
  if (!headers || !Object.keys(headers).length) {
    return { encrypted_headers: null, headers_iv: null, headers_auth_tag: null };
  }
  const sealed = sealKey(JSON.stringify(headers));
  return {
    encrypted_headers: sealed.encrypted_api_key,
    headers_iv: sealed.key_iv,
    headers_auth_tag: sealed.key_auth_tag,
  };
}

export function openMcpHeaders(row: {
  encrypted_headers?: string | null;
  headers_iv?: string | null;
  headers_auth_tag?: string | null;
}): Record<string, string> | undefined {
  if (!row.encrypted_headers || !row.headers_iv || !row.headers_auth_tag) return undefined;
  try {
    const raw = openKey({
      encrypted_api_key: row.encrypted_headers,
      key_iv: row.headers_iv,
      key_auth_tag: row.headers_auth_tag,
    });
    return sanitizeMcpHeaders(JSON.parse(raw)) || undefined;
  } catch {
    return undefined;
  }
}

export function normalizeTransport(value: unknown): McpTransportKind {
  return value === 'sse' ? 'sse' : 'streamable_http';
}

export function isSupportedConnectorId(value: unknown): value is ServiceConnectorId {
  return typeof value === 'string' && (CONNECTOR_IDS as readonly string[]).includes(value);
}

export function isSupportedTransport(value: unknown): value is McpTransportKind {
  return typeof value === 'string' && (MCP_TRANSPORTS as readonly string[]).includes(value);
}

export function toPublicMcpServer(row: Record<string, unknown>): PublicMcpServer {
  return {
    id: String(row.id),
    name: String(row.name || 'MCP server'),
    endpointUrl: String(row.endpoint_url || ''),
    transport: normalizeTransport(row.transport),
    hasHeaders: Boolean(row.encrypted_headers),
    cachedTools: Array.isArray(row.cached_tools) ? (row.cached_tools as PublicMcpTool[]) : [],
    enabledTools: Array.isArray(row.enabled_tools) ? (row.enabled_tools as string[]) : [],
    enabled: Boolean(row.enabled),
    status: String(row.status || 'connected'),
    lastError: typeof row.last_error === 'string' ? row.last_error : null,
    lastSyncedAt: typeof row.last_synced_at === 'string' ? row.last_synced_at : null,
    createdAt: String(row.created_at || ''),
  };
}

export function toPublicConnector(row: Record<string, unknown>): PublicConnector {
  return {
    id: String(row.id),
    connectorId: String(row.connector_id) as ServiceConnectorId,
    accountLabel: String(row.account_label || ''),
    maskedToken: String(row.masked_token || '••••'),
    scopes: Array.isArray(row.scopes) ? (row.scopes as string[]) : [],
    enabledActions: Array.isArray(row.enabled_actions) ? (row.enabled_actions as string[]) : [],
    enabled: Boolean(row.enabled),
    status: String(row.status || 'connected'),
    lastError: typeof row.last_error === 'string' ? row.last_error : null,
    updatedAt: String(row.updated_at || ''),
  };
}
