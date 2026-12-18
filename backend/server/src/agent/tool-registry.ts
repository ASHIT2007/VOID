import { AsyncLocalStorage } from 'node:async_hooks';
import type { ChatToolDefinition } from '@void/shared/types.js';
import type { ToolGroup } from '@void/shared/integrations.mjs';

/** Result returned by every tool handler. */
export interface ToolImage {
  url: string;
  title?: string;
  mimeType?: string;
  sourceUrl?: string;
  sourceDomain?: string;
  attribution?: string;
  alt?: string;
  query?: string;
  width?: number;
  height?: number;
  score?: number;
  confidence?: number;
  verified?: boolean;
}

export interface ToolResult {
  content: string;
  /** Registry discovery only; never inferred from untrusted retrieved text. */
  availableTools?: string[];
  images?: ToolImage[];
  files?: { name: string; url: string; mimeType: string }[];
  sources?: { url: string; title: string; content?: string }[];
  error?: string;
}

/** Signature every tool handler must implement. */
export type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

/** Per-tool behavioural flags. */
export interface ToolOptions {
  requiresConfirmation: boolean;
  readOnly: boolean;
  category: 'retrieval' | 'code' | 'file' | 'memory' | 'data' | 'action' | 'meta';
  source?: 'builtin' | 'mcp' | 'connector';
  group?: ToolGroup;
}

/** A fully-registered tool ready for dispatch. */
export interface RegisteredTool {
  name: string;
  schema: ChatToolDefinition;
  handler: ToolHandler;
  options: ToolOptions;
}

// ── Module-level built-in registry + per-request scoped registry ────────
const registry = new Map<string, RegisteredTool>();
const scopedStore = new AsyncLocalStorage<Map<string, RegisteredTool>>();

/** Execute callback with request-scoped tools (MCP / user Connectors), isolated per turn. */
export function withScopedTools<T>(tools: RegisteredTool[], callback: () => Promise<T>): Promise<T> {
  const merged = new Map(scopedStore.getStore() || []);
  for (const tool of tools) {
    merged.set(tool.name, tool);
  }
  return scopedStore.run(merged, callback);
}

/** Return only request-scoped tools active in the current async execution context. */
export function getScopedTools(): RegisteredTool[] {
  const scoped = scopedStore.getStore();
  return scoped ? Array.from(scoped.values()) : [];
}

/** Register a tool so the agent loop can discover and call it. */
export function registerTool(
  name: string,
  schema: ChatToolDefinition,
  handler: ToolHandler,
  options: ToolOptions,
): void {
  registry.set(name, { name, schema, handler, options: { source: 'builtin', ...options } });
}

/** Look up a single tool by name (checking per-request scoped tools first). */
export function getTool(name: string): RegisteredTool | undefined {
  return scopedStore.getStore()?.get(name) ?? registry.get(name);
}

/** Return every built-in plus currently scoped tool. */
export function getAllTools(): RegisteredTool[] {
  const scoped = scopedStore.getStore();
  if (!scoped || scoped.size === 0) return Array.from(registry.values());
  const combined = new Map(registry);
  for (const [name, tool] of scoped.entries()) combined.set(name, tool);
  return Array.from(combined.values());
}

/** Return only the OpenAI-shaped schemas (for injection into the LLM prompt). */
export function getAllToolSchemas(): ChatToolDefinition[] {
  return getAllTools().map((t) => t.schema);
}

/** Return tools belonging to a given category. */
export function getToolsByCategory(category: ToolOptions['category']): RegisteredTool[] {
  return getAllTools().filter((t) => t.options.category === category);
}

/** Infer semantic ToolGroup for built-in or scoped tools. */
export function toolGroupOf(tool: RegisteredTool): ToolGroup {
  if (tool.options.group) return tool.options.group;
  if (tool.options.source === 'mcp') return 'mcp';
  if (tool.options.source === 'connector') return 'connectors';
  if (tool.options.category === 'code') return 'code';
  if (tool.options.category === 'file') return 'files';
  if (tool.options.category === 'memory') return 'memory';
  return 'web';
}

/** Filter a list of tool names to those allowed by specific ToolGroups. */
export function filterToolsByGroups(toolNames: string[], allowedGroups?: ToolGroup[]): string[] {
  if (!allowedGroups || allowedGroups.length === 0) return toolNames;
  const groupSet = new Set(allowedGroups);
  return toolNames.filter((name) => {
    if (name === 'tool_search') return true;
    const tool = getTool(name);
    return tool ? groupSet.has(toolGroupOf(tool)) : false;
  });
}
