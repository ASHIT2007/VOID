import type { ServiceConnectorId } from '@void/shared/integrations.mjs';
import type { RegisteredTool } from '../agent/tool-registry.js';
import { buildGithubTools, validateGithubToken } from './github.js';
import { buildNotionTools, validateNotionToken } from './notion.js';
import { buildSlackTools, validateSlackToken } from './slack.js';
import { buildGoogleWorkspaceTools, validateGoogleWorkspaceToken } from './google-workspace.js';

export interface ScopedConnectorConfig {
  id: string;
  connectorId: ServiceConnectorId;
  token: string;
  enabledActions?: string[];
}

type TokenValidator = (token: string) => Promise<{ accountLabel: string; scopes: string[] }>;
type ToolBuilder = (token: string, enabledActions?: string[]) => RegisteredTool[];

const CONNECTOR_VALIDATORS: Record<ServiceConnectorId, TokenValidator> = {
  github: validateGithubToken,
  notion: validateNotionToken,
  slack: validateSlackToken,
  google_workspace: validateGoogleWorkspaceToken,
};

const CONNECTOR_BUILDERS: Record<ServiceConnectorId, ToolBuilder> = {
  github: buildGithubTools,
  notion: buildNotionTools,
  slack: buildSlackTools,
  google_workspace: buildGoogleWorkspaceTools,
};

export async function validateConnectorToken(
  connectorId: ServiceConnectorId,
  token: string,
): Promise<{ accountLabel: string; scopes: string[] }> {
  const clean = token.trim();
  if (!clean) throw new Error('Enter a connector token.');
  const validator = CONNECTOR_VALIDATORS[connectorId];
  if (!validator) throw new Error(`Unsupported connector: ${connectorId}`);
  return validator(clean);
}

export function buildScopedConnectorTools(connectors: ScopedConnectorConfig[]): RegisteredTool[] {
  const tools: RegisteredTool[] = [];
  for (const conn of connectors) {
    if (!conn.token) continue;
    const builder = CONNECTOR_BUILDERS[conn.connectorId];
    if (builder) tools.push(...builder(conn.token, conn.enabledActions));
  }
  return tools;
}
