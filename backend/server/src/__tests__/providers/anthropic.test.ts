import { describe, expect, it, vi } from 'vitest';
import { AnthropicProvider } from '../../providers/anthropic.js';

describe('Anthropic adapter', () => {
  it('preserves provider-reported streamed token counts', async () => {
    const events = [{ type: 'message_start', message: { usage: { input_tokens: 32 } } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Answer' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 7 } }];
    const mock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('')));
    try { const chunks = []; for await (const item of new AnthropicProvider().streamChatCompletion('key', [{ role: 'user', content: 'Hi' }], 'model')) chunks.push(item);
      expect(chunks.find(item => item.usage)?.usage).toEqual({ prompt_tokens: 32, completion_tokens: 7, total_tokens: 39 });
    } finally { mock.mockRestore(); }
  });
  it('normalizes tool calls and never puts the key in the request body', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
      id: 'msg_1', content: [{ type: 'text', text: 'Done' }, { type: 'tool_use', id: 'tool_1', name: 'search', input: { q: 'VOID' } }],
      stop_reason: 'tool_use', usage: { input_tokens: 12, output_tokens: 8 },
    }), { status: 200 }));
    try {
      const result = await new AnthropicProvider().chatCompletion('private-key', [{ role: 'user', content: 'Search' }], 'claude-test',
        { tools: [{ type: 'function', function: { name: 'search', parameters: { type: 'object', properties: {} } } }] });
      expect(result.choices[0].message.tool_calls?.[0].function.name).toBe('search');
      expect(result.usage.total_tokens).toBe(20);
      expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ 'x-api-key': 'private-key' });
      expect(String(fetchMock.mock.calls[0][1]?.body)).not.toContain('private-key');
    } finally { fetchMock.mockRestore(); }
  });

  it('normalizes streamed text and incremental tool arguments', async () => {
    const events = [
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'tool_1', name: 'search' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"q":"VOID"}' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Working' } },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
    ];
    const body = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(body, { status: 200 }));
    try {
      const chunks = [];
      for await (const chunk of new AnthropicProvider().streamChatCompletion('key', [{ role: 'user', content: 'Search' }], 'claude-test')) chunks.push(chunk);
      expect(chunks.map(chunk => chunk.choices[0].delta.content).filter(Boolean)).toEqual(['Working']);
      expect(chunks[1].choices[0].delta.tool_calls?.[0].function.arguments).toBe('{"q":"VOID"}');
      expect(chunks.at(-1)?.choices[0].finish_reason).toBe('tool_calls');
    } finally { fetchMock.mockRestore(); }
  });

  it('configures extended thinking for Claude 3.7 and Claude 4+ based on reasoning_effort', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({
        id: 'msg_think',
        content: [{ type: 'thinking', thinking: 'Internal steps' }, { type: 'text', text: 'Final answer' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 10, output_tokens: 20 },
      }), { status: 200 });
    });

    try {
      const provider = new AnthropicProvider();
      const medResult = await provider.chatCompletion('key', [{ role: 'user', content: 'Analyze' }], 'claude-sonnet-4-20250514', {
        reasoning_effort: 'medium',
        temperature: 0.35,
      });
      const highResult = await provider.chatCompletion('key', [{ role: 'user', content: 'Analyze' }], 'claude-3-7-sonnet-20250219', {
        reasoning_effort: 'high',
        temperature: 0.4,
      });
      await provider.chatCompletion('key', [{ role: 'user', content: 'Hi' }], 'claude-opus-4-20250514', {
        reasoning_effort: 'low',
        temperature: 0.2,
      });
      await provider.chatCompletion('key', [{ role: 'user', content: 'Hi' }], 'claude-3-5-sonnet-20241022', {
        reasoning_effort: 'high',
        temperature: 0.4,
      });
      await provider.chatCompletion('key', [{ role: 'user', content: 'Deep analyze' }], 'claude-sonnet-4-20250514', {
        reasoning_effort: 'max',
        max_tokens: 16000,
        temperature: 0.3,
      });
      await provider.chatCompletion('key', [{ role: 'user', content: 'Hi' }], 'claude-3-5-sonnet-20241022', {
        reasoning_effort: 'max',
        temperature: 0.3,
      });

      expect(bodies[0]).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 2048 }, max_tokens: 5120 });
      expect(bodies[0]).not.toHaveProperty('temperature');
      expect((medResult.choices[0].message as any).reasoning_content).toBe('Internal steps');
      expect(medResult.choices[0].message.content).toBe('Final answer');

      expect(bodies[1]).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 8192 }, max_tokens: 14336 });
      expect(bodies[1]).not.toHaveProperty('temperature');
      expect((highResult.choices[0].message as any).reasoning_content).toBe('Internal steps');

      expect(bodies[2]).not.toHaveProperty('thinking');
      expect(bodies[2].temperature).toBe(0.2);

      expect(bodies[3]).not.toHaveProperty('thinking');
      expect(bodies[3].temperature).toBe(0.4);

      expect(bodies[4]).toMatchObject({ thinking: { type: 'enabled', budget_tokens: 16000 } });
      expect(Number(bodies[4].max_tokens)).toBeGreaterThan(16000);
      expect(Number(bodies[4].max_tokens)).toBeGreaterThanOrEqual(32000);
      expect(bodies[4]).not.toHaveProperty('temperature');

      expect(bodies[5]).not.toHaveProperty('thinking');
      expect(bodies[5].max_tokens).toBe(8192);
      expect(bodies[5].temperature).toBe(0.3);
    } finally {
      fetchMock.mockRestore();
    }
  });

  it('streams thinking_delta events into delta.reasoning_content separate from delta.content', async () => {
    const events = [
      { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Let me reason carefully.' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Here is the answer.' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
    ];
    const body = events.map(event => `data: ${JSON.stringify(event)}\n\n`).join('');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(body, { status: 200 }));
    try {
      const chunks = [];
      for await (const chunk of new AnthropicProvider().streamChatCompletion('key', [{ role: 'user', content: 'Think' }], 'claude-sonnet-4-20250514', { reasoning_effort: 'high' })) {
        chunks.push(chunk);
      }
      expect((chunks[0].choices[0].delta as any).reasoning_content).toBe('Let me reason carefully.');
      expect(chunks[0].choices[0].delta.content).toBeUndefined();
      expect(chunks[1].choices[0].delta.content).toBe('Here is the answer.');
    } finally {
      fetchMock.mockRestore();
    }
  });
});
