import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';

export async function connectorFetchJson(
  url: string,
  init: RequestInit = {},
  timeoutMs = 20_000,
): Promise<{ status: number; data: unknown }> {
  const res = await fetch(url, {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text().catch(() => '');
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.slice(0, 1000) };
    }
  }
  if (!res.ok) {
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const nestedErr = obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>).message : undefined;
    const msg = String(obj.message || obj.detail || nestedErr || obj.error || `Provider API error (${res.status})`);
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return { status: res.status, data };
}

export function connectorTool(
  spec: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
    readOnly: boolean;
  },
  handler: (args: Record<string, unknown>) => Promise<ToolResult>,
): RegisteredTool {
  return {
    name: spec.name,
    options: {
      requiresConfirmation: !spec.readOnly,
      readOnly: spec.readOnly,
      category: spec.readOnly ? 'retrieval' : 'action',
      source: 'connector',
      group: 'connectors',
    },
    schema: {
      type: 'function',
      function: {
        name: spec.name,
        description: spec.description,
        parameters: spec.parameters,
      },
    },
    handler,
  };
}
