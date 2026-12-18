import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_CATALOG,
  CONNECTOR_IDS,
  mcpToolName,
  normalizeToolGroups,
} from '@void/shared/integrations.mjs';
import {
  defaultExecutionConfig,
  parseExecutionConfig,
  SWARM_PRESETS,
} from '@void/shared/execution-config.mjs';

const m1 = '11111111-1111-4111-8111-111111111111';
const m2 = '22222222-2222-4222-8222-222222222222';

describe('shared integrations helpers & swarm execution config', () => {
  it('generates <=64-char provider-safe MCP tool names', () => {
    const long = mcpToolName('My Very Long Company Production Server', 'fetch_all_enterprise_customer_records_by_region_and_quarter', 'v2');
    expect(long.length).toBeLessThanOrEqual(64);
    expect(long.startsWith('mcp__')).toBe(true);
  });

  it('marks external connector write actions as confirmation-gated', () => {
    expect(CONNECTOR_IDS).toEqual(['github', 'notion', 'slack', 'google_workspace']);
    expect(CONNECTOR_CATALOG.github.actions.find(a => a.id === 'github_create_issue')?.readOnly).toBe(false);
    expect(CONNECTOR_CATALOG.notion.actions.find(a => a.id === 'notion_create_page')?.readOnly).toBe(false);
    expect(CONNECTOR_CATALOG.slack.actions.find(a => a.id === 'slack_post_message')?.readOnly).toBe(false);
    expect(CONNECTOR_CATALOG.google_workspace.actions.find(a => a.id === 'gmail_send_message')?.readOnly).toBe(false);
    expect(CONNECTOR_CATALOG.google_workspace.actions.find(a => a.id === 'gdrive_search_files')?.readOnly).toBe(true);
  });

  it('filters unsupported legacy service_connectors rows when building BYOK context', async () => {
    const { loadIntegrationsCredentials } = await import('@/lib/ai/server');
    const fakeDb = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: async () => ({
                data: table === 'mcp_servers'
                  ? []
                  : [
                      { id: 'c1', connector_id: 'github', encrypted_token: 'enc', token_iv: 'iv', token_auth_tag: 'tag', enabled_actions: ['github_search_repos'] },
                      { id: 'c2', connector_id: 'gradio_video', encrypted_token: 'enc', token_iv: 'iv', token_auth_tag: 'tag', enabled_actions: ['generate_video'] },
                    ],
                error: null,
              }),
            }),
          }),
        }),
      }),
    };
    const res = await loadIntegrationsCredentials('user-1', fakeDb as never);
    expect(res?.connectors.map(c => c.connectorId)).toEqual(['github']);
  });

  it('validates toolGroups and swarm configuration bounds cleanly', () => {
    expect(normalizeToolGroups(['web', 'invalid_group', 'mcp', 'web'])).toEqual(['web', 'mcp']);

    const parsed = parseExecutionConfig({
      ...defaultExecutionConfig(m1),
      executionMode: 'swarm',
      quotaMode: 'full_team',
      maxParallelWorkers: 4,
      roles: [
        { id: 'r1', name: 'Researcher', kind: 'researcher', modelId: m2, instruction: '', toolGroups: ['web', 'mcp'] },
      ],
    });
    expect(parsed.executionMode).toBe('swarm');
    expect(parsed.quotaMode).toBe('full_team');
    expect(parsed.maxParallelWorkers).toBe(4);
    expect(parsed.roles[0].toolGroups).toEqual(['web', 'mcp']);

    expect(() => parseExecutionConfig({ ...defaultExecutionConfig(m1), executionMode: 'parallel_invalid' })).toThrow();
    expect(() => parseExecutionConfig({ ...defaultExecutionConfig(m1), quotaMode: 'invalid_quota' })).toThrow();
    expect(() => parseExecutionConfig({ ...defaultExecutionConfig(m1), maxParallelWorkers: 5 })).toThrow();
  });

  it('validates all built-in SWARM_PRESETS against parseExecutionConfig', () => {
    expect(SWARM_PRESETS.length).toBe(3);
    for (const preset of SWARM_PRESETS) {
      const hydrated = parseExecutionConfig({
        version: 1,
        primaryModelId: m1,
        executionMode: preset.executionMode,
        maxParallelWorkers: preset.maxParallelWorkers,
        fallbackModelIds: [],
        roles: preset.roles.map(r => ({ ...r, modelId: m2 })),
      });
      expect(hydrated.executionMode).toBe('swarm');
      expect(hydrated.roles.length).toBeGreaterThanOrEqual(3);
    }
  });
});
