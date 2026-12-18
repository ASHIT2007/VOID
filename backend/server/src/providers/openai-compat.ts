import type {
  ChatMessage,
  ChatCompletionResponse,
  ChatCompletionChunk,
  Platform,
} from '@void/shared/types.js';
import { BaseProvider, type CompletionOptions } from './base.js';

export type OpenAICompatReasoningEffort = NonNullable<CompletionOptions['reasoning_effort']> | 'max';
export type OpenAICompatCompletionOptions = Omit<CompletionOptions, 'reasoning_effort'> & {
  reasoning_effort?: OpenAICompatReasoningEffort;
};
import { safeProviderRequest } from '../lib/safe-provider-request.js';
import { extractRateLimitFeedback, parseDurationHeader } from '../lib/rate-limit-headers.js';
import { createHash } from 'node:crypto';

type ErrorPayload = {
  error?: {
    message?: unknown;
    code?: unknown;
    type?: unknown;
    param?: unknown;
  } | string;
  message?: unknown;
};

interface ExtractedErrorFields {
  rawMessage: string;
  rawCode: string;
  rawType: string;
  rawParam: string;
}

/** Extract error metadata safely without forwarding raw upstream payloads. */
function extractErrorFields(payload: unknown): ExtractedErrorFields {
  if (!payload || typeof payload !== 'object') {
    return { rawMessage: '', rawCode: '', rawType: '', rawParam: '' };
  }
  const obj = payload as ErrorPayload;
  if (typeof obj.error === 'string') {
    return { rawMessage: obj.error, rawCode: '', rawType: '', rawParam: '' };
  }
  const errObj = obj.error && typeof obj.error === 'object' ? obj.error : undefined;
  return {
    rawMessage: typeof errObj?.message === 'string'
      ? errObj.message
      : typeof obj.message === 'string' ? obj.message : '',
    rawCode: typeof errObj?.code === 'string' || typeof errObj?.code === 'number' ? String(errObj.code) : '',
    rawType: typeof errObj?.type === 'string' ? errObj.type : '',
    rawParam: typeof errObj?.param === 'string' ? errObj.param : '',
  };
}

/** Map upstream error payloads onto standardized, non-leaking diagnostic tags. */
function classifyApiDiagnostic(fields: ExtractedErrorFields): string {
  const limit = fields.rawMessage.match(/(?:tokens|requests) per (?:day|minute|second)/i)?.[0] || '';
  if (limit) return limit;

  const combined = [fields.rawMessage, fields.rawCode, fields.rawType, fields.rawParam]
    .filter(Boolean)
    .join(' ');
  if (!combined) return '';

  if (/\btool[_ -]?use[_ -]?failed\b|failed_generation|failed to call a function/i.test(combined)) {
    return 'tool call rejected by model';
  }
  if (/decommission|deprecated|retired|model_not_found|does not exist/i.test(combined)) {
    return 'model does not exist';
  }
  if (/context[_ ]?length|maximum context|too many tokens/i.test(combined)) {
    return 'context length exceeded';
  }
  if (
    /\b(?:tools?|tool_choice|function[_ -]?calling)\b/i.test(combined)
    && /unsupported|not supported|does not support|not available|unknown|invalid|extra/i.test(combined)
  ) {
    return 'tools unsupported';
  }
  return '';
}

function shouldSkip400ParameterRetry(diagnostic: string): boolean {
  return diagnostic === 'tool call rejected by model'
    || diagnostic === 'tools unsupported'
    || diagnostic === 'model does not exist'
    || diagnostic === 'context length exceeded';
}

function mentionsStreamOptions(fields: ExtractedErrorFields | null): boolean {
  if (!fields) return false;
  return /\bstream_options\b/i.test([fields.rawMessage, fields.rawCode, fields.rawParam].join(' '));
}

export function reasoningParamsForModel(
  platform: Platform | string,
  modelId: string,
  effort?: OpenAICompatReasoningEffort,
): Record<string, unknown> {
  if (!effort) return {};
  // Groq, OpenAI, and OpenRouter reject non-standard effort values (e.g. 'max' or 'xhigh')
  // on chat/completions; map 'max' onto the highest API-accepted effort ('high') while
  // preserving full token headroom and deeper orchestration loops.
  const apiEffort: 'low' | 'medium' | 'high' = effort === 'max' ? 'high' : effort;
  if (platform === 'openai') {
    return /^(?:o[134](?:-|$)|gpt-5)/i.test(modelId) ? { reasoning_effort: apiEffort } : {};
  }
  if (platform === 'groq') {
    if (/^openai\/gpt-oss-(?:20|120)b$/i.test(modelId)) return { reasoning_effort: apiEffort };
    if (/^qwen\/qwen3/i.test(modelId)) return { reasoning_effort: apiEffort === 'low' ? 'none' : 'default' };
    return {};
  }
  if (platform === 'openrouter') {
    return /(?:openai\/(?:o[134]|gpt-5|gpt-oss)|anthropic\/claude-(?:3[.-]7|4|sonnet-4|opus-4)|google\/gemini-(?:2\.5|3)|deepseek\/deepseek-r1|qwen\/qwen3)/i.test(modelId)
      ? { reasoning: { effort: apiEffort } }
      : {};
  }
  if (platform === 'deepseek' && /deepseek-reasoner/i.test(modelId)) {
    return {};
  }
  return {};
}

/**
 * Generic provider for platforms that use an OpenAI-compatible API.
 * Covers: Groq, Cerebras, SambaNova, NVIDIA NIM, Mistral, OpenRouter,
 * GitHub Models, Fireworks AI.
 */
export class OpenAICompatProvider extends BaseProvider {
  readonly platform: Platform;
  readonly name: string;
  private readonly baseUrl: string;
  private readonly extraHeaders: Record<string, string>;
  private readonly validateUrl?: string;
  /** Per-provider HTTP timeout override. Cloud APIs finish in ~15s; locally-hosted
   * inference (llama.cpp / vLLM on CPU) can take 30-120s for long prompts. Default 15000. */
  private readonly timeoutMs: number;
  private readonly publicOnly: boolean;
  private readonly tokenBudgets = new Map<string, { remaining: number; expires: number }>();

  private quotaKey(apiKey: string, modelId: string): string {
    return createHash('sha256').update(`${apiKey}\0${modelId}`).digest('hex');
  }

  // Groq reports its account's actual TPM headroom on every response. BYOK
  // routes lack a local quota catalog; do not reserve a full completion again
  // after spending tokens on research. Credentials are never stored here.
  private observeQuota(response: Response, apiKey: string, modelId: string, options?: OpenAICompatCompletionOptions) {
    if (!response.headers?.get) return;
    const feedback = extractRateLimitFeedback(response, '', this.platform);
    options?.onQuota?.(feedback);
    if (feedback.remainingTokens === undefined) return;
    const resetMs = feedback.resetTokensMs ?? 60_000;
    if (this.tokenBudgets.size >= 512) this.tokenBudgets.delete(this.tokenBudgets.keys().next().value!);
    this.tokenBudgets.set(this.quotaKey(apiKey, modelId), { remaining: feedback.remainingTokens, expires: Date.now() + Math.min(60_000, resetMs) });
  }

  private outputBudget(apiKey: string, messages: ChatMessage[], modelId: string, options?: OpenAICompatCompletionOptions) {
    const targetMaxTokens = options?.max_tokens ?? (options?.reasoning_effort === 'max' ? 16384 : undefined);
    const budget = this.tokenBudgets.get(this.quotaKey(apiKey, modelId));
    if (!budget || budget.expires <= Date.now() || !targetMaxTokens) return targetMaxTokens;
    const input = Math.ceil((JSON.stringify(messages).length + JSON.stringify(options?.tools || []).length) / 3) + 128;
    return Math.min(targetMaxTokens, Math.max(128, budget.remaining - input));
  }

  private async readErrorFields(response: Response, useClone: boolean): Promise<ExtractedErrorFields | null> {
    try {
      if (useClone && typeof response.clone !== 'function') return null;
      const source = useClone ? response.clone() : response;
      const payload = await source.json();
      return extractErrorFields(payload);
    } catch {
      /* Do not expose upstream response bodies or account identifiers. */
      return null;
    }
  }

  private async apiError(response: Response): Promise<Error> {
    const fields = await this.readErrorFields(response, false);
    const diagnostic = fields ? classifyApiDiagnostic(fields) : '';
    const feedback = extractRateLimitFeedback(response, fields?.rawMessage || '', this.platform);
    return Object.assign(
      new Error(`${this.name} API error ${response.status}${diagnostic ? ` (${diagnostic})` : ''}`),
      { status: response.status, rateLimit: feedback },
    );
  }

  constructor(opts: {
    platform: Platform;
    name: string;
    baseUrl: string;
    extraHeaders?: Record<string, string>;
    validateUrl?: string;
    timeoutMs?: number;
    keyless?: boolean;
    publicOnly?: boolean;
  }) {
    super();
    this.platform = opts.platform;
    this.name = opts.name;
    this.baseUrl = opts.baseUrl;
    this.extraHeaders = opts.extraHeaders ?? {};
    this.validateUrl = opts.validateUrl;
    this.timeoutMs = opts.timeoutMs ?? 600000;
    this.keyless = opts.keyless ?? false;
    this.publicOnly = opts.publicOnly ?? false;
  }

  protected override fetchWithTimeout(url: string, init: RequestInit, timeoutMs = this.timeoutMs): Promise<Response> {
    return this.publicOnly ? safeProviderRequest(url, init, timeoutMs) : super.fetchWithTimeout(url, init, timeoutMs);
  }

  /** Keyless providers (Kilo's anonymous free tier) must send NO Authorization
   * header — a stored sentinel like `Bearer no-key` could be treated as an
   * invalid key. Everyone else sends the bearer as usual. */
  private authHeader(apiKey: string): Record<string, string> {
    return this.keyless ? {} : { 'Authorization': `Bearer ${apiKey}` };
  }

  private buildRequestBody(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options: OpenAICompatCompletionOptions | undefined,
    stream: boolean,
    includeReasoning: boolean,
  ): Record<string, unknown> {
    const isOpenAIReasoning = this.platform === 'openai' && /^(?:o[134](?:-|$)|gpt-5)/i.test(modelId);
    const reasoningParams = includeReasoning
      ? reasoningParamsForModel(this.platform, modelId, options?.reasoning_effort)
      : {};
    return {
      model: modelId,
      messages,
      temperature: isOpenAIReasoning ? undefined : options?.temperature,
      max_tokens: this.outputBudget(apiKey, messages, modelId, options),
      ...reasoningParams,
      top_p: this.platform === 'custom' ? undefined : options?.top_p,
      tools: options?.tools,
      tool_choice: options?.tool_choice,
      parallel_tool_calls: this.platform === 'custom' ? undefined : options?.parallel_tool_calls,
      ...(stream ? {
        stream: true,
        // Avoid sending optional extensions to unknown/custom endpoints.
        stream_options: this.platform === 'openai' || this.platform === 'groq' ? { include_usage: true } : undefined,
      } : {}),
    };
  }

  private async postChatCompletions(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options: OpenAICompatCompletionOptions | undefined,
    stream: boolean,
  ): Promise<Response> {
    const url = `${this.baseUrl}/chat/completions`;
    const headers = {
      ...this.authHeader(apiKey),
      'Content-Type': 'application/json',
      ...this.extraHeaders,
    };
    const body = this.buildRequestBody(apiKey, messages, modelId, options, stream, true);
    const sentReasoning = 'reasoning_effort' in body || 'reasoning' in body;
    const sentStreamOptions = Boolean(stream && body.stream_options);

    let res = await this.fetchWithTimeout(url, {
      method: 'POST',
      signal: options?.signal,
      headers,
      body: JSON.stringify(body),
    }, this.timeoutMs);

    let errorFields = res.status === 400 ? await this.readErrorFields(res, true) : null;
    let skipParamRetry = errorFields ? shouldSkip400ParameterRetry(classifyApiDiagnostic(errorFields)) : false;

    if (res.status === 400 && !skipParamRetry && (sentReasoning || (sentStreamOptions && mentionsStreamOptions(errorFields)))) {
      await res.body?.cancel();
      const stripped = this.buildRequestBody(apiKey, messages, modelId, options, stream, !sentReasoning);
      delete stripped.reasoning_effort;
      delete stripped.reasoning;
      if (this.platform === 'openrouter' || this.platform === 'custom' || mentionsStreamOptions(errorFields)) {
        delete stripped.stream_options;
      }
      res = await this.fetchWithTimeout(url, {
        method: 'POST',
        signal: options?.signal,
        headers,
        body: JSON.stringify(stripped),
      }, this.timeoutMs);
      if (res.status === 400) {
        errorFields = await this.readErrorFields(res, true);
        skipParamRetry = errorFields ? shouldSkip400ParameterRetry(classifyApiDiagnostic(errorFields)) : false;
      }
    }

    if (res.status === 400 && this.platform === 'custom' && !skipParamRetry) {
      await res.body?.cancel();
      res = await this.fetchWithTimeout(url, {
        method: 'POST',
        signal: options?.signal,
        headers,
        body: JSON.stringify({
          model: modelId,
          messages,
          ...(stream ? { stream: true } : {}),
          max_completion_tokens: options?.max_tokens,
          tools: options?.tools,
          tool_choice: options?.tool_choice,
        }),
      }, this.timeoutMs);
    }

    return res;
  }

  async chatCompletion(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options?: OpenAICompatCompletionOptions,
  ): Promise<ChatCompletionResponse> {
    const res = await this.postChatCompletions(apiKey, messages, modelId, options, false);

    this.observeQuota(res, apiKey, modelId, options);
    if (!res.ok) {
      throw await this.apiError(res);
    }

    let data: ChatCompletionResponse;
    try {
      data = await res.json() as ChatCompletionResponse;
    } catch {
      // A 200 whose body isn't a single JSON document — typically a base URL
      // pointing at a non-OpenAI-compatible API (e.g. Ollama's native NDJSON
      // /api endpoints instead of /v1, #189). Surface what's wrong instead of
      // the raw JSON.parse position error.
      throw new Error(
        `${this.name} returned 200 with a non-JSON body — the endpoint is not OpenAI-compatible. ` +
        `Check the base URL (for Ollama use http://host:11434/v1, for llama.cpp/vLLM/LM Studio the /v1 path).`,
      );
    }
    normalizeChoices(data);
    data._routed_via = { platform: this.platform, model: modelId };
    return data;
  }

  async *streamChatCompletion(
    apiKey: string,
    messages: ChatMessage[],
    modelId: string,
    options?: OpenAICompatCompletionOptions,
  ): AsyncGenerator<ChatCompletionChunk> {
    const res = await this.postChatCompletions(apiKey, messages, modelId, options, true);

    this.observeQuota(res, apiKey, modelId, options);
    if (!res.ok) {
      throw await this.apiError(res);
    }

    const reader = res.body?.getReader();
    if (!reader) throw new Error('No response body');

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') return;
        try {
          yield JSON.parse(data) as ChatCompletionChunk;
        } catch {
          // Skip malformed chunks
        }
      }
    }
  }

  async validateKey(apiKey: string): Promise<boolean> {
    // Note: transport errors (DNS / timeout / TLS) propagate to the caller.
    // health.ts catches them and marks status='error' WITHOUT incrementing
    // the consecutive-failure counter — only confirmed 401/403 disables a key.
    const url = this.validateUrl ?? `${this.baseUrl}/models`;
    // 30s (not 10s): some upstreams return a large /v1/models catalog that
    // takes >10s from high-latency regions (e.g. NVIDIA NIM measured ~11.2s
    // from India). A 10s cap aborted those calls and health.ts marked a
    // perfectly good key status='error'. 30s aligns with chatCompletion's
    // own slow-upstream allowance and costs nothing for fast providers.
    const res = await this.fetchWithTimeout(url, {
      method: 'GET',
      headers: {
        ...this.authHeader(apiKey),
        ...this.extraHeaders,
      },
    }, 30000);
    return res.status !== 401 && res.status !== 403;
  }
}

/**
 * Some providers (Z.ai glm-4.5-flash, Cloudflare DeepSeek-R1-distill, others)
 * return reasoning models' actual answer in `message.reasoning_content` with
 * `message.content === ""`. Fold reasoning_content into content so OpenAI-
 * compatible clients see a non-empty assistant message.
 *
 * Other providers (Mistral magistral-medium) return `message.content` as an
 * array of text segments instead of a string. Flatten to string.
 */
function normalizeChoices(data: ChatCompletionResponse): void {
  for (const choice of data.choices ?? []) {
    const msg = choice.message as ChatMessage & {
      reasoning_content?: string;
      reasoning?: string;
      content: unknown;
    };
    // Flatten array content (Mistral magistral) → join text segments.
    if (Array.isArray(msg.content)) {
      msg.content = (msg.content as Array<{ text?: string; type?: string }>)
        .map(seg => (typeof seg === 'string' ? seg : (seg.text ?? '')))
        .join('');
    }
    // Fold reasoning into content if content is empty AND there are no
    // tool_calls. With tool_calls present, content=null is the correct OpenAI
    // shape; folding reasoning would confuse clients that branch on content.
    // Field naming varies by provider: Z.ai uses `reasoning_content`, Ollama
    // uses `reasoning`. Prefer `reasoning_content` when both are set.
    const hasToolCalls = Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0;
    if (!hasToolCalls && (msg.content === '' || msg.content == null)) {
      const fold = (typeof msg.reasoning_content === 'string' && msg.reasoning_content.length > 0)
        ? msg.reasoning_content
        : (typeof msg.reasoning === 'string' && msg.reasoning.length > 0 ? msg.reasoning : null);
      if (fold !== null) msg.content = fold;
    }
  }
}
