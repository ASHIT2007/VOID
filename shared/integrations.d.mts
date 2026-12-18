export type McpTransportKind = 'streamable_http' | 'sse';
export type ServiceConnectorId = 'github' | 'notion' | 'slack' | 'google_workspace';
export type ToolGroup = 'web' | 'code' | 'files' | 'memory' | 'mcp' | 'connectors';

export interface ConnectorActionMeta {
  id: string;
  label: string;
  readOnly: boolean;
}

export interface ConnectorMeta {
  id: ServiceConnectorId;
  name: string;
  description: string;
  authLabel: string;
  tokenPlaceholder: string;
  tokenHint: string;
  actions: ConnectorActionMeta[];
}

export const MCP_TRANSPORTS: McpTransportKind[];
export const CONNECTOR_IDS: ServiceConnectorId[];
export const TOOL_GROUPS: ToolGroup[];
export const CONNECTOR_CATALOG: Record<ServiceConnectorId, ConnectorMeta>;

export function slugifyIdentifier(value: string, maxLen?: number): string;
export function mcpToolName(serverNameOrId: string, toolName: string, collisionSuffix?: string): string;
export function normalizeToolGroups(value: unknown): ToolGroup[] | undefined;
