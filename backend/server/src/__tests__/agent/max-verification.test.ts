import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentEvent } from '../../agent/agent-loop.js';

const mocks = vi.hoisted(() => ({ loop: vi.fn(), media: vi.fn() }));
vi.mock('../../agent/agent-loop.js', () => ({ runAgentLoop: mocks.loop, RESPONSE_FORMATTING_POLICY: '' }));
vi.mock('../../agent/media-orchestrator.js', () => ({ runMediaWorker: mocks.media }));

import { runAdaptiveOrchestration } from '../../agent/multi-agent-orchestrator.js';
import { withByokContext, type ByokContext } from '../../ai/byok-context.js';
import { recordObservedQuota } from '../../services/ratelimit.js';

const SUBSTANTIVE_DRAFT =
  'Paxos and Raft reach consensus across unreliable networks through quorum replication, leader election, and term monotonicity.';
const VERIFIED_ANSWER =
  'Paxos and Raft ensure safety across asynchronous partitions using majority quorums and monotonic term checks, though Raft forbids out-of-date leaders via log completeness rules.';

function makeContext(userId: string, modelCount = 1): ByokContext {
  return {
    userId,
    mode: 'AUTO',
    models: Array.from({ length: modelCount }, (_, idx) => ({
      id: `00000000-0000-4000-8000-00000000000${idx + 1}`,
      connectionId: `conn-${idx + 1}`,
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      displayName: `Model ${idx + 1}`,
      encryptedKey: 'unused',
      iv: 'unused',
      authTag: 'unused',
      enabled: true,
      capabilities: { text: true, streaming: true, vision: false, toolCalling: true },
    })),
  };
}

describe('max-effort adversarial verification and budget scaling', () => {
  beforeEach(() => {
    mocks.loop.mockReset();
    mocks.media.mockReset().mockResolvedValue([]);
  });

  it('runs a bounded verification pass on single-agent max turns, forwards sources, and replaces the draft', async () => {
    mocks.loop
      .mockImplementationOnce(async (options) => {
        options.onEvent({
          type: 'sources',
          sources: [{ index: 1, url: 'https://raft.github.io', title: 'Raft Paper', snippet: 'Leader completeness guarantee.' }],
        });
        options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
        options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
      })
      .mockImplementationOnce(async (options) => {
        expect(options.allowedTools).toEqual([]);
        expect(options.searchMode).toBe('off');
        expect(options.maxIterations).toBe(1);
        expect(options.reasoningEffort).toBe('max');
        expect(options.systemContext).toContain('ADVERSARIAL VERIFICATION PASS');
        expect(options.message).toContain(SUBSTANTIVE_DRAFT);
        expect(options.message).toContain('https://raft.github.io');
        options.onEvent({ type: 'text_delta', content: VERIFIED_ANSWER });
        options.onEvent({ type: 'done', fullText: VERIFIED_ANSWER });
      });

    const events: AgentEvent[] = [];
    let readyText = '';
    await runAdaptiveOrchestration({
      message: 'Compare Paxos and Raft safety guarantees and edge cases',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 1,
      remainingBudgetMs: () => 60_000,
      onAnswerReady: (text) => { readyText = text; },
      onEvent: (event) => events.push(event),
    });

    expect(mocks.loop).toHaveBeenCalledTimes(2);
    expect(events.filter(e => e.type === 'progress' && e.action.includes('Verifying'))).toHaveLength(1);
    expect(events).toContainEqual({ type: 'response_reset' });
    expect(readyText).toBe(VERIFIED_ANSWER);
    expect(events.at(-1)).toMatchObject({ type: 'done', fullText: VERIFIED_ANSWER });
  });

  it('scales multi-agent worker budgets for max turns and applies synthesis + verification', async () => {
    mocks.loop.mockImplementation(async (options) => {
      if (options.sessionId?.startsWith('worker-')) {
        expect(options.maxOutputTokens).toBe(6400);
        expect(options.maxIterations).toBe(9);
        expect(options.systemContext).toContain('Effort depth (Max)');
        const report = JSON.stringify({
          status: 'ok',
          summary: 'Verified comparison findings.',
          findings: ['Majority quorums prevent split-brain writes.'],
          claims: [],
          sources: [],
          risks: ['Network partitions can stall liveness without randomized timeouts.'],
          confidence: 0.9,
        });
        options.onEvent({ type: 'text_delta', content: report });
        options.onEvent({ type: 'done', fullText: report });
        return;
      }
      if (options.sessionId?.startsWith('verify-')) {
        options.onEvent({ type: 'text_delta', content: VERIFIED_ANSWER });
        options.onEvent({ type: 'done', fullText: VERIFIED_ANSWER });
        return;
      }
      expect(options.systemContext).toContain('Synthesis depth (Max)');
      options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
      options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
    });

    const events: AgentEvent[] = [];
    await withByokContext(makeContext('max-multi-user', 4), () => runAdaptiveOrchestration({
      message: 'Compare and evaluate three distributed consensus protocols',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 4,
      remainingBudgetMs: () => 90_000,
      onEvent: (event) => events.push(event),
    }));

    // 3 specialists + 1 synthesizer + 1 verifier = 5 calls
    expect(mocks.loop).toHaveBeenCalledTimes(5);
    expect(events.at(-1)).toMatchObject({ type: 'done', fullText: VERIFIED_ANSWER });
  });

  it('keeps the original draft unchanged when verifier responds NO_CHANGES_NEEDED', async () => {
    mocks.loop
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
        options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
      })
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: 'NO_CHANGES_NEEDED' });
        options.onEvent({ type: 'done', fullText: 'NO_CHANGES_NEEDED' });
      });

    const events: AgentEvent[] = [];
    await runAdaptiveOrchestration({
      message: 'Explain how distributed consensus handles split votes',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 1,
      remainingBudgetMs: () => 45_000,
      onEvent: (event) => events.push(event),
    });

    expect(mocks.loop).toHaveBeenCalledTimes(2);
    expect(events.some(e => e.type === 'response_reset')).toBe(false);
    expect(events.at(-1)).toMatchObject({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
  });

  it('falls back safely to the draft when verification errors, throws, or truncates', async () => {
    // 1. Verifier emits error event
    mocks.loop
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
        options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
      })
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'error', message: 'Upstream 429 during verification' });
      });

    const errEvents: AgentEvent[] = [];
    await runAdaptiveOrchestration({
      message: 'Explain distributed consensus edge cases',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 1,
      remainingBudgetMs: () => 45_000,
      onEvent: (event) => errEvents.push(event),
    });
    expect(errEvents.some(e => e.type === 'error')).toBe(false);
    expect(errEvents.some(e => e.type === 'response_reset')).toBe(false);
    expect(errEvents.at(-1)).toMatchObject({ type: 'done', fullText: SUBSTANTIVE_DRAFT });

    // 2. Verifier throws / truncates output
    mocks.loop.mockReset();
    mocks.loop
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
        options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
      })
      .mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: 'Too short.' });
        options.onEvent({ type: 'done', fullText: 'Too short.' });
      });

    const truncEvents: AgentEvent[] = [];
    await runAdaptiveOrchestration({
      message: 'Explain distributed consensus edge cases',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 1,
      remainingBudgetMs: () => 45_000,
      onEvent: (event) => truncEvents.push(event),
    });
    expect(truncEvents.some(e => e.type === 'response_reset')).toBe(false);
    expect(truncEvents.at(-1)).toMatchObject({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
  });

  it('skips verification cleanly for high effort, voice, greetings, tiny drafts, tight remaining budget, and critical quota', async () => {
    const cases: Array<{ name: string; opts: Parameters<typeof runAdaptiveOrchestration>[0]; draft: string; ctx?: ByokContext }> = [
      {
        name: 'high effort',
        opts: { message: 'Explain Paxos vs Raft consensus', mode: 'normal', reasoningEffort: 'high', maxAgents: 1, remainingBudgetMs: () => 60_000, onEvent: () => {} },
        draft: SUBSTANTIVE_DRAFT,
      },
      {
        name: 'voice mode',
        opts: { message: 'Explain Paxos vs Raft consensus', mode: 'normal', reasoningEffort: 'max', isVoice: true, maxAgents: 1, remainingBudgetMs: () => 60_000, onEvent: () => {} },
        draft: SUBSTANTIVE_DRAFT,
      },
      {
        name: 'trivial greeting',
        opts: { message: 'hello!', mode: 'normal', reasoningEffort: 'max', maxAgents: 1, remainingBudgetMs: () => 60_000, onEvent: () => {} },
        draft: 'Hello! How can I help you with your question or task today? Feel free to ask anything.',
      },
      {
        name: 'trivial short draft',
        opts: { message: 'Explain Paxos vs Raft consensus', mode: 'normal', reasoningEffort: 'max', maxAgents: 1, remainingBudgetMs: () => 60_000, onEvent: () => {} },
        draft: 'Short reply.',
      },
      {
        name: 'exhausted remaining budget',
        opts: { message: 'Explain Paxos vs Raft consensus', mode: 'normal', reasoningEffort: 'max', maxAgents: 1, remainingBudgetMs: () => 8_000, onEvent: () => {} },
        draft: SUBSTANTIVE_DRAFT,
      },
    ];

    for (const testCase of cases) {
      mocks.loop.mockReset();
      mocks.loop.mockImplementationOnce(async (options) => {
        options.onEvent({ type: 'text_delta', content: testCase.draft });
        options.onEvent({ type: 'done', fullText: testCase.draft });
      });
      await runAdaptiveOrchestration(testCase.opts);
      expect(mocks.loop, `Expected 1 call (no verifier) for ${testCase.name}`).toHaveBeenCalledTimes(1);
    }

    // Critical quota pressure skips verification
    mocks.loop.mockReset();
    mocks.loop.mockImplementationOnce(async (options) => {
      options.onEvent({ type: 'text_delta', content: SUBSTANTIVE_DRAFT });
      options.onEvent({ type: 'done', fullText: SUBSTANTIVE_DRAFT });
    });
    const critCtx = makeContext('critical-quota-user', 1);
    // Mark observed quota critical for this key
    const keyHashSeed = critCtx.userId + critCtx.models[0].connectionId;
    const { createHash } = await import('node:crypto');
    const numericId = -(parseInt(createHash('sha256').update(keyHashSeed).digest('hex').slice(0, 7), 16) + 1);
    recordObservedQuota('groq', 'openai/gpt-oss-120b', numericId, { remainingTokens: 1500 });

    await withByokContext(critCtx, () => runAdaptiveOrchestration({
      message: 'Explain Paxos vs Raft consensus',
      mode: 'normal',
      reasoningEffort: 'max',
      maxAgents: 1,
      remainingBudgetMs: () => 60_000,
      onEvent: () => {},
    }));
    expect(mocks.loop).toHaveBeenCalledTimes(1);
  });
});
