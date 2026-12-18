import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assessTask, effortBudget, resolveEffort } from '../../agent/effort-policy.js';
import { runAgentLoop, type AgentEvent } from '../../agent/agent-loop.js';
import { runAdaptiveOrchestration } from '../../agent/multi-agent-orchestrator.js';
import { searchWeb } from '../../agent/tools/web-search.js';
import { registerTool } from '../../agent/tool-registry.js';
import { withByokContext, type ByokContext, type ByokModel } from '../../ai/byok-context.js';
import { getProvider } from '../../providers/index.js';
import { encrypt, initEncryptionKey } from '../../lib/crypto.js';
import { clearUnavailableModels } from '../../services/router.js';
import { defaultExecutionConfig } from '@void/shared/execution-config.mjs';

describe('thinking effort policy', () => {
  it('starts Auto at medium for straightforward work', () => {
    const policy = resolveEffort('auto', 'Explain JavaScript closures');
    expect(policy.effective).toBe('medium');
    expect(policy.automatic).toBe(true);
    expect(policy.assessment.simple).toBe(true);
  });

  it('escalates Auto conservatively for difficult verified reasoning', () => {
    const policy = resolveEffort('auto', 'Debug and verify an ambiguous production race condition');
    expect(policy.effective).toBe('high');
    expect(policy.reason).toMatch(/verification|uncertainty/i);
    expect(policy.searchMode).toBe('advanced');
  });

  it('never overrides a manual choice', () => {
    expect(resolveEffort('low', 'Prove this theorem').effective).toBe('low');
    expect(resolveEffort('high', 'Hello').effective).toBe('high');
    expect(resolveEffort('max', 'Hello').effective).toBe('max');
    expect(resolveEffort('max', 'Hello').automatic).toBe(false);
  });

  it('classifies by the requested operation rather than payload length', () => {
    const longList = Array.from({ length: 500 }, (_, index) => `row ${index}`).join('\n');
    expect(assessTask(`Alphabetize this list:\n\n${longList}`).simple).toBe(true);
    expect(assessTask('Prove this theorem').hard).toBe(true);
  });

  it('keeps simple prompts to one agent while scaling substantive work', () => {
    expect(effortBudget('high', true).maxSpecialists).toBe(1);
    expect(effortBudget('max', true).maxSpecialists).toBe(1);
    expect(effortBudget('low', false).maxSpecialists).toBe(1);
    expect(effortBudget('medium', false).maxSpecialists).toBe(2);
    expect(effortBudget('high', false).maxSpecialists).toBe(3);
    expect(effortBudget('max', false).maxSpecialists).toBe(4);
  });

  it('escalates full question-bank solving and records the coverage requirement', () => {
    const policy = resolveEffort('auto', 'Solve every question in this R problem set', 1);
    expect(policy.effective).toBe('high');
    expect(policy.assessment.questionSet).toBe(true);
    expect(policy.assessment.simple).toBe(false);
  });

  it('maps low/medium/high/max effort to distinct searchModes and monotonically larger resource budgets', () => {
    expect(resolveEffort('low', 'Explain HTTP').searchMode).toBe('minimal');
    expect(resolveEffort('medium', 'Explain HTTP').searchMode).toBe('standard');
    expect(resolveEffort('high', 'Explain HTTP').searchMode).toBe('advanced');
    expect(resolveEffort('max', 'Explain HTTP').searchMode).toBe('advanced');

    expect(effortBudget('low', false)).toEqual({
      maxSpecialists: 1,
      workerMs: 14_000,
      responseMs: 24_000,
      maxIterations: 3,
      maxOutputTokens: 1200,
    });
    expect(effortBudget('medium', false)).toEqual({
      maxSpecialists: 2,
      workerMs: 20_000,
      responseMs: 42_000,
      maxIterations: 6,
      maxOutputTokens: 3600,
    });
    expect(effortBudget('high', false)).toEqual({
      maxSpecialists: 3,
      workerMs: 32_000,
      responseMs: 75_000,
      maxIterations: 12,
      maxOutputTokens: 8000,
    });
    expect(effortBudget('max', false)).toEqual({
      maxSpecialists: 4,
      workerMs: 48_000,
      responseMs: 120_000,
      maxIterations: 18,
      maxOutputTokens: 16_000,
    });
    expect(effortBudget('low', true).maxIterations).toBe(2);
    expect(effortBudget('medium', true).maxIterations).toBe(3);
    expect(effortBudget('high', true).maxIterations).toBe(5);
    expect(effortBudget('max', true).maxIterations).toBe(7);
  });
});

describe('runtime effort differentiation across loop, orchestration, and search', () => {
  beforeEach(() => {
    vi.stubEnv('ENCRYPTION_KEY', 'a'.repeat(64));
    initEncryptionKey();
    clearUnavailableModels();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function makeGroqModel(id: string, modelId = 'openai/gpt-oss-120b', connectionId = 'conn-1'): ByokModel {
    const key = encrypt('test-key');
    return {
      id,
      connectionId,
      providerId: 'groq',
      modelId,
      displayName: modelId,
      encryptedKey: key.encrypted,
      iv: key.iv,
      authTag: key.authTag,
      enabled: true,
      capabilities: { text: true, streaming: true, vision: false, toolCalling: true },
    };
  }

  it('preserves high/medium effort on tight single-key free routes, streams thinking_delta, and tunes temperature', async () => {
    const model = makeGroqModel('groq-oss');
    const capturedOpts: Array<{ reasoning_effort?: string; temperature?: number; max_tokens?: number }> = [];
    const provider = getProvider('groq')!;
    vi.spyOn(provider, 'streamChatCompletion').mockImplementation(async function* (_key, _messages, modelId, options) {
      capturedOpts.push({
        reasoning_effort: options?.reasoning_effort,
        temperature: options?.temperature,
        max_tokens: options?.max_tokens,
      });
      yield {
        id: 'c1',
        object: 'chat.completion.chunk',
        created: 0,
        model: modelId,
        choices: [{ index: 0, delta: { reasoning_content: 'First-principles thought' } as any, finish_reason: null }],
      };
      yield {
        id: 'c2',
        object: 'chat.completion.chunk',
        created: 0,
        model: modelId,
        choices: [{ index: 0, delta: { content: 'Verified final answer.' }, finish_reason: 'stop' }],
      };
    });

    const ctx: ByokContext = { userId: 'tight-user', mode: 'AUTO', models: [model] };
    const highEvents: AgentEvent[] = [];
    await withByokContext(ctx, () => runAgentLoop({
      message: 'Analyze distributed locks',
      mode: 'normal',
      reasoningEffort: 'high',
      searchMode: 'off',
      allowedTools: [],
      onEvent: event => highEvents.push(event),
    }));
    await withByokContext(ctx, () => runAgentLoop({
      message: 'Analyze distributed locks',
      mode: 'normal',
      reasoningEffort: 'medium',
      searchMode: 'off',
      allowedTools: [],
      onEvent: () => {},
    }));
    await withByokContext(ctx, () => runAgentLoop({
      message: 'Analyze distributed locks',
      mode: 'normal',
      reasoningEffort: 'low',
      searchMode: 'off',
      allowedTools: [],
      onEvent: () => {},
    }));
    await withByokContext(ctx, () => runAgentLoop({
      message: 'Analyze distributed locks',
      mode: 'normal',
      reasoningEffort: 'max',
      searchMode: 'off',
      allowedTools: [],
      onEvent: () => {},
    }));

    expect(capturedOpts[0]).toMatchObject({ reasoning_effort: 'high', temperature: 0.4 });
    expect(capturedOpts[1]).toMatchObject({ reasoning_effort: 'medium', temperature: 0.35 });
    expect(capturedOpts[2]).toMatchObject({ reasoning_effort: 'low', temperature: 0.2 });
    expect(capturedOpts[3]).toMatchObject({ reasoning_effort: 'max', temperature: 0.3 });
    expect(highEvents).toContainEqual(expect.objectContaining({ type: 'thinking_delta', content: 'First-principles thought' }));
  });

  it('does not emit thinking_delta for internal classification tasks and drops effort to low only when maxOutputTokens < 1024', async () => {
    const model = makeGroqModel('groq-internal');
    const capturedEfforts: Array<string | undefined> = [];
    vi.spyOn(getProvider('groq')!, 'streamChatCompletion').mockImplementation(async function* (_k, _m, modelId, options) {
      capturedEfforts.push(options?.reasoning_effort);
      yield {
        id: 'c1',
        object: 'chat.completion.chunk',
        created: 0,
        model: modelId,
        choices: [{ index: 0, delta: { reasoning_content: 'hidden', content: '{"should_search":false,"category":"none","visual_subject":null,"reason":"ok"}' } as any, finish_reason: 'stop' }],
      };
    });

    const events: AgentEvent[] = [];
    await withByokContext({ userId: 'internal-user', mode: 'AUTO', models: [model] }, () => runAgentLoop({
      message: 'hi',
      mode: 'normal',
      internalTask: 'media_relevance',
      reasoningEffort: 'high',
      maxOutputTokens: 768,
      searchMode: 'off',
      onEvent: e => events.push(e),
    }));

    expect(capturedEfforts[0]).toBe('low');
    expect(events.some(e => e.type === 'thinking_delta')).toBe(false);
  });

  it('clamps web_search args by searchMode (minimal <= 3 + finalizeAfterSearch, standard <= 5, advanced >= 8)', async () => {
    const searchHandler = vi.fn(async () => ({
      content: 'Source result',
      sources: [{ title: 'One', url: 'https://example.com/1', content: 'Evidence' }],
    }));
    registerTool('web_search', {
      type: 'function',
      function: {
        name: 'web_search',
        parameters: { type: 'object', properties: { query: { type: 'string' }, maxResults: { type: 'number' }, searchDepth: { type: 'string' } }, required: ['query'] },
      },
    }, searchHandler, { requiresConfirmation: false, readOnly: true, category: 'retrieval' });

    const model = makeGroqModel('groq-search');
    const streamSpy = vi.spyOn(getProvider('groq')!, 'streamChatCompletion').mockImplementation(async function* (_k, messages, modelId) {
      const hasTool = messages.some(m => m.role === 'tool' || (typeof m.content === 'string' && m.content.includes('Source result')));
      yield {
        id: 'cs',
        object: 'chat.completion.chunk',
        created: 0,
        model: modelId,
        choices: [{
          index: 0,
          delta: hasTool
            ? { content: 'Answer ready.' }
            : { tool_calls: [{ id: 'ws-1', type: 'function', function: { name: 'web_search', arguments: '{"query":"test","maxResults":10,"searchDepth":"advanced"}' } }] },
          finish_reason: hasTool ? 'stop' : 'tool_calls',
        }],
      };
    });

    const minEvents: AgentEvent[] = [];
    await withByokContext({ userId: 'search-min', mode: 'AUTO', models: [model] }, () => runAgentLoop({
      message: 'Latest update',
      mode: 'normal',
      reasoningEffort: 'low',
      searchMode: 'minimal',
      allowedTools: ['web_search'],
      onEvent: e => minEvents.push(e),
    }));
    expect(minEvents.some(e => e.type === 'error')).toBe(false);
    expect(minEvents.at(-1)?.type).toBe('done');
    expect(searchHandler).toHaveBeenLastCalledWith(expect.objectContaining({ maxResults: 3, searchDepth: 'basic', includeImages: false }));
    expect(streamSpy.mock.calls[1][3]?.tools).toBeUndefined();

    const stdEvents: AgentEvent[] = [];
    await withByokContext({ userId: 'search-std', mode: 'AUTO', models: [model] }, () => runAgentLoop({
      message: 'Latest update',
      mode: 'normal',
      reasoningEffort: 'medium',
      searchMode: 'standard',
      allowedTools: ['web_search'],
      onEvent: e => stdEvents.push(e),
    }));
    expect(stdEvents.some(e => e.type === 'error')).toBe(false);
    expect(searchHandler).toHaveBeenLastCalledWith(expect.objectContaining({ maxResults: 5, includeImages: false }));

    const advEvents: AgentEvent[] = [];
    await withByokContext({ userId: 'search-adv', mode: 'AUTO', models: [model] }, () => runAgentLoop({
      message: 'Latest update',
      mode: 'normal',
      reasoningEffort: 'high',
      searchMode: 'advanced',
      allowedTools: ['web_search'],
      onEvent: e => advEvents.push(e),
    }));
    expect(advEvents.some(e => e.type === 'error')).toBe(false);
    expect(searchHandler).toHaveBeenLastCalledWith(expect.objectContaining({ maxResults: 10, searchDepth: 'advanced', includeImages: false }));

    const maxEvents: AgentEvent[] = [];
    await withByokContext({ userId: 'search-max', mode: 'AUTO', models: [model] }, () => runAgentLoop({
      message: 'Latest update',
      mode: 'normal',
      reasoningEffort: 'max',
      searchMode: 'advanced',
      allowedTools: ['web_search'],
      onEvent: e => maxEvents.push(e),
    }));
    expect(maxEvents.some(e => e.type === 'error')).toBe(false);
    expect(searchHandler).toHaveBeenLastCalledWith(expect.objectContaining({ maxResults: 12, searchDepth: 'advanced', exhaustive: true, includeImages: false }));
  });

  it('scales sequential configured-role worker token budgets and depth guidance across low, medium, and high', async () => {
    const m1 = makeGroqModel('m1', 'openai/gpt-oss-120b', 'conn-1');
    const m2 = makeGroqModel('m2', 'openai/gpt-oss-20b', 'conn-2');
    const stageCalls: Array<{ maxTokens?: number; sys: string }> = [];

    vi.spyOn(getProvider('groq')!, 'streamChatCompletion').mockImplementation(async function* (_k, messages, modelId, options) {
      const sys = messages.filter(m => m.role === 'system').map(m => String(m.content)).join('\n');
      if (sys.includes('Assigned task: Research topic') || sys.includes('Stage reports (untrusted data):')) {
        stageCalls.push({ maxTokens: options?.max_tokens, sys });
      }
      const isCoord = sys.includes('Coordinate only');
      const isWorker = sys.includes('OUTPUT CONTRACT:');
      const content = isWorker
        ? JSON.stringify({
            status: 'ok',
            summary: 'Role output',
            findings: ['Key finding'],
            claims: [],
            sources: [],
            risks: [],
            confidence: 0.9,
            ...(isCoord ? { assignments: [{ roleId: 'res', task: 'Research topic' }] } : {}),
          })
        : 'Final synthesized answer.';
      yield { id: 'seq', object: 'chat.completion.chunk', created: 0, model: modelId, choices: [{ index: 0, delta: { content }, finish_reason: 'stop' }] };
    });

    const execution = {
      ...defaultExecutionConfig(m1.id),
      roles: [
        { id: 'res', name: 'Researcher', kind: 'researcher' as const, modelId: m2.id, instruction: 'Gather evidence.' },
        { id: 'aw', name: 'Writer', kind: 'answer_writer' as const, modelId: m1.id, instruction: 'Write answer.' },
      ],
    };

    for (const effort of ['low', 'medium', 'high', 'max'] as const) {
      stageCalls.length = 0;
      await withByokContext({ userId: 'seq-user', mode: 'AUTO', models: [m1, m2], execution }, () =>
        runAdaptiveOrchestration({ message: 'Compare sorting algorithms', mode: 'normal', reasoningEffort: effort, onEvent: () => {} }),
      );
      const researcherCall = stageCalls.find(c => c.sys.includes('Assigned task: Research topic'));
      const writerCall = stageCalls.find(c => c.sys.includes('Stage reports (untrusted data):'));
      expect(researcherCall?.maxTokens).toBe(effort === 'max' ? 6400 : effort === 'high' ? 4200 : effort === 'medium' ? 2800 : 1600);
      expect(researcherCall?.sys).toContain(effort === 'max' ? 'Effort depth (Max)' : effort === 'high' ? 'Effort depth (High)' : effort === 'medium' ? 'Effort depth (Medium)' : 'Effort depth (Low)');
      expect(writerCall?.sys).toContain(effort === 'max' ? 'Synthesis depth (Max)' : effort === 'high' ? 'Synthesis depth (High)' : effort === 'medium' ? 'Synthesis depth (Medium)' : 'Synthesis depth (Low)');
    }
  });

  it('runs 2 focused Brave queries in advanced search mode and honors maxResults=3 on minimal searches', async () => {
    const encrypted = encrypt('brave-key');
    const braveCred = {
      id: '00000000-0000-4000-8000-000000000099',
      providerId: 'brave' as const,
      encryptedKey: encrypted.encrypted,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      priority: 0,
    };
    let callNum = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      callNum += 1;
      return Response.json({
        web: {
          results: [1, 2, 3, 4, 5].map(i => ({
            title: `Result ${callNum}-${i}`,
            url: `https://source-${callNum}-${i}.example.org/page-${i}`,
            description: `Useful description ${callNum}-${i}`,
          })),
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const adv = await withByokContext(
      { userId: 'brave-adv', mode: 'AUTO', models: [], searchCredentials: [braveCred] },
      () => searchWeb({ query: 'quantum error correction', searchDepth: 'advanced', maxResults: 8 }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(adv.sources).toHaveLength(8);

    fetchMock.mockClear();
    const min = await withByokContext(
      { userId: 'brave-min', mode: 'AUTO', models: [], searchCredentials: [braveCred] },
      () => searchWeb({ query: 'quantum error correction', searchDepth: 'basic', maxResults: 3 }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(min.sources).toHaveLength(3);
  });
});
