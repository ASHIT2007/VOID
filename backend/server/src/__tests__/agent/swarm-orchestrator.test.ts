import { describe, expect, it } from 'vitest';
import type { ExecutionRole } from '@void/shared/execution-config.mjs';
import { buildSwarmWaves, SwarmBoard } from '../../agent/swarm-orchestrator.js';
import { filterToolsByGroups, withScopedTools, type RegisteredTool } from '../../agent/tool-registry.js';

const m1 = '11111111-1111-4111-8111-111111111111';

describe('Swarm orchestrator wave planning & blackboard', () => {
  it('groups researcher/custom into wave 1, analyst into wave 2, and critic into verification wave', () => {
    const roles: ExecutionRole[] = [
      { id: 'r1', name: 'Web Scout', kind: 'researcher', modelId: m1, instruction: '' },
      { id: 'c1', name: 'MCP Scout', kind: 'custom', modelId: m1, instruction: 'Query MCP', toolGroups: ['mcp'] },
      { id: 'a1', name: 'Data Analyst', kind: 'analyst', modelId: m1, instruction: '' },
      { id: 'fc', name: 'Fact Checker', kind: 'fact_checker', modelId: m1, instruction: '' },
      { id: 'aw', name: 'Synthesizer', kind: 'answer_writer', modelId: m1, instruction: '' },
    ];

    const { waves, critics, writer } = buildSwarmWaves(roles);
    expect(waves).toHaveLength(3);
    expect(waves[0].map(r => r.id)).toEqual(['r1', 'c1']);
    expect(waves[1].map(r => r.id)).toEqual(['a1']);
    expect(waves[2].map(r => r.id)).toEqual(['fc']);
    expect(critics.map(c => c.id)).toEqual(['fc']);
    expect(writer?.id).toBe('aw');
  });

  it('tracks live swarm_update state cleanly on SwarmBoard', () => {
    const roles: ExecutionRole[] = [
      { id: 'r1', name: 'Researcher', kind: 'researcher', modelId: m1, instruction: '' },
      { id: 'fc', name: 'Critic', kind: 'fact_checker', modelId: m1, instruction: '' },
    ];
    const { waves } = buildSwarmWaves(roles);
    const board = new SwarmBoard(waves, 'Writer');

    const initial = board.snapshot('planning', 'Mapping tasks');
    expect(initial.type).toBe('swarm_update');
    expect(initial.mode).toBe('swarm');
    expect(initial.round).toBe(1);
    expect(initial.waves).toHaveLength(2);
    expect(initial.nodes.map(n => n.status)).toEqual(['queued', 'queued', 'queued']);

    const node = board.nodes.get('r1')!;
    node.status = 'completed';
    node.findingCount = 4;
    const after = board.snapshot('critique');
    expect(after.nodes.find(n => n.id === 'r1')?.findingCount).toBe(4);
  });

  it('isolates scoped and builtin tools strictly by toolGroups', async () => {
    const tools: RegisteredTool[] = [
      {
        name: 'web_search',
        schema: { type: 'function', function: { name: 'web_search', description: 'web', parameters: { type: 'object', properties: {} } } },
        handler: async () => ({ content: '' }),
        options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'builtin', group: 'web' },
      },
      {
        name: 'code_execution',
        schema: { type: 'function', function: { name: 'code_execution', description: 'code', parameters: { type: 'object', properties: {} } } },
        handler: async () => ({ content: '' }),
        options: { requiresConfirmation: false, readOnly: true, category: 'code', source: 'builtin', group: 'code' },
      },
    ];

    await withScopedTools(tools, async () => {
      expect(filterToolsByGroups(['web_search', 'code_execution'], ['web'])).toEqual(['web_search']);
      expect(filterToolsByGroups(['web_search', 'code_execution'], ['code'])).toEqual(['code_execution']);
    });
  });
});
