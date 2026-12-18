import { decrypt } from '../lib/crypto.js';
import type { ServiceConnectorId, McpTransportKind } from '@void/shared/integrations.mjs';
import { buildScopedMcpTools, type DiscoveredMcpTool, type ScopedMcpServerConfig } from '../mcp/mcp-manager.js';
import { buildScopedConnectorTools, type ScopedConnectorConfig } from '../connectors/connector-registry.js';
import type { RegisteredTool } from './tool-registry.js';

export interface SealedMcpServerInput {
  id: string;
  name: string;
  endpointUrl: string;
  transport: McpTransportKind;
  encryptedHeaders?: string | null;
  headersIv?: string | null;
  headersAuthTag?: string | null;
  discoveredTools: Array<{
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
    readOnly?: boolean;
  }>;
  enabledTools: string[];
}

export interface SealedConnectorInput {
  id?: string;
  connectorId: ServiceConnectorId;
  encryptedToken: string;
  iv: string;
  authTag: string;
  enabledActions?: string[];
}

export interface IntegrationsRuntimeInput {
  mcpServers?: SealedMcpServerInput[];
  connectors?: SealedConnectorInput[];
}

function decryptMcpHeaders(server: SealedMcpServerInput): Record<string, string> | undefined {
  if (!server.encryptedHeaders || !server.headersIv || !server.headersAuthTag) return undefined;
  try {
    const raw = decrypt(server.encryptedHeaders, server.headersIv, server.headersAuthTag);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return undefined;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string' && k.trim()) headers[k.trim()] = v;
    }
    return Object.keys(headers).length ? headers : undefined;
  } catch {
    return undefined;
  }
}

function toDiscoveredTool(raw: SealedMcpServerInput['discoveredTools'][number]): DiscoveredMcpTool {
  return {
    name: raw.name,
    description: raw.description || '',
    inputSchema: raw.inputSchema && typeof raw.inputSchema === 'object' ? raw.inputSchema : { type: 'object', properties: {} },
    readOnly: Boolean(raw.readOnly),
  };
}

/**
 * Compiles per-request encrypted MCP servers and service connectors into scoped
 * RegisteredTool definitions for `withScopedTools(...)`. Never logs decrypted secrets.
 */
export function compileIntegrationsRuntime(input?: IntegrationsRuntimeInput): {
  scopedTools: RegisteredTool[];
  contextSummary: string;
} {
  if (!input) return { scopedTools: [], contextSummary: '' };

  const mcpConfigs: ScopedMcpServerConfig[] = [];
  for (const srv of input.mcpServers || []) {
    mcpConfigs.push({
      id: srv.id,
      name: srv.name,
      transport: srv.transport,
      endpointUrl: srv.endpointUrl,
      headers: decryptMcpHeaders(srv),
      discoveredTools: srv.discoveredTools.map(toDiscoveredTool),
      enabledTools: srv.enabledTools,
    });
  }

  const connectorConfigs: ScopedConnectorConfig[] = [];
  for (const conn of input.connectors || []) {
    try {
      const token = decrypt(conn.encryptedToken, conn.iv, conn.authTag);
      if (!token.trim()) continue;
      connectorConfigs.push({
        id: conn.id || conn.connectorId,
        connectorId: conn.connectorId,
        token,
        enabledActions: conn.enabledActions,
      });
    } catch {
      // Skip corrupt/unreadable connector ciphertext without failing the chat turn.
    }
  }

  const mcpTools = buildScopedMcpTools(mcpConfigs);
  const connectorTools = buildScopedConnectorTools(connectorConfigs);
  const scopedTools = [...mcpTools, ...connectorTools];
  if (scopedTools.length === 0) return { scopedTools: [], contextSummary: '' };

  const summaryParts: string[] = [];
  if (mcpConfigs.length > 0) {
    summaryParts.push(`MCP servers (${mcpConfigs.map(s => s.name).join(', ')})`);
  }
  if (connectorConfigs.length > 0) {
    summaryParts.push(`Connected apps (${connectorConfigs.map(c => c.connectorId).join(', ')})`);
  }
  const toolList = scopedTools.map(t => t.name).join(', ');
  return {
    scopedTools,
    contextSummary: `Active external integrations for this request: ${summaryParts.join('; ')}. Available external tools: ${toolList}. External write actions require interactive user approval.`,
  };
}
