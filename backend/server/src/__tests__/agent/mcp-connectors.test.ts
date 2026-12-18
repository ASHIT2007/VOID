import { beforeAll, describe, expect, it } from 'vitest';
import { encrypt } from '../../lib/crypto.js';
import { assertSafeMcpUrl, buildScopedMcpTools } from '../../mcp/mcp-manager.js';
import { buildScopedConnectorTools } from '../../connectors/connector-registry.js';
import { compileIntegrationsRuntime } from '../../agent/integrations-runtime.js';
import {
  filterToolsByGroups,
  getScopedTools,
  withScopedTools,
  type RegisteredTool,
} from '../../agent/tool-registry.js';

beforeAll(() => {
  process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
});

describe('MCP security and scoped tool isolation', () => {
  it('blocks non-HTTPS and private/loopback URLs against SSRF', async () => {
    await expect(assertSafeMcpUrl('http://example.com/mcp')).rejects.toThrow(/https/i);
    await expect(assertSafeMcpUrl('https://localhost:8443/mcp')).rejects.toThrow();
    await expect(assertSafeMcpUrl('https://127.0.0.1/mcp')).rejects.toThrow();
    await expect(assertSafeMcpUrl('https://169.254.169.254/latest')).rejects.toThrow();
    await expect(assertSafeMcpUrl('https://10.0.0.12/mcp')).rejects.toThrow();
    await expect(assertSafeMcpUrl('https://[::1]/mcp')).rejects.toThrow();
  });

  it('builds strictly <=64 char OpenAI/Groq-safe tool names and confirmation gates', () => {
    const serverName = 'ExtremelyLongProductionEnterpriseMcpServerIdentifier';
    const tools = buildScopedMcpTools([{
      id: 'srv-1',
      name: serverName,
      transport: 'streamable_http',
      endpointUrl: 'https://mcp.example.com/mcp',
      discoveredTools: [
        { name: 'read_very_long_repository_documentation_summary_metadata', description: 'Read docs', inputSchema: { type: 'object', properties: {} }, readOnly: true },
        { name: 'execute_destructive_database_schema_migration_action', description: 'Write action', inputSchema: { type: 'object', properties: {} }, readOnly: false },
        { name: 'disabled_tool', description: 'Should be skipped', inputSchema: { type: 'object', properties: {} }, readOnly: true },
      ],
      enabledTools: [
        'read_very_long_repository_documentation_summary_metadata',
        'execute_destructive_database_schema_migration_action',
      ],
    }]);

    expect(tools).toHaveLength(2);
    for (const tool of tools) {
      expect(tool.name.length).toBeLessThanOrEqual(64);
      expect(tool.options.source).toBe('mcp');
      expect(tool.options.group).toBe('mcp');
    }
    expect(tools[0].options.requiresConfirmation).toBe(false);
    expect(tools[1].options.requiresConfirmation).toBe(true);
  });

  it('isolates scoped tools per async request context', async () => {
    const makeTool = (name: string): RegisteredTool => ({
      name,
      schema: { type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } },
      handler: async () => ({ content: name }),
      options: { requiresConfirmation: false, readOnly: true, category: 'mcp', source: 'mcp', group: 'mcp' },
    });

    expect(getScopedTools()).toEqual([]);

    const [a, b] = await Promise.all([
      withScopedTools([makeTool('mcp__user_a__read')], async () => {
        await new Promise(r => setTimeout(r, 15));
        return getScopedTools().map(t => t.name);
      }),
      withScopedTools([makeTool('mcp__user_b__read')], async () => {
        await new Promise(r => setTimeout(r, 5));
        return getScopedTools().map(t => t.name);
      }),
    ]);

    expect(a).toEqual(['mcp__user_a__read']);
    expect(b).toEqual(['mcp__user_b__read']);
    expect(getScopedTools()).toEqual([]);
  });
});

describe('Service connectors and encrypted runtime compilation', () => {
  it('enforces confirmation on write actions and respects enabledActions', async () => {
    const tools = buildScopedConnectorTools([
      { id: 'gh', connectorId: 'github', token: 'ghp_testtoken123', enabledActions: ['github_search_repos', 'github_create_issue'] },
      { id: 'nt', connectorId: 'notion', token: 'ntn_testtoken123', enabledActions: ['notion_create_page'] },
      { id: 'sl', connectorId: 'slack', token: 'xoxb-testtoken123', enabledActions: ['slack_list_channels', 'slack_post_message'] },
    ]);

    const byName = new Map(tools.map(t => [t.name, t]));
    expect([...byName.keys()].sort()).toEqual([
      'github_create_issue',
      'github_search_repos',
      'notion_create_page',
      'slack_list_channels',
      'slack_post_message',
    ]);
    expect(byName.get('github_search_repos')?.options.requiresConfirmation).toBe(false);
    expect(byName.get('github_create_issue')?.options.requiresConfirmation).toBe(true);
    expect(byName.get('notion_create_page')?.options.requiresConfirmation).toBe(true);
    expect(byName.get('slack_list_channels')?.options.requiresConfirmation).toBe(false);
    expect(byName.get('slack_post_message')?.options.requiresConfirmation).toBe(true);
    await withScopedTools(tools, async () => {
      expect(filterToolsByGroups([...byName.keys()], ['connectors'])).toHaveLength(5);
      expect(filterToolsByGroups([...byName.keys()], ['web'])).toHaveLength(0);
    });
  });

  it('compiles encrypted connectors and MCP headers without leaking secrets into contextSummary', () => {
    const secretToken = 'github_pat_super_secret_value_12345';
    const sealed = encrypt(secretToken);
    const { scopedTools, contextSummary } = compileIntegrationsRuntime({
      mcpServers: [{
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Linear',
        endpointUrl: 'https://mcp.linear.app/sse',
        transport: 'sse',
        discoveredTools: [{ name: 'list_issues', description: 'List issues', readOnly: true }],
        enabledTools: ['list_issues'],
      }],
      connectors: [{
        connectorId: 'github',
        encryptedToken: sealed.encrypted,
        iv: sealed.iv,
        authTag: sealed.authTag,
        enabledActions: ['github_search_repos'],
      }],
    });

    expect(scopedTools.map(t => t.name)).toEqual(['mcp__linear__list_issues', 'github_search_repos']);
    expect(contextSummary).toContain('Linear');
    expect(contextSummary).toContain('github');
    expect(contextSummary).not.toContain(secretToken);
  });

  it('registers Google Workspace connector with read/approval gates', async () => {
    const tools = buildScopedConnectorTools([
      { id: 'gw', connectorId: 'google_workspace', token: 'ya29_test_token', enabledActions: ['gdrive_search_files', 'gmail_send_message', 'gcal_list_events', 'gcal_create_event'] },
    ]);

    const byName = new Map(tools.map(t => [t.name, t]));
    expect([...byName.keys()].sort()).toEqual([
      'gcal_create_event',
      'gcal_list_events',
      'gdrive_search_files',
      'gmail_send_message',
    ]);
    expect(byName.get('gdrive_search_files')?.options.requiresConfirmation).toBe(false);
    expect(byName.get('gcal_list_events')?.options.requiresConfirmation).toBe(false);
    expect(byName.get('gmail_send_message')?.options.requiresConfirmation).toBe(true);
    expect(byName.get('gcal_create_event')?.options.requiresConfirmation).toBe(true);
  });
});
