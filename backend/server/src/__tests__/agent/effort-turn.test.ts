import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentEvent } from '../../agent/agent-loop.js';
import { DeadlineError } from '../../agent/deadline.js';
const mocks = vi.hoisted(() => ({ adaptive: vi.fn(), loop: vi.fn(), media: vi.fn() }));
vi.mock('../../agent/agent-loop.js', () => ({ runAgentLoop: mocks.loop }));
vi.mock('../../agent/multi-agent-orchestrator.js', () => ({ runAdaptiveOrchestration: mocks.adaptive }));
vi.mock('../../agent/media-orchestrator.js', () => ({ runMediaWorker: mocks.media }));
import { buildEmergencyEvidenceAnswer, runEffortTurn } from '../../agent/effort-turn.js';

describe('answer recovery ownership', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.media.mockResolvedValue([]); });
  it('grounds images in a recovered answer before emitting done', async () => {
    mocks.adaptive.mockImplementation(async options => options.onEvent({ type: 'error', message: '429' }));
    mocks.loop.mockImplementation(async options => options.onEvent({ type: 'done', fullText: 'A leopard is a large spotted cat.' }));
    mocks.media.mockImplementation(async (options, emit) => {
      expect(options.responseText).toBe('A leopard is a large spotted cat.');
      emit({ type: 'media', query: 'Leopard', placement: 'inline', images: [{ url: 'https://example.com/leopard.jpg', verified: true }] });
      return [];
    });
    const events: AgentEvent[] = [];
    await runEffortTurn({ message: 'give image of an lepord and tell me about it', mode: 'normal', onEvent: event => events.push(event) });
    expect(events.findIndex(event => event.type === 'media')).toBeGreaterThan(events.findIndex(event => event.type === 'text_delta'));
    expect(events.at(-1)?.type).toBe('done');
  });
  it('keeps voice reasoning adaptive without imposing written-answer length or disabling research', async () => {
    mocks.adaptive.mockImplementation(async (options) => {
      expect(options.reasoningEffort).not.toBe('auto');
      expect(options.allowedTools).toContain('web_search');
      expect(options.maxAgents).toBe(1);
      expect(options.systemContext).toContain('natural conversation');
      expect(options.systemContext).not.toContain('180–350');
      options.onEvent({ type: 'done', fullText: 'Here is the answer.' });
    });
    await runEffortTurn({ message: 'Explain the latest research on renewable energy and its tradeoffs', mode: 'normal', isVoice: true,
      reasoningEffort: 'auto', allowedTools: ['web_search', 'web_read'], maxAgents: 1, onEvent: () => {} });
    expect(mocks.adaptive).toHaveBeenCalledTimes(1);
    expect(mocks.loop).not.toHaveBeenCalled();
  });
  it('keeps attachment analysis single-agent, local, and free of web tools', async () => {
    mocks.adaptive.mockImplementation(async (options) => {
      expect(options.mode).toBe('normal');
      expect(options.searchMode).toBe('off');
      expect(options.maxAgents).toBe(1);
      expect(options.allowedTools).toEqual([]);
      expect(options.systemContext).toContain('ATTACHMENT-GROUNDED ANSWER');
      options.onEvent({ type: 'text_delta', content: 'The attached presentation states the rule.' });
      options.onEvent({ type: 'done', fullText: 'The attached presentation states the rule.' });
    });
    const events: AgentEvent[] = [];
    await runEffortTurn({
      message: 'Analyze this presentation and explain how CGPA is calculated',
      mode: 'deep_research',
      reasoningEffort: 'high',
      attachments: [{ name: 'rules.pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', extractedText: 'Slide 2: CGPA rule' }],
      onEvent: event => events.push(event),
    });
    expect(events.find((event) => event.type === 'effort')).toMatchObject({ searchMode: 'off', agentCount: 1 });
    expect(mocks.adaptive).toHaveBeenCalledTimes(1);
  });
  it('keeps actual file tools available when generating from an attachment', async () => {
    mocks.adaptive.mockImplementation(async options => {
      expect(options.allowedTools).toEqual(['generate_pdf']); expect(options.searchMode).toBe('off');
      options.onEvent({ type: 'done', fullText: 'Created the requested PDF.' });
    });
    await runEffortTurn({ message: 'Create a PDF report from the attached file', mode: 'normal', attachments: [{ name: 'notes.txt', type: 'text/plain', extractedText: 'Provided source notes.' }], onEvent: () => {} });
    expect(mocks.loop).not.toHaveBeenCalled();
  });
  it('reports file-generation failures instead of falling into text-only or image recovery', async () => {
    mocks.adaptive.mockImplementation(async options => options.onEvent({ type: 'error', message: 'The PDF generator failed.' }));
    const events: AgentEvent[] = [];
    await runEffortTurn({ message: 'Create a PDF report on solar energy', mode: 'normal', onEvent: event => events.push(event) });
    expect(mocks.loop).not.toHaveBeenCalled(); expect(events.at(-1)).toEqual({ type: 'error', message: 'The PDF generator failed.' });
  });
  it('retains a finished answer when optional media fails afterward', async () => {
    mocks.adaptive.mockImplementation(async (options) => {
      options.onEvent({ type: 'text_delta', content: 'A complete answer.' });
      options.onEvent({ type: 'done', fullText: 'A complete answer.' });
      throw new Error('Optional image deadline');
    });
    const events: AgentEvent[] = [];
    await runEffortTurn({ message: 'Who is Minato Namikaze?', mode: 'normal', onEvent: e => events.push(e) });
    expect(mocks.loop).not.toHaveBeenCalled();
    expect(events.some(e => e.type === 'response_reset')).toBe(false);
    expect(events.at(-1)?.type).toBe('done');
  });
  it('returns an exhausted route error without hidden recovery or an evidence-only substitute', async () => {
    const message = 'Primary (GPT-4.1) is unavailable. No routing models are configured.';
    mocks.adaptive.mockImplementation(async options => {
      options.onEvent({ type: 'sources', sources: [{ title: 'Reference', url: 'https://example.com', snippet: 'A researcher found a useful snippet.' }] });
      options.onEvent({ type: 'model_route', state: 'exhausted', fromModel: 'GPT-4.1', message });
      options.onEvent({ type: 'error', message });
    });
    const events: AgentEvent[] = [];
    await runEffortTurn({ message: 'Explain telescope designs', mode: 'normal', onEvent: event => events.push(event) });
    expect(mocks.loop).not.toHaveBeenCalled();
    expect(mocks.media).not.toHaveBeenCalled();
    expect(events.at(-1)).toEqual({ type: 'error', message });
    expect(events.some(event => ['done', 'effort_recovery', 'text_delta'].includes(event.type))).toBe(false);
  });
  it('recovers text with no additional tool loop and never emits missing snippets', async () => {
    mocks.adaptive.mockImplementation(async (options) => {
      options.onEvent({ type: 'sources', sources: [{ title: 'Reference', url: 'https://example.com' }] });
      options.onEvent({ type: 'done', fullText: '' });
    });
    mocks.loop.mockImplementation(async (options) => {
      expect(options.allowedTools).toEqual([]);
      expect(options.systemContext).not.toContain('Reference: undefined');
      options.onEvent({ type: 'text_delta', content: 'The recovered complete answer.' });
      options.onEvent({ type: 'done', fullText: 'The recovered complete answer.' });
    });
    const events: AgentEvent[] = [];
    await runEffortTurn({ message: 'Who is Minato Namikaze?', mode: 'normal', onEvent: e => events.push(e) });
    expect(mocks.loop).toHaveBeenCalledTimes(1);
    expect(events.filter(e => e.type === 'text_delta')).toEqual([{ type: 'text_delta', content: 'The recovered complete answer.' }]);
  });

  it('formats emergency evidence as normal chat or speech-safe voice prose', () => {
    const evidence = ['Reference: **A verified fact** from https://example.com [1].'];
    expect(buildEmergencyEvidenceAnswer(evidence)).toContain('- Reference: A verified fact');
    const spoken = buildEmergencyEvidenceAnswer(evidence, true);
    expect(spoken).toContain('Here is what I could verify.');
    expect(spoken).not.toMatch(/https?:|\[[0-9]+\]|[*#_`]/);
  });

  it('passes effort to answerDepthInstruction and uses minimal/standard/advanced search modes', async () => {
    const captured: Array<{ effort?: string; searchMode?: string; maxIterations?: number; maxOutputTokens?: number; maxProviderAttempts?: number; workerTimeoutMs?: number; finalizeAfterSearch?: boolean; systemContext?: string }> = [];
    mocks.adaptive.mockImplementation(async options => {
      captured.push({
        effort: options.reasoningEffort,
        searchMode: options.searchMode,
        maxIterations: options.maxIterations,
        maxOutputTokens: options.maxOutputTokens,
        maxProviderAttempts: options.maxProviderAttempts,
        workerTimeoutMs: options.workerTimeoutMs,
        finalizeAfterSearch: options.finalizeAfterSearch,
        systemContext: options.systemContext,
      });
      options.onEvent({ type: 'text_delta', content: 'Done.' });
      options.onEvent({ type: 'done', fullText: 'Done.' });
    });

    const events: AgentEvent[] = [];
    for (const reasoningEffort of ['low', 'medium', 'high', 'max'] as const) {
      await runEffortTurn({ message: 'who is naruto', mode: 'normal', reasoningEffort, onEvent: e => events.push(e) });
    }

    expect(captured[0]).toMatchObject({ effort: 'low', searchMode: 'minimal', maxIterations: 2, maxOutputTokens: 1200 });
    expect(captured[0].systemContext).toContain('50-120 words');
    expect(captured[0].systemContext).not.toContain('180-350 words');

    expect(captured[1]).toMatchObject({ effort: 'medium', searchMode: 'standard', maxIterations: 3, maxOutputTokens: 3600 });
    expect(captured[1].systemContext).toContain('180-350 words');

    expect(captured[2]).toMatchObject({ effort: 'high', searchMode: 'advanced', maxIterations: 5, maxOutputTokens: 8000 });
    expect(captured[2].systemContext).toContain('DEEP ANALYTICAL');

    expect(captured[3]).toMatchObject({
      effort: 'max',
      searchMode: 'advanced',
      maxIterations: 7,
      maxOutputTokens: 16_000,
      maxProviderAttempts: 16,
      workerTimeoutMs: 55_000,
      finalizeAfterSearch: false,
    });
    expect(captured[3].systemContext).toContain('EXHAUSTIVE FIRST-PRINCIPLES');

    expect(events.filter(e => e.type === 'effort').map(e => (e as Extract<AgentEvent, { type: 'effort' }>).searchMode)).toEqual(['minimal', 'standard', 'advanced', 'advanced']);
  });

  it('steps down high/max effort on deadline timeout and preserves effort on non-deadline recovery', async () => {
    mocks.adaptive.mockRejectedValueOnce(new DeadlineError());
    mocks.loop.mockImplementationOnce(async options => {
      expect(options.reasoningEffort).toBe('medium');
      expect(options.maxOutputTokens).toBeGreaterThanOrEqual(3600);
      options.onEvent({ type: 'done', fullText: 'Recovered after deadline.' });
    });
    await runEffortTurn({ message: 'Compare distributed consensus tradeoffs', mode: 'normal', reasoningEffort: 'high', onEvent: () => {} });

    mocks.adaptive.mockImplementationOnce(async options => options.onEvent({ type: 'error', message: '429 rate limit' }));
    mocks.loop.mockImplementationOnce(async options => {
      expect(options.reasoningEffort).toBe('high');
      expect(options.maxOutputTokens).toBeGreaterThanOrEqual(6000);
      options.onEvent({ type: 'done', fullText: 'Recovered with high effort preserved.' });
    });
    await runEffortTurn({ message: 'Compare distributed consensus tradeoffs', mode: 'normal', reasoningEffort: 'high', onEvent: () => {} });

    mocks.adaptive.mockRejectedValueOnce(new DeadlineError());
    mocks.loop.mockImplementationOnce(async options => {
      expect(options.reasoningEffort).toBe('high');
      expect(options.maxOutputTokens).toBeGreaterThanOrEqual(6000);
      options.onEvent({ type: 'done', fullText: 'Max recovered at high after deadline.' });
    });
    await runEffortTurn({ message: 'Compare distributed consensus tradeoffs', mode: 'normal', reasoningEffort: 'max', onEvent: () => {} });

    mocks.adaptive.mockImplementationOnce(async options => options.onEvent({ type: 'error', message: '429 rate limit' }));
    mocks.loop.mockImplementationOnce(async options => {
      expect(options.reasoningEffort).toBe('max');
      expect(options.maxOutputTokens).toBeGreaterThanOrEqual(10_000);
      options.onEvent({ type: 'done', fullText: 'Recovered with max effort preserved.' });
    });
    await runEffortTurn({ message: 'Compare distributed consensus tradeoffs', mode: 'normal', reasoningEffort: 'max', onEvent: () => {} });
    expect(mocks.loop).toHaveBeenCalledTimes(4);
  });
});
