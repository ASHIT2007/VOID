import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OpenAICompatProvider, reasoningParamsForModel } from '../../providers/openai-compat.js';

describe('OpenAICompatProvider', () => {
  let provider: OpenAICompatProvider;

  beforeEach(() => {
    provider = new OpenAICompatProvider({
      platform: 'groq',
      name: 'TestProvider',
      baseUrl: 'https://api.test.com/v1',
      extraHeaders: { 'X-Custom': 'test' },
    });
  });

  it('should set platform and name from config', () => {
    expect(provider.platform).toBe('groq');
    expect(provider.name).toBe('TestProvider');
  });

  it('caps follow-up output to reported token headroom without sharing it across keys or models', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: 'answer' } }] }), {
        headers: bodies.length === 1 ? { 'x-ratelimit-remaining-tokens': '700', 'x-ratelimit-reset-tokens': '7.66s' } : {},
      });
    });
    await provider.chatCompletion('key-a', [], 'model-a', { max_tokens: 4000 });
    await provider.chatCompletion('key-a', [], 'model-a', { max_tokens: 4000 });
    await provider.chatCompletion('key-b', [], 'model-a', { max_tokens: 4000 });
    await provider.chatCompletion('key-a', [], 'model-b', { max_tokens: 4000 });
    await provider.chatCompletion('key-a', [], 'model-a', { max_tokens: 32 });
    expect(bodies[0].max_tokens).toBe(4000);
    expect(Number(bodies[1].max_tokens)).toBeGreaterThanOrEqual(128);
    expect(Number(bodies[1].max_tokens)).toBeLessThan(700);
    expect(bodies[2].max_tokens).toBe(4000);
    expect(bodies[3].max_tokens).toBe(4000);
    expect(bodies[4].max_tokens).toBe(32);
  });

  it('expires a provider token snapshot at its reported reset time', async () => {
    const bodies: Record<string, unknown>[] = [];
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    vi.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: 'answer' } }] }), {
        headers: bodies.length === 1 ? { 'x-ratelimit-remaining-tokens': '700', 'x-ratelimit-reset-tokens': '1s' } : {},
      });
    });
    await provider.chatCompletion('key', [], 'model', { max_tokens: 4000 });
    now.mockReturnValue(2001);
    await provider.chatCompletion('key', [], 'model', { max_tokens: 4000 });
    expect(bodies[1].max_tokens).toBe(4000);
    now.mockRestore();
  });

  it('identifies daily token exhaustion without exposing the upstream body', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Rate limit reached for account-private-id on tokens per day (TPD).' } }), { status: 429 }));
    const error = await provider.chatCompletion('private-key', [], 'model').catch(failure => failure as Error);
    expect(error).toMatchObject({ message: 'TestProvider API error 429 (tokens per day)', status: 429 });
    expect(String(error)).not.toContain('account-private-id');
    expect(String(error)).not.toContain('private-key');
  });

  it('passes reasoning effort only to compatible Groq GPT-OSS models', async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: 'answer' } }] }));
    });
    await provider.chatCompletion('key', [], 'openai/gpt-oss-20b', { reasoning_effort: 'low', max_tokens: 768 });
    await provider.chatCompletion('key', [], 'another-model', { reasoning_effort: 'low' });
    await provider.chatCompletion('key', [], 'openai/gpt-oss-120b', { reasoning_effort: 'max' });
    expect(bodies[0]).toMatchObject({ reasoning_effort: 'low', max_tokens: 768 });
    expect(bodies[1]).not.toHaveProperty('reasoning_effort');
    expect(bodies[2]).toMatchObject({ reasoning_effort: 'high', max_tokens: 16384 });
  });

  it('should call API with correct URL and headers', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: any = null;

    vi.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
      capturedUrl = url as string;
      capturedHeaders = (init as any).headers;
      capturedBody = JSON.parse((init as any).body);
      return {
        ok: true,
        json: () => Promise.resolve({
          id: 'test-id',
          object: 'chat.completion',
          created: 123,
          model: 'test-model',
          choices: [{ index: 0, message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
      } as any;
    });

    await provider.chatCompletion('my-key', [{ role: 'user', content: 'test' }], 'test-model');

    expect(capturedUrl).toBe('https://api.test.com/v1/chat/completions');
    expect(capturedHeaders['Authorization']).toBe('Bearer my-key');
    expect(capturedHeaders['X-Custom']).toBe('test');
    expect(capturedBody.messages[0].role).toBe('user');
  });

  it('should pass tool-calling params through untouched', async () => {
    let capturedBody: any = null;
    vi.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      capturedBody = JSON.parse((init as any).body);
      return {
        ok: true,
        json: () => Promise.resolve({
          id: 'test-id',
          object: 'chat.completion',
          created: 123,
          model: 'test-model',
          choices: [{ index: 0, message: { role: 'assistant', content: null, tool_calls: [] }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
      } as any;
    });

    await provider.chatCompletion(
      'my-key',
      [{ role: 'user', content: 'what is weather?' }],
      'test-model',
      {
        tools: [{
          type: 'function',
          function: {
            name: 'get_weather',
            description: 'Get weather',
            parameters: {
              type: 'object',
              properties: { city: { type: 'string' } },
              required: ['city'],
            },
          },
        }],
        tool_choice: 'required',
        parallel_tool_calls: true,
      },
    );

    expect(capturedBody.tools).toHaveLength(1);
    expect(capturedBody.tool_choice).toBe('required');
    expect(capturedBody.parallel_tool_calls).toBe(true);
  });

  it('should throw on error response', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 429,
      statusText: 'Rate Limited',
      json: () => Promise.resolve({ error: { message: 'Too many requests' } }),
    } as any);

    await expect(
      provider.chatCompletion('key', [{ role: 'user', content: 'hi' }], 'model')
    ).rejects.toThrow(/TestProvider API error 429/);
  });

  it('explains a non-JSON 200 body instead of surfacing the raw parse error (#189)', async () => {
    // e.g. a custom base URL pointing at Ollama's native NDJSON /api endpoint:
    // real fetch's res.json() rejects with "Unexpected non-whitespace character
    // after JSON at position …", which is useless to the user.
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected non-whitespace character after JSON at position 583 (line 27 column 2)')),
    } as any);

    await expect(
      provider.chatCompletion('key', [{ role: 'user', content: 'hi' }], 'model')
    ).rejects.toThrow(/not OpenAI-compatible/);
  });

  it('should validate key using models endpoint', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true, status: 200 } as any);
    expect(await provider.validateKey('valid')).toBe(true);
  });

  it('validateKey returns false on confirmed 401', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: false, status: 401 } as any);
    expect(await provider.validateKey('bad')).toBe(false);
  });

  it('validateKey propagates transport errors instead of swallowing', async () => {
    vi.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(provider.validateKey('any')).rejects.toThrow(/ECONNREFUSED/);
  });

  it('folds reasoning_content into content when content is empty (Z.ai glm-4.5-flash style)', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: '', reasoning_content: 'the actual answer' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBe('the actual answer');
  });

  it('flattens array content into a string (Mistral magistral style)', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: [{ type: 'text', text: 'part one ' }, { type: 'text', text: 'part two' }] },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBe('part one part two');
  });

  it('folds reasoning into content when content is empty (Ollama style — bare `reasoning` field)', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: '', reasoning: 'ollama answer' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBe('ollama answer');
  });

  it('prefers reasoning_content over reasoning when both are present', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: '', reasoning_content: 'preferred', reasoning: 'fallback' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBe('preferred');
  });

  it('does NOT fold reasoning_content when tool_calls are present', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: null,
            reasoning_content: 'I am thinking about the tool',
            tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_weather', arguments: '{}' } }],
          },
          finish_reason: 'tool_calls',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBeNull();
    expect(result.choices[0].message.tool_calls?.[0].function.name).toBe('get_weather');
  });

  it('leaves real string content untouched', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({
        id: 'id', object: 'chat.completion', created: 1, model: 'm',
        choices: [{
          index: 0,
          message: { role: 'assistant', content: 'normal answer', reasoning_content: 'should not override' },
          finish_reason: 'stop',
        }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    } as any);

    const result = await provider.chatCompletion('k', [{ role: 'user', content: 'hi' }], 'm');
    expect(result.choices[0].message.content).toBe('normal answer');
  });
});

describe('OpenAICompatProvider - platform instances', () => {
  // Mirrors the actual registrations in server/src/providers/index.ts.
  // Update both when adding/removing a platform.
  const platforms = [
    { platform: 'groq',       name: 'Groq',          baseUrl: 'https://api.groq.com/openai/v1' },
    { platform: 'cerebras',   name: 'Cerebras',      baseUrl: 'https://api.cerebras.ai/v1' },
    { platform: 'sambanova',  name: 'SambaNova',     baseUrl: 'https://api.sambanova.ai/v1' },
    { platform: 'nvidia',     name: 'NVIDIA NIM',    baseUrl: 'https://integrate.api.nvidia.com/v1' },
    { platform: 'mistral',    name: 'Mistral',       baseUrl: 'https://api.mistral.ai/v1' },
    { platform: 'openrouter', name: 'OpenRouter',    baseUrl: 'https://openrouter.ai/api/v1' },
    { platform: 'github',     name: 'GitHub Models', baseUrl: 'https://models.github.ai/inference' },
    { platform: 'zhipu',      name: 'Zhipu AI',      baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
    { platform: 'opencode',   name: 'OpenCode Zen',  baseUrl: 'https://opencode.ai/zen/v1' },
  ] as const;

  for (const p of platforms) {
    it(`${p.name} provider should make requests to ${p.baseUrl}`, async () => {
      const provider = new OpenAICompatProvider(p as any);

      let capturedUrl = '';
      vi.spyOn(global, 'fetch').mockImplementation(async (url) => {
        capturedUrl = url as string;
        return {
          ok: true,
          json: () => Promise.resolve({
            id: 'id', object: 'chat.completion', created: 1, model: 'm',
            choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
          }),
        } as any;
      });

      const result = await provider.chatCompletion('key', [{ role: 'user', content: 'hi' }], 'model');
      expect(capturedUrl).toContain(p.baseUrl);
      expect(result._routed_via?.platform).toBe(p.platform);
    });
  }

  it('maps reasoning parameters cleanly per platform and model', () => {
    expect(reasoningParamsForModel('openai', 'o3-mini', 'high')).toEqual({ reasoning_effort: 'high' });
    expect(reasoningParamsForModel('openai', 'o3-mini', 'max')).toEqual({ reasoning_effort: 'high' });
    expect(reasoningParamsForModel('openai', 'gpt-5', 'medium')).toEqual({ reasoning_effort: 'medium' });
    expect(reasoningParamsForModel('openai', 'gpt-5', 'max')).toEqual({ reasoning_effort: 'high' });
    expect(reasoningParamsForModel('openai', 'gpt-4o', 'high')).toEqual({});
    expect(reasoningParamsForModel('groq', 'openai/gpt-oss-120b', 'medium')).toEqual({ reasoning_effort: 'medium' });
    expect(reasoningParamsForModel('groq', 'openai/gpt-oss-120b', 'max')).toEqual({ reasoning_effort: 'high' });
    expect(reasoningParamsForModel('groq', 'qwen/qwen3-32b', 'low')).toEqual({ reasoning_effort: 'none' });
    expect(reasoningParamsForModel('groq', 'qwen/qwen3-32b', 'high')).toEqual({ reasoning_effort: 'default' });
    expect(reasoningParamsForModel('groq', 'qwen/qwen3-32b', 'max')).toEqual({ reasoning_effort: 'default' });
    expect(reasoningParamsForModel('groq', 'another-model', 'high')).toEqual({});
    expect(reasoningParamsForModel('openrouter', 'anthropic/claude-sonnet-4', 'high')).toEqual({ reasoning: { effort: 'high' } });
    expect(reasoningParamsForModel('openrouter', 'anthropic/claude-sonnet-4', 'max')).toEqual({ reasoning: { effort: 'high' } });
    expect(reasoningParamsForModel('openrouter', 'google/gemini-2.5-pro', 'medium')).toEqual({ reasoning: { effort: 'medium' } });
    expect(reasoningParamsForModel('openrouter', 'deepseek/deepseek-r1', 'low')).toEqual({ reasoning: { effort: 'low' } });
    expect(reasoningParamsForModel('openrouter', 'meta-llama/llama-3.3-70b', 'high')).toEqual({});
    expect(reasoningParamsForModel('deepseek', 'deepseek-reasoner', 'high')).toEqual({});
    expect(reasoningParamsForModel('openai', 'gpt-5', undefined)).toEqual({});
  });

  it('strips reasoning_effort or reasoning and retries once on HTTP 400', async () => {
    const openrouter = new OpenAICompatProvider({
      platform: 'openrouter',
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
    });
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ error: { message: 'Unsupported param reasoning' } }), { status: 400 });
      })
      .mockImplementationOnce(async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Recovered ok' }, finish_reason: 'stop' }] }), { status: 200 });
      });

    try {
      const res = await openrouter.chatCompletion('key', [{ role: 'user', content: 'Hi' }], 'anthropic/claude-sonnet-4', { reasoning_effort: 'high' });
      expect(res.choices[0].message.content).toBe('Recovered ok');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(bodies[0]).toHaveProperty('reasoning', { effort: 'high' });
      expect(bodies[1]).not.toHaveProperty('reasoning');
      expect(bodies[1]).not.toHaveProperty('reasoning_effort');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('strips reasoning_effort and retries once on HTTP 400 during streaming', async () => {
    const openai = new OpenAICompatProvider({
      platform: 'openai',
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
    });
    const bodies: Array<Record<string, unknown>> = [];
    const sse = new ReadableStream<Uint8Array>({
      start(controller) {
        const enc = new TextEncoder();
        controller.enqueue(enc.encode('data: {"choices":[{"index":0,"delta":{"content":"Stream ok"},"finish_reason":"stop"}]}\n\n'));
        controller.enqueue(enc.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ error: { message: 'Unsupported reasoning_effort' } }), { status: 400 });
      })
      .mockImplementationOnce(async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(sse, { status: 200 });
      });

    try {
      const chunks = [];
      for await (const chunk of openai.streamChatCompletion('key', [{ role: 'user', content: 'Hi' }], 'gpt-5', { reasoning_effort: 'medium' })) {
        chunks.push(chunk);
      }
      expect(chunks.map(c => c.choices[0].delta.content).join('')).toBe('Stream ok');
      expect(bodies[0]).toHaveProperty('reasoning_effort', 'medium');
      expect(bodies[1]).not.toHaveProperty('reasoning_effort');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('classifies tool_use_failed 400 without credential/body leakage or wasted reasoning retry', async () => {
    const groq = new OpenAICompatProvider({
      platform: 'groq',
      name: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({
        error: {
          code: 'tool_use_failed',
          type: 'invalid_request_error',
          message: "Failed to call a function for org-secret-id using key gsk_secret123456. See 'failed_generation' for more details.",
          failed_generation: '<function=web_search>private-leak-payload</function>',
        },
      }), { status: 400 }),
    );

    try {
      const error = await groq.chatCompletion(
        'gsk_secret123456',
        [{ role: 'user', content: 'Search' }],
        'openai/gpt-oss-120b',
        { reasoning_effort: 'medium' },
      ).catch(failure => failure as Error & { status?: number });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(error).toMatchObject({
        message: 'Groq API error 400 (tool call rejected by model)',
        status: 400,
      });
      expect(String(error)).not.toContain('org-secret-id');
      expect(String(error)).not.toContain('gsk_secret123456');
      expect(String(error)).not.toContain('private-leak-payload');
      expect(String(error)).not.toContain('Failed to call a function');
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('classifies tools unsupported, retired model, and context overflow 400s safely', async () => {
    const groq = new OpenAICompatProvider({
      platform: 'groq',
      name: 'Groq',
      baseUrl: 'https://api.groq.com/openai/v1',
    });
    const cases = [
      {
        payload: { error: { type: 'invalid_request_error', message: 'tool_choice is not supported for org_private_99' } },
        expected: 'Groq API error 400 (tools unsupported)',
        forbidden: ['org_private_99', 'tool_choice is not supported'],
      },
      {
        payload: { error: { code: 'model_not_found', message: 'The model `legacy-llama` has been decommissioned for acct-xyz' } },
        expected: 'Groq API error 400 (model does not exist)',
        forbidden: ['acct-xyz', 'legacy-llama'],
      },
      {
        payload: { error: { code: 'context_length_exceeded', message: 'Maximum context length is 8192 tokens for secret-tenant' } },
        expected: 'Groq API error 400 (context length exceeded)',
        forbidden: ['secret-tenant', '8192'],
      },
    ];

    for (const testCase of cases) {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify(testCase.payload), { status: 400 }),
      );
      try {
        const error = await groq.chatCompletion('secret-key', [{ role: 'user', content: 'Hi' }], 'model')
          .catch(failure => failure as Error);
        expect(error.message).toBe(testCase.expected);
        for (const leaked of [...testCase.forbidden, 'secret-key']) {
          expect(String(error)).not.toContain(leaked);
        }
      } finally {
        fetchMock.mockRestore();
      }
    }
  });

  it('omits stream_options on OpenRouter/custom and classifies streaming 400 safely', async () => {
    const openrouter = new OpenAICompatProvider({
      platform: 'openrouter',
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1',
    });
    let capturedBody: Record<string, unknown> | null = null;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url, init) => {
      capturedBody = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({
        error: { message: 'This endpoint does not support tools for account-secret-id' },
      }), { status: 400 });
    });

    try {
      const consume = async () => {
        for await (const _chunk of openrouter.streamChatCompletion('or-secret-key', [{ role: 'user', content: 'Hi' }], 'nvidia/nemotron-3-super-120b-a12b:free')) {
          // no-op
        }
      };
      const error = await consume().catch(failure => failure as Error);
      expect(capturedBody).not.toHaveProperty('stream_options');
      expect(error.message).toBe('OpenRouter API error 400 (tools unsupported)');
      expect(String(error)).not.toContain('account-secret-id');
      expect(String(error)).not.toContain('or-secret-key');
    } finally {
      fetchMock.mockRestore();
    }
  });
});
