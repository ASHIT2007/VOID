import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultExecutionConfig } from '@void/shared/execution-config.mjs';
const mocks = vi.hoisted(() => ({ loop: vi.fn(), media: vi.fn() }));
vi.mock('../../agent/agent-loop.js', () => ({ runAgentLoop: mocks.loop, RESPONSE_FORMATTING_POLICY: '' }));
vi.mock('../../agent/media-orchestrator.js', () => ({ runMediaWorker: mocks.media }));
import { runAdaptiveOrchestration } from '../../agent/multi-agent-orchestrator.js';
import { currentByokContext, withByokContext, type ByokContext } from '../../ai/byok-context.js';
import type { AgentEvent } from '../../agent/agent-loop.js';
const primary = '11111111-1111-4111-8111-111111111111', secondary = '22222222-2222-4222-8222-222222222222';
beforeEach(() => {
  mocks.media.mockReset().mockResolvedValue([]);
  mocks.loop.mockReset().mockImplementation(async options => {
    const text = options.sessionId?.startsWith('worker-') ? JSON.stringify({ status: 'ok', summary: 'Useful evidence about the requested subject.', findings: ['A relevant finding.'], claims: [], sources: [], risks: [], confidence: .8 }) : 'The complete final answer.';
    options.onEvent({ type: 'text_delta', content: text }); options.onEvent({ type: 'done', fullText: text });
  });
});
describe('configured sequential model roles', () => {
  it('preserves tool evidence when every adaptive specialist fails and recovery takes over', async () => {
    mocks.loop.mockImplementation(async options => {
      const worker = options.sessionId?.startsWith('worker-');
      if (worker) {
        options.onEvent({ type: 'tool_call', callId: 'recovered-call', name: 'calculator', args: { expression: '21*2' } });
        options.onEvent({ type: 'tool_result', callId: 'recovered-call', content: 'ACTUAL_RECOVERY_EVIDENCE = 42' });
      }
      const text = worker ? JSON.stringify({ status: 'failed', summary: 'Specialist could not finish its assignment.', findings: [], claims: [], sources: [], risks: [], confidence: 0 }) : 'Recovered answer using actual evidence.';
      options.onEvent({ type: 'text_delta', content: text }); options.onEvent({ type: 'done', fullText: text });
    });
    const context: ByokContext = { userId: primary, mode: 'AUTO', models: ['a', 'b'].map(id => ({ id, connectionId: id, providerId: 'openai', modelId: id, displayName: id,
      encryptedKey: 'unused', iv: 'unused', authTag: 'unused', enabled: true, capabilities: { text: true, streaming: true, vision: false, toolCalling: false } })) };
    await withByokContext(context, () => runAdaptiveOrchestration({ message: 'Compare and evaluate three database architectures', mode: 'normal', reasoningEffort: 'high', maxAgents: 2, onEvent: () => {} }));
    expect(mocks.loop.mock.calls.length).toBeGreaterThan(1);
    expect(mocks.loop.mock.calls.at(-1)![0].systemContext).toContain('ACTUAL_RECOVERY_EVIDENCE = 42');
    expect(mocks.loop.mock.calls.at(-1)![0].systemContext).toContain('"completed":false');
  });
  it('delivers specialist browser operations and actual tool evidence to the assigned writer', async () => {
    const implementation = mocks.loop.getMockImplementation()!;
    mocks.loop.mockImplementation(async options => {
      if (options.executionIdentity?.role === 'analyst') {
        options.onEvent({ type: 'tool_call', callId: 'file-call', name: 'file_read', args: { name: 'metrics.csv' } });
        options.onEvent({ type: 'client_tool', requestId: 'browser-request', userId: primary, token: 'a'.repeat(64), name: 'file_read', args: { name: 'metrics.csv' }, expiresAt: Date.now() + 1000 });
        options.onEvent({ type: 'tool_result', callId: 'file-call', content: 'ACTUAL_FILE_RESULT: revenue = 47' });
        options.onEvent({ type: 'error', message: 'Provider disconnected after the tool result' }); return;
      }
      await implementation(options);
    });
    const execution = { ...defaultExecutionConfig(primary), roles: [
      { id: 'analyse', name: 'Analyst', kind: 'analyst' as const, modelId: secondary, instruction: 'Read the file.' },
      { id: 'writer', name: 'Answer writer', kind: 'answer_writer' as const, modelId: primary, instruction: 'Use actual evidence.' },
    ] };
    const events: AgentEvent[] = [];
    await withByokContext({ userId: primary, mode: 'AUTO', models: [], execution } as ByokContext, () => runAdaptiveOrchestration({ message: 'Analyse metrics.csv', mode: 'normal', allowedTools: ['file_read', 'calculator'], onEvent: event => events.push(event) }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'client_tool', requestId: 'browser-request', role: 'analyst', agentId: 'analyse' }));
    const writer = mocks.loop.mock.calls.at(-1)![0];
    expect(writer.systemContext).toContain('ACTUAL_FILE_RESULT: revenue = 47');
    expect(writer.systemContext).toContain('"status":"partial"');
    expect(writer.allowedTools).toContain('file_read');
  });
  it('coordinates once, runs several roles on the same model in saved order, then uses the assigned writer', async () => {
    const sequence: string[] = []; let concurrent = 0;
    const implementation = mocks.loop.getMockImplementation()!;
    mocks.loop.mockImplementation(async options => { expect(concurrent).toBe(0); concurrent++; sequence.push(currentByokContext()?.assignedModelId || ''); await implementation(options); concurrent--; });
    const execution = { ...defaultExecutionConfig(primary), roles: [
      { id: 'research', name: 'Researcher', kind: 'researcher' as const, modelId: secondary, instruction: 'Find evidence.' },
      { id: 'check', name: 'Fact checker', kind: 'fact_checker' as const, modelId: secondary, instruction: 'Verify the research.' },
      { id: 'writer', name: 'Answer writer', kind: 'answer_writer' as const, modelId: primary, instruction: 'Explain clearly.' },
    ] };
    const events: AgentEvent[] = [];
    await withByokContext({ userId: primary, mode: 'AUTO', models: [], execution } as ByokContext, () => runAdaptiveOrchestration({ message: 'Explain computer architecture', mode: 'normal', reasoningEffort: 'low', onEvent: event => events.push(event) }));
    expect(sequence).toEqual([primary, secondary, secondary, primary]);
    const calls = mocks.loop.mock.calls.map(([options]) => options);
    expect(calls.map(options => options.executionIdentity.role)).toEqual(['primary', 'researcher', 'fact_checker', 'answer_writer']);
    expect(calls[0].allowedTools).toEqual([]);
    expect(calls[0].systemContext).toContain('Do not research, calculate, verify facts, or write the answer yourself');
    expect(calls[2].systemContext).toContain('Useful evidence');
    expect(calls[2].systemContext).toContain('Verify the research.');
    expect(calls.at(-1)?.systemContext).toContain('Explain clearly.');
    expect(calls.at(-1)?.systemContext).toContain('"role":"Fact checker"');
    expect(events.at(-1)).toMatchObject({ type: 'done', fullText: 'The complete final answer.' });
    expect(events.find(event => event.type === 'agent_plan')!.agents.map(agent => agent.label)).toEqual(['Primary', 'Researcher', 'Fact checker', 'Answer writer']);
  });
  it('keeps the default workflow on one answer model even when several keys are connected', async () => {
    const execution = defaultExecutionConfig(primary);
    await withByokContext({ userId: primary, mode: 'AUTO', models: [], execution } as ByokContext, () => runAdaptiveOrchestration({ message: 'Explain computer architecture', mode: 'normal', reasoningEffort: 'high', maxAgents: 4, onEvent: () => {} }));
    expect(mocks.loop).toHaveBeenCalledTimes(1);
  });
});
