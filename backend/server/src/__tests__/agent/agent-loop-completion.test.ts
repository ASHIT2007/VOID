import { describe, expect, it } from 'vitest';
import {
  buildExhaustedRoutingMessage,
  hasUsableAssistantCompletion,
  parseToolCallArguments,
  salvagePartialAssistantText,
  shouldDiversifyModelAfterFailure,
} from '../../agent/agent-loop.js';
import { diagnoseByokModelSkip, NON_CHAT_MODEL_PATTERN, type ByokContext, type ByokModel } from '../../ai/byok-context.js';
import type { ChatToolCall } from '@void/shared/types.js';

describe('agent completion validation', () => {
  it('rejects a stream containing neither text nor a usable tool call', () => {
    expect(hasUsableAssistantCompletion('   ', [])).toBe(false);
  });

  it('accepts visible answer text', () => {
    expect(hasUsableAssistantCompletion('A real answer', [])).toBe(true);
  });

  it('accepts a named tool call even when the assistant text is empty', () => {
    const calls: ChatToolCall[] = [{
      id: 'call-1',
      type: 'function',
      function: { name: 'web_search', arguments: '{"query":"Kakashi"}' },
    }];
    expect(hasUsableAssistantCompletion('', calls)).toBe(true);
  });

  it('recovers a valid tool object followed by stray streamed prose', () => {
    expect(parseToolCallArguments('{"query":"AI coding tools"}Here is the answer.')).toEqual({
      query: 'AI coding tools',
    });
  });

  it('does not turn an unparseable tool call into an object', () => {
    expect(parseToolCallArguments('{"query":')).toBeNull();
  });

  it('moves to a distinct model for empty, rate-limited, and unavailable routes', () => {
    expect(shouldDiversifyModelAfterFailure(new Error('empty completion from model'))).toBe(true);
    expect(shouldDiversifyModelAfterFailure(new Error('429 rate limit reached'))).toBe(true);
    expect(shouldDiversifyModelAfterFailure(new Error('503 service unavailable'))).toBe(true);
  });

  it('salvages a coherent sentence-complete prefix from a dropped stream', () => {
    const partial = 'The first verified finding is complete and useful for the user. The second verified finding also adds enough context to answer safely. This unfinished fragment';
    expect(salvagePartialAssistantText(partial)).toBe(
      'The first verified finding is complete and useful for the user. The second verified finding also adds enough context to answer safely.',
    );
    expect(salvagePartialAssistantText('A short fragment')).toBe('');
  });

  it('attributes exhausted routing failures to the assigned primary model rather than the last fallback model', () => {
    const result = buildExhaustedRoutingMessage({
      roleName: 'Primary',
      assignedDisplayName: 'openai/gpt-oss-120b',
      assignedId: 'model-primary',
      firstAttemptedModel: 'openai/gpt-oss-120b',
      lastAttemptedModel: 'canopylabs/orpheus-v1-english',
      primaryError: new Error('Groq API error 429 (tokens per minute)'),
      lastError: new Error('Groq API error 400'),
      fallbackCount: 2,
      fallbackEnabled: true,
    });

    expect(result.fromModel).toBe('openai/gpt-oss-120b');
    expect(result.message).toContain('Primary (openai/gpt-oss-120b) is unavailable — rate limit reached.');
    expect(result.message).not.toContain('orpheus');
  });

  it('reports the assigned model skip cause when it was skipped before trying a fallback that failed', () => {
    const primaryModel: ByokModel = {
      id: 'model-primary',
      connectionId: 'conn-1',
      providerId: 'groq',
      modelId: 'openai/gpt-oss-120b',
      displayName: 'openai/gpt-oss-120b',
      encryptedKey: 'deadbeef',
      iv: 'deadbeef',
      authTag: 'deadbeef',
      capabilities: { text: true, vision: false, toolCalling: true, streaming: true },
      contextWindow: 131072,
      enabled: true,
    };
    const context: ByokContext = {
      userId: 'user-1',
      mode: 'MANUAL',
      models: [primaryModel],
    };

    expect(diagnoseByokModelSkip(context, primaryModel, 2000, true)).toBe('model does not support image input');
    const result = buildExhaustedRoutingMessage({
      roleName: 'Primary',
      assignedDisplayName: primaryModel.displayName,
      assignedId: primaryModel.id,
      firstAttemptedModel: 'Llama 3.3 70B',
      lastAttemptedModel: 'Fallback Model',
      lastError: new Error('Groq API error 400'),
      primarySkippedReason: 'rate limit reached',
      fallbackCount: 1,
      fallbackEnabled: true,
    });
    expect(result.fromModel).toBe('openai/gpt-oss-120b');
    expect(result.message).toContain('Primary (openai/gpt-oss-120b) is unavailable — rate limit reached.');
  });

  it('excludes TTS models like Orpheus from chat candidates while keeping Groq chat models', () => {
    expect(NON_CHAT_MODEL_PATTERN.test('canopylabs/orpheus-v1-english')).toBe(true);
    expect(NON_CHAT_MODEL_PATTERN.test('canopylabs/orpheus-arabic-saudi')).toBe(true);
    expect(NON_CHAT_MODEL_PATTERN.test('playai-tts')).toBe(true);
    expect(NON_CHAT_MODEL_PATTERN.test('openai/gpt-oss-120b')).toBe(false);
    expect(NON_CHAT_MODEL_PATTERN.test('openai/gpt-oss-safeguard-20b')).toBe(false);
  });
});
