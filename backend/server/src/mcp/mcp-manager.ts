import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { isPublicAddress } from '@void/shared/safe-fetch.mjs';
import { mcpToolName, type McpTransportKind } from '@void/shared/integrations.mjs';
import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';

export interface DiscoveredMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}

export interface ScopedMcpServerConfig {
  id: string;
  name: string;
  transport: McpTransportKind;
  endpointUrl: string;
  headers?: Record<string, string>;
  discoveredTools: DiscoveredMcpTool[];
  enabledTools: string[];
}

const MAX_MCP_TOOLS_PER_SERVER = 40;
const MCP_DISCOVER_TIMEOUT_MS = 18_000;
const MCP_CALL_TIMEOUT_MS = 25_000;

export async function assertSafeMcpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Enter a valid HTTPS MCP server URL.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('MCP servers must use HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('MCP server URL must not embed credentials; pass headers separately.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw new Error('Private or localhost MCP URLs are not permitted on the server.');
  }
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true }).catch(() => []);
  if (!addresses.length || addresses.some(a => !isPublicAddress(a.address))) {
    throw new Error('MCP URL resolved to a non-public network address.');
  }
  return parsed;
}

function sanitizeHeaders(headers?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const [k, v] of Object.entries(headers)) {
    const cleanKey = k.trim();
    if (!cleanKey || typeof v !== 'string') continue;
    if (/^[\r\n]/.test(cleanKey) || /[\r\n]/.test(v)) continue;
    out[cleanKey] = v;
  }
  return out;
}

function normalizeParametersSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }
  const obj = schema as Record<string, unknown>;
  return {
    type: 'object',
    properties: (obj.properties && typeof obj.properties === 'object' && !Array.isArray(obj.properties))
      ? obj.properties : {},
    ...(Array.isArray(obj.required) ? { required: obj.required.filter(r => typeof r === 'string') } : {}),
  };
}

async function withMcpClient<T>(
  endpointUrl: string,
  transportKind: McpTransportKind,
  headers: Record<string, string> | undefined,
  timeoutMs: number,
  fn: (client: Client) => Promise<T>,
): Promise<T> {
  const safeUrl = await assertSafeMcpUrl(endpointUrl);
  const cleanHeaders = sanitizeHeaders(headers);
  const client = new Client(
    { name: 'void-mcp-client', version: '1.0.0' },
    { capabilities: {} },
  );

  const requestInit: RequestInit = Object.keys(cleanHeaders).length
    ? { headers: cleanHeaders }
    : {};

  const transport = transportKind === 'sse'
    ? new SSEClientTransport(safeUrl, { requestInit })
    : new StreamableHTTPClientTransport(safeUrl, { requestInit });

  const timer = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`MCP request timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs)
  );

  try {
    await Promise.race([client.connect(transport), timer]);
    return await Promise.race([fn(client), timer]);
  } finally {
    await Promise.allSettled([
      client.close(),
      typeof (transport as { close?: () => Promise<void> }).close === 'function'
        ? (transport as { close: () => Promise<void> }).close()
        : Promise.resolve(),
    ]);
  }
}

export async function discoverMcpTools(config: {
  endpointUrl: string;
  transport: McpTransportKind;
  headers?: Record<string, string>;
}): Promise<DiscoveredMcpTool[]> {
  return withMcpClient(
    config.endpointUrl,
    config.transport,
    config.headers,
    MCP_DISCOVER_TIMEOUT_MS,
    async (client) => {
      const response = await client.listTools();
      const rawTools = Array.isArray(response?.tools) ? response.tools : [];
      return rawTools.slice(0, MAX_MCP_TOOLS_PER_SERVER).map((t) => ({
        name: String(t.name || '').slice(0, 128),
        description: String(t.description || `Invoke MCP tool ${t.name}`).slice(0, 500),
        inputSchema: normalizeParametersSchema(t.inputSchema),
        readOnly: t.annotations?.readOnlyHint === true,
      })).filter(t => Boolean(t.name));
    },
  );
}

function formatMcpCallResult(res: Awaited<ReturnType<Client['callTool']>>): ToolResult {
  const contentBlocks = Array.isArray(res?.content) ? res.content : [];
  const textParts: string[] = [];
  for (const block of contentBlocks) {
    if (block && typeof block === 'object') {
      const b = block as Record<string, unknown>;
      if (b.type === 'text' && typeof b.text === 'string') {
        textParts.push(b.text);
      } else {
        textParts.push(JSON.stringify(b));
      }
    }
  }
  const combined = textParts.join('\n').trim() || JSON.stringify(res || {});
  const capped = combined.length > 24_000 ? `${combined.slice(0, 24_000)}\n...[truncated]` : combined;
  if (res?.isError) {
    return { content: capped, error: capped };
  }
  return { content: capped };
}

export function buildScopedMcpTools(servers: ScopedMcpServerConfig[]): RegisteredTool[] {
  const usedNames = new Set<string>();
  const tools: RegisteredTool[] = [];

  for (const server of servers) {
    const enabledSet = new Set(server.enabledTools || []);
    for (const remoteTool of server.discoveredTools || []) {
      if (enabledSet.size > 0 && !enabledSet.has(remoteTool.name)) continue;

      let candidateName = mcpToolName(server.name || server.id, remoteTool.name);
      if (usedNames.has(candidateName)) {
        candidateName = mcpToolName(server.name || server.id, remoteTool.name, server.id.slice(0, 6));
      }
      let counter = 2;
      while (usedNames.has(candidateName)) {
        candidateName = mcpToolName(server.name || server.id, remoteTool.name, String(counter++));
      }
      usedNames.add(candidateName);

      const originalName = remoteTool.name;
      const readOnly = remoteTool.readOnly === true;

      tools.push({
        name: candidateName,
        schema: {
          type: 'function',
          function: {
            name: candidateName,
            description: `[MCP · ${server.name}] ${remoteTool.description}`,
            parameters: normalizeParametersSchema(remoteTool.inputSchema),
          },
        },
        options: {
          requiresConfirmation: !readOnly,
          readOnly,
          category: readOnly ? 'retrieval' : 'action',
          source: 'mcp',
          group: 'mcp',
        },
        handler: async (args: Record<string, unknown>): Promise<ToolResult> => {
          try {
            const rawResult = await withMcpClient(
              server.endpointUrl,
              server.transport,
              server.headers,
              MCP_CALL_TIMEOUT_MS,
              (client) => client.callTool({ name: originalName, arguments: args || {} }),
            );
            return formatMcpCallResult(rawResult);
          } catch (error) {
            const msg = error instanceof Error ? error.message : 'MCP invocation failed';
            return { content: `Error calling MCP tool ${originalName}: ${msg}`, error: msg };
          }
        },
      });
    }
  }

  return tools;
}
