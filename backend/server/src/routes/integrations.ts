import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { CONNECTOR_IDS, type ServiceConnectorId } from '@void/shared/integrations.mjs';
import { discoverMcpTools } from '../mcp/mcp-manager.js';
import { validateConnectorToken } from '../connectors/connector-registry.js';
import { sanitizeProviderErrorMessage } from '../lib/error-redaction.js';

export const integrationsRouter = Router();

const discoverSchema = z.object({
  endpointUrl: z.string().url().max(500),
  transport: z.enum(['streamable_http', 'sse']).default('streamable_http'),
  headers: z.record(z.string().min(1).max(120), z.string().max(4096)).optional(),
});

const validateConnectorSchema = z.object({
  connectorId: z.string().refine(
    (id): id is ServiceConnectorId => (CONNECTOR_IDS as readonly string[]).includes(id),
    'Unsupported connector id',
  ),
  token: z.string().min(1).max(4096),
});

integrationsRouter.post('/mcp/discover', async (req: Request, res: Response) => {
  const parsed = discoverSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid HTTPS MCP endpoint URL and transport.' });
    return;
  }
  try {
    const tools = await discoverMcpTools(parsed.data);
    res.json({ tools });
  } catch (err) {
    res.status(400).json({ error: sanitizeProviderErrorMessage(err) || 'Could not inspect MCP server.' });
  }
});

integrationsRouter.post('/connectors/validate', async (req: Request, res: Response) => {
  const parsed = validateConnectorSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a supported connector id and access token.' });
    return;
  }
  try {
    const verified = await validateConnectorToken(parsed.data.connectorId, parsed.data.token);
    res.json(verified);
  } catch (err) {
    res.status(400).json({ error: sanitizeProviderErrorMessage(err) || 'Could not validate connector token.' });
  }
});
