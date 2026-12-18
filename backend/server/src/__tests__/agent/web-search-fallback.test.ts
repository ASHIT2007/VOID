import { createHash } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { initDb } from '../../db/index.js';
import { encrypt } from '../../lib/crypto.js';
import { runAgentLoop, type AgentEvent } from '../../agent/agent-loop.js';
import { getRelevantToolSchemas, hasWebSearchIntent, registerOrchestrationTools } from '../../agent/orchestration.js';
import { rejectsNativeTools, toolInstructions } from '../../agent/tool-contract.js';
import { registerTool, withScopedTools, type RegisteredTool } from '../../agent/tool-registry.js';
import { withByokContext, type ByokModel } from '../../ai/byok-context.js';
import { resolveProvider } from '../../providers/index.js';
import { clearUnavailableModels } from '../../services/router.js';
import { recordObservedQuota } from '../../services/ratelimit.js';
import { assessQuotaPressure } from '../../agent/quota-pressure.js';
import type { ChatMessage, ChatToolDefinition } from '@void/shared/types.js';

vi.mock('../../providers/index.js', () => ({ resolveProvider: vi.fn() }));
vi.mock('../../debug_logger.js', () => ({ logDebug: vi.fn() }));

let webSearchHandler = vi.fn();

function registerTestTools(): void {
  webSearchHandler = vi.fn(async (args: Record<string, unknown>) => ({
    content: `[1] Official Doomsday Reviews\nURL: https://example.com/doomsday-reviews\nSnippet: Verified audience and critic scores for ${String(args.query || 'Doomsday')}.`,
    sources: [
      {
        title: 'Official Doomsday Reviews',
        url: 'https://example.com/doomsday-reviews',
        content: 'Verified audience and critic reception.',
      },
    ],
  }));

  registerTool(
    'web_search',
    {
      type: 'function',
      function: {
        name: 'web_search',
        description: 'Search the web for current or verifiable information.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            maxResults: { type: 'number' },
            searchDepth: { type: 'string' },
            includeImages: { type: 'boolean' },
          },
          required: ['query'],
        },
      },
    },
    webSearchHandler,
    { requiresConfirmation: false, readOnly: true, category: 'retrieval' },
  );

  registerTool(
    'web_fetch',
    {
      type: 'function',
      function: {
        name: 'web_fetch',
        description: 'Fetch a public web page.',
        parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      },
    },
    async () => ({ content: 'Fetched page text.' }),
    { requiresConfirmation: false, readOnly: true, category: 'retrieval' },
  );

  registerTool(
    'news_search',
    {
      type: 'function',
      function: {
        name: 'news_search',
        description: 'Search recent news.',
        parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      },
    },
    async () => ({ content: 'Recent news results.' }),
    { requiresConfirmation: false, readOnly: true, category: 'retrieval' },
  );

  registerTool(
    'academic_search',
    {
      type: 'function',
      function: {
        name: 'academic_search',
        description: 'Search academic papers.',
        parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
      },
    },
    async () => ({ content: 'Academic results.' }),
    { requiresConfirmation: false, readOnly: true, category: 'retrieval' },
  );

  registerTool(
    'calculator',
    {
      type: 'function',
      function: {
        name: 'calculator',
        description: 'Evaluate math.',
        parameters: { type: 'object', properties: { expression: { type: 'string' } }, required: ['expression'] },
      },
    },
    async () => ({ content: '4' }),
    { requiresConfirmation: false, readOnly: true, category: 'data' },
  );

  registerTool(
    'generate_pdf',
    {
      type: 'function',
      function: {
        name: 'generate_pdf',
        description: 'Generate PDF report.',
        parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      },
    },
    async () => ({ content: 'PDF created.' }),
    { requiresConfirmation: false, readOnly: false, category: 'file' },
  );

  registerOrchestrationTools();
}

function makeScopedTool(name: string, description: string, source: 'mcp' | 'connector'): RegisteredTool {
  return {
    name,
    schema: {
      type: 'function',
      function: {
        name,
        description,
        parameters: { type: 'object', properties: { query: { type: 'string' } } },
      },
    },
    handler: async () => ({ content: `${name} executed` }),
    options: {
      requiresConfirmation: false,
      readOnly: true,
      category: 'retrieval',
      source,
      group: source === 'mcp' ? 'mcp' : 'connectors',
    },
  };
}

function makeByokModel(id: string, providerId: string, toolCalling: boolean, modelId = id): ByokModel {
  const key = encrypt(`cred-${id}`);
  return {
    id,
    connectionId: `conn-${id}`,
    providerId,
    modelId,
    displayName: modelId,
    encryptedKey: key.encrypted,
    iv: key.iv,
    authTag: key.authTag,
    enabled: true,
    capabilities: { text: true, vision: false, streaming: true, toolCalling },
  };
}

beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'e'.repeat(64);
  initDb(':memory:');
});

beforeEach(() => {
  vi.clearAllMocks();
  clearUnavailableModels();
  registerTestTools();
});

describe('web search orchestration, contract, and fallback routing', () => {
  it('activates web_search for fuzzy movie/review queries, drops unrelated MCP/GitHub/Gmail schemas, and honors maxTools=4', async () => {
    const query = "can u tell me somehting about the new doomsday moive and it's reviews from audience and critques";
    expect(hasWebSearchIntent(query)).toBe(true);

    const scopedTools: RegisteredTool[] = [
      makeScopedTool('mcp__deepwiki__ask_question', 'Ask any question about a GitHub repository and read documentation.', 'mcp'),
      makeScopedTool('github_search_repos', '[GitHub] Search repositories accessible to the connected account.', 'connector'),
      makeScopedTool('gmail_list_messages', '[Google Workspace] Search and summarize recent Gmail messages.', 'connector'),
      makeScopedTool('slack_list_channels', '[Slack] List accessible public and private channels in the Slack workspace.', 'connector'),
    ];

    await withScopedTools(scopedTools, async () => {
      const tightSchemas = getRelevantToolSchemas(query, 4, { webSearch: true });
      const names = tightSchemas.map(s => s.function.name);

      expect(tightSchemas.length).toBeLessThanOrEqual(4);
      expect(names).toContain('web_search');
      expect(names).toContain('web_fetch');
      expect(names).toContain('news_search');
      expect(names[0]).toBe('web_search');
      expect(names).not.toContain('mcp__deepwiki__ask_question');
      expect(names).not.toContain('github_search_repos');
      expect(names).not.toContain('gmail_list_messages');
      expect(names).not.toContain('slack_list_channels');

      // Matching scoped tools still inject when explicitly requested, while web_search stays prioritized on tight caps
      const githubSchemas = getRelevantToolSchemas('check my github repos and latest release notes', 4, { webSearch: true });
      const githubNames = githubSchemas.map(s => s.function.name);
      expect(githubNames[0]).toBe('web_search');
      expect(githubNames).toContain('github_search_repos');
      expect(githubNames).not.toContain('gmail_list_messages');

      const deepwikiSchemas = getRelevantToolSchemas('ask deepwiki about react compiler', 6, { webSearch: true });
      expect(deepwikiSchemas.map(s => s.function.name)).toContain('mcp__deepwiki__ask_question');
    });
  });

  it('keeps simple greetings and pure arithmetic clean, and disables search when webSearch=false', async () => {
    const scopedTools = [
      makeScopedTool('mcp__deepwiki__ask_question', 'Ask questions about repositories.', 'mcp'),
      makeScopedTool('github_search_repos', '[GitHub] Search repositories accessible to the connected account.', 'connector'),
      makeScopedTool('gmail_list_messages', '[Google Workspace] Search and summarize recent Gmail messages.', 'connector'),
    ];

    await withScopedTools(scopedTools, async () => {
      for (const greeting of ['hi', 'hello', 'Hey there!', 'Good morning', 'thanks!', 'how are you?', '2 + 2', 'what is 2 + 2?']) {
        expect(hasWebSearchIntent(greeting)).toBe(false);
        expect(getRelevantToolSchemas(greeting, 15, { webSearch: true })).toEqual([]);
      }

      const disabled = getRelevantToolSchemas(
        'research the latest reviews on the new doomsday movie',
        15,
        { webSearch: false, forceWebSearch: true },
      ).map(s => s.function.name);
      expect(disabled).not.toContain('web_search');
      expect(disabled).not.toContain('web_fetch');
      expect(disabled).not.toContain('news_search');
      expect(disabled).not.toContain('academic_search');
    });
  });

  it('recognizes provider native tool rejection hints in rejectsNativeTools and formats crisp non-native web_search instructions', () => {
    for (const msg of [
      '400 tools unsupported',
      'Groq API error 400: tool call rejected by model',
      '400 {"error":{"code":"tool_use_failed"}}',
      '400 failed_generation: could not generate tool call',
      '400 This model does not support tools',
    ]) {
      expect(rejectsNativeTools(new Error(msg))).toBe(true);
    }

    for (const msg of [
      '401 Unauthorized: tools unsupported',
      '403 Forbidden: tool_use_failed',
      '429 Too Many Requests: tool_use_failed',
      '503 Service unavailable',
      '400 context length exceeded',
    ]) {
      expect(rejectsNativeTools(new Error(msg))).toBe(false);
    }

    const webSearchSchema: ChatToolDefinition = {
      type: 'function',
      function: { name: 'web_search', description: 'Search the web', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
    };
    const contract = toolInstructions([webSearchSchema], false);
    expect(String(contract.content)).toContain('{ "tool": "web_search", "arguments": { "query": "..." } }');
    expect(String(contract.content)).toContain('Available tool schemas:');
  });

  it('aligns searchPolicy with schema selection and forces web_search in advanced mode under critical quota', async () => {
    const model = makeByokModel('quota-model', 'groq', true, 'openai/gpt-oss-120b');
    const numericId = -(parseInt(createHash('sha256').update(`align-user${model.connectionId}`).digest('hex').slice(0, 7), 16) + 1);
    recordObservedQuota('groq', model.modelId, numericId, { remainingTokens: 6800 });

    const seenRequests: Array<{ userPrompt: string; toolNames: string[] }> = [];
    vi.mocked(resolveProvider).mockReturnValue({
      streamChatCompletion: async function* (_key: string, messages: ChatMessage[], _modelId: string, opts?: { tools?: ChatToolDefinition[] }) {
        const userMsg = messages.find(m => m.role === 'user');
        seenRequests.push({
          userPrompt: String(userMsg?.content || ''),
          toolNames: (opts?.tools || []).map(t => t.function.name),
        });
        yield { choices: [{ delta: { content: 'Done.' }, finish_reason: 'stop' }] };
      },
    } as unknown as NonNullable<ReturnType<typeof resolveProvider>>);

    // 1. Simple greeting under standard searchMode must NOT invite web_search when web_search is omitted
    await withByokContext({ userId: 'align-user-greeting', mode: 'AUTO', models: [model] }, () =>
      runAgentLoop({ message: 'Hello', mode: 'normal', searchMode: 'standard', onEvent: () => {} }),
    );
    expect(seenRequests[0].toolNames).toEqual([]);
    expect(seenRequests[0].userPrompt).not.toContain('Standard search is enabled. Use web_search');

    // 2. Advanced searchMode under critical quota (maxTools = 4) MUST force web_search
    await withByokContext({ userId: 'align-user', mode: 'AUTO', models: [model] }, async () => {
      expect(assessQuotaPressure().level).toBe('critical');
      expect(assessQuotaPressure().maxTools).toBe(4);
      await runAgentLoop({ message: 'Hello', mode: 'normal', searchMode: 'advanced', onEvent: () => {} });
    });
    expect(seenRequests[1].toolNames).toContain('web_search');
    expect(seenRequests[1].toolNames.length).toBeLessThanOrEqual(4);
    expect(seenRequests[1].userPrompt).toContain('Advanced search is enabled. Use web_search');
  });

  it('prefers tool-capable fallback over non-tool backup when primary fails, even with execution config set', async () => {
    const primary = makeByokModel('primary-m', 'openai', true, 'primary-model');
    const nonToolBackup = makeByokModel('nontool-m', 'openai', false, 'non-tool-backup');
    const toolBackup = makeByokModel('tool-m', 'groq', true, 'openai/gpt-oss-20b');

    const attemptedModels: string[] = [];
    vi.mocked(resolveProvider).mockReturnValue({
      streamChatCompletion: async function* (_key: string, messages: ChatMessage[], modelId: string) {
        attemptedModels.push(modelId);
        if (modelId === primary.modelId) {
          throw new Error('503 Service unavailable');
        }
        const hasSearchResult = messages.some(m => m.role === 'tool' && String(m.content).includes('Official Doomsday Reviews'));
        if (!hasSearchResult) {
          yield {
            choices: [{
              delta: {
                tool_calls: [{
                  index: 0,
                  id: 'call-ws-1',
                  type: 'function',
                  function: { name: 'web_search', arguments: '{"query":"Doomsday movie audience and critic reviews"}' },
                }],
              },
              finish_reason: 'tool_calls',
            }],
          };
          return;
        }
        yield { choices: [{ delta: { content: 'Audience and critic reviews for Doomsday are mixed-to-positive [1].' }, finish_reason: 'stop' }] };
      },
    } as unknown as NonNullable<ReturnType<typeof resolveProvider>>);

    const events: AgentEvent[] = [];
    await withByokContext(
      {
        userId: 'tool-fallback-pref',
        mode: 'AUTO',
        models: [primary, nonToolBackup, toolBackup],
        fallbackEnabled: true,
        execution: {
          version: 1,
          primaryModelId: primary.id,
          roles: [],
          fallbackModelIds: [nonToolBackup.id, toolBackup.id],
        },
      },
      () => runAgentLoop({
        message: "can u tell me somehting about the new doomsday moive and it's reviews from audience and critques",
        mode: 'normal',
        searchMode: 'standard',
        onEvent: e => events.push(e),
      }),
    );

    expect(attemptedModels).not.toContain(nonToolBackup.modelId);
    expect(attemptedModels).toContain(toolBackup.modelId);
    expect(webSearchHandler).toHaveBeenCalledTimes(1);
    expect(events.some(e => e.type === 'error')).toBe(false);
    expect(events.at(-1)).toMatchObject({
      type: 'done',
      fullText: 'Audience and critic reviews for Doomsday are mixed-to-positive [1].',
    });
  });

  it('executes web_search via textToolMessages when fallback rejects native tools (400 tools unsupported) and streams verified answer', async () => {
    const primary = makeByokModel('p-429', 'openai', true, 'primary-gpt');
    const fallback = makeByokModel('fb-reject-tools', 'groq', true, 'openai/gpt-oss-20b');

    const fallbackCalls: Array<{ hasNativeTools: boolean; systemText: string; hasRuntimeToolResult: boolean }> = [];
    vi.mocked(resolveProvider).mockReturnValue({
      streamChatCompletion: async function* (_key: string, messages: ChatMessage[], modelId: string, opts?: { tools?: ChatToolDefinition[] }) {
        if (modelId === primary.modelId) {
          throw new Error('429 rate limit reached');
        }
        const systemText = messages.filter(m => m.role === 'system').map(m => String(m.content)).join('\n');
        const hasRuntimeToolResult = messages.some(
          m => m.role === 'user' && typeof m.content === 'string' && m.content.includes('[Runtime tool result') && m.content.includes('Official Doomsday Reviews'),
        );
        fallbackCalls.push({
          hasNativeTools: Boolean(opts?.tools?.length),
          systemText,
          hasRuntimeToolResult,
        });
        if (opts?.tools?.length) {
          throw new Error('400 tools unsupported');
        }
        const content = hasRuntimeToolResult
          ? 'Verified reviews show strong audience reception for Doomsday [1].'
          : '{"tool":"web_search","arguments":{"query":"new doomsday movie audience critic reviews"}}';
        yield { choices: [{ delta: { content }, finish_reason: 'stop' }] };
      },
    } as unknown as NonNullable<ReturnType<typeof resolveProvider>>);

    const events: AgentEvent[] = [];
    await withByokContext(
      {
        userId: 'text-fallback-search',
        mode: 'AUTO',
        models: [primary, fallback],
        fallbackEnabled: true,
        execution: {
          version: 1,
          primaryModelId: primary.id,
          roles: [],
          fallbackModelIds: [fallback.id],
        },
      },
      () => runAgentLoop({
        message: "can u tell me somehting about the new doomsday moive and it's reviews from audience and critques",
        mode: 'normal',
        searchMode: 'standard',
        onEvent: e => events.push(e),
      }),
    );

    expect(fallbackCalls).toHaveLength(3);
    expect(fallbackCalls[0].hasNativeTools).toBe(true);
    expect(fallbackCalls[1].hasNativeTools).toBe(false);
    expect(fallbackCalls[1].systemText).toContain('{ "tool": "web_search", "arguments": { "query": "..." } }');
    expect(fallbackCalls[2].hasNativeTools).toBe(false);
    expect(fallbackCalls[2].hasRuntimeToolResult).toBe(true);

    expect(webSearchHandler).toHaveBeenCalledTimes(1);
    expect(events.some(e => e.type === 'webSearch')).toBe(true);
    expect(events.some(e => e.type === 'sources')).toBe(true);
    expect(events.some(e => e.type === 'error')).toBe(false);
    expect(events.at(-1)).toMatchObject({
      type: 'done',
      fullText: 'Verified reviews show strong audience reception for Doomsday [1].',
    });
  });

  it('recovers a trailing JSON web_search call from reasoningText on useTools=false without hijacking mid-thought JSON', async () => {
    const textOnlyModel = makeByokModel('reasoning-text-model', 'groq', false, 'qwen-reasoning-text');

    vi.mocked(resolveProvider).mockReturnValue({
      streamChatCompletion: async function* (_key: string, messages: ChatMessage[]) {
        const hasToolResult = messages.some(
          m => m.role === 'user' && typeof m.content === 'string' && m.content.includes('[Runtime tool result'),
        );
        if (!hasToolResult) {
          yield {
            choices: [{
              delta: {
                reasoning_content: 'I should verify the latest reception online.\n{"tool":"web_search","arguments":{"query":"Doomsday movie reviews"}}',
              } as any,
              finish_reason: null,
            }],
          };
          yield { choices: [{ delta: {}, finish_reason: 'stop' }] };
          return;
        }
        yield {
          choices: [{
            delta: { content: 'Based on verified reviews, Doomsday earned strong audience scores [1].' },
            finish_reason: 'stop',
          }],
        };
      },
    } as unknown as NonNullable<ReturnType<typeof resolveProvider>>);

    const events: AgentEvent[] = [];
    await withByokContext({ userId: 'reasoning-recover', mode: 'AUTO', models: [textOnlyModel] }, () =>
      runAgentLoop({
        message: 'Tell me about the new Doomsday movie reviews',
        mode: 'normal',
        searchMode: 'standard',
        onEvent: e => events.push(e),
      }),
    );

    expect(webSearchHandler).toHaveBeenCalledTimes(1);
    expect(events.at(-1)).toMatchObject({
      type: 'done',
      fullText: 'Based on verified reviews, Doomsday earned strong audience scores [1].',
    });

    // Mid-thought JSON followed by ordinary reasoning and an actual answer must NOT trigger a tool call
    webSearchHandler.mockClear();
    vi.mocked(resolveProvider).mockReturnValue({
      streamChatCompletion: async function* () {
        yield {
          choices: [{
            delta: {
              reasoning_content: 'I considered {"tool":"web_search","arguments":{"query":"test"}} earlier, then realized I should just answer directly.',
              content: 'Direct answer without calling search.',
            } as any,
            finish_reason: 'stop',
          }],
        };
      },
    } as unknown as NonNullable<ReturnType<typeof resolveProvider>>);

    const safeEvents: AgentEvent[] = [];
    await withByokContext({ userId: 'reasoning-no-hijack', mode: 'AUTO', models: [textOnlyModel] }, () =>
      runAgentLoop({
        message: 'Tell me about the new Doomsday movie',
        mode: 'normal',
        searchMode: 'standard',
        onEvent: e => safeEvents.push(e),
      }),
    );

    expect(webSearchHandler).not.toHaveBeenCalled();
    expect(safeEvents.at(-1)).toMatchObject({
      type: 'done',
      fullText: 'Direct answer without calling search.',
    });
  });
});
