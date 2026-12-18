import { registerTool, getAllTools, getAllToolSchemas, getScopedTools, type ToolResult } from './tool-registry.js';
import type { ChatToolDefinition } from '@void/shared/types.js';
import { requestedFileTools } from '@void/shared/file-intent.mjs';
import { normalizeImageIntent } from '@void/shared/chat-intent.mjs';

/** Register meta/orchestration tools. */
export function registerOrchestrationTools(): void {
  registerTool(
    'tool_search',
    {
      type: 'function',
      function: {
        name: 'tool_search',
        description: 'Search available tools by keyword. Use when you need to find the right tool for a task.',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Keyword to search across tool names and descriptions.' },
          },
          required: ['query'],
        },
      },
    },
    async (args: Record<string, unknown>): Promise<ToolResult> => {
      const query = ((args.query as string) || '').toLowerCase();
      const tools = getAllTools();

      const matches = tools.filter(
        (t) =>
          t.name.toLowerCase().includes(query) ||
          (t.schema.function.description?.toLowerCase().includes(query) ?? false),
      );

      if (matches.length === 0) {
        return { content: `No tools found matching "${query}".` };
      }

      const content = matches
        .map((m) => `- **${m.name}** (${m.options.category}): ${m.schema.function.description || 'No description'}`)
        .join('\n');

      return { content, availableTools: matches.map(tool => tool.name) };
    },
    { requiresConfirmation: false, readOnly: true, category: 'meta' },
  );
}

const SCOPED_STOPWORDS = new Set([
  'about', 'after', 'again', 'all', 'also', 'and', 'any', 'are', 'around', 'ask',
  'because', 'been', 'before', 'being', 'below', 'best', 'between', 'both', 'but',
  'can', 'check', 'compare', 'could', 'current', 'currently',
  'did', 'does', 'doing', 'done', 'down', 'during',
  'each', 'even', 'every', 'everything', 'explain',
  'few', 'find', 'first', 'for', 'from', 'further',
  'get', 'give', 'good', 'got', 'great',
  'had', 'has', 'have', 'having', 'help', 'her', 'here', 'hers', 'him', 'his', 'how',
  'info', 'information', 'into', 'its', 'itself',
  'just', 'know', 'last', 'latest', 'like', 'list', 'little', 'long', 'look',
  'made', 'make', 'many', 'may', 'might', 'more', 'most', 'much', 'must',
  'need', 'new', 'news', 'not', 'nothing', 'now',
  'off', 'once', 'one', 'only', 'onto', 'other', 'our', 'ours', 'out', 'over', 'overview', 'own',
  'please', 'recent', 'recently', 'recommended', 'right',
  'same', 'say', 'search', 'see', 'shall', 'she', 'should', 'show', 'since', 'some', 'someone', 'something', 'somehting', 'still', 'such', 'summarize', 'summary',
  'take', 'tell', 'than', 'that', 'the', 'their', 'theirs', 'them', 'then', 'there', 'these', 'they', 'thing', 'things', 'think', 'this', 'those', 'though', 'through', 'today', 'tonight', 'too', 'top', 'two',
  'under', 'until', 'update', 'updated', 'use', 'used', 'using',
  'verify', 'version', 'very',
  'want', 'was', 'way', 'well', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom', 'whose', 'why', 'will', 'with', 'worth', 'would',
  'you', 'your', 'yours',
]);

const CORE_WEB_PRIORITY: Record<string, number> = {
  web_search: 0,
  web_fetch: 1,
  news_search: 2,
  academic_search: 3,
};

/** Returns true when a user turn expresses factual, current, review, or lookup web intent. */
export function hasWebSearchIntent(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;
  if (/^(?:hi|hello|hey|yo|hiya|howdy|greetings|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|thx|ok|okay|bye|goodbye|see\s+you|how\s+are\s+you(?:\s+doing)?)[!.,?\s]*$/i.test(trimmed)) {
    return false;
  }
  if (/^(?:what\s+is|calculate|compute|solve|evaluate)?\s*[\d\s+\-*/().%^=]+[?.!]?\s*$/i.test(trimmed)) {
    return false;
  }
  const msg = normalizeImageIntent(trimmed).toLowerCase();
  return /\btell me (?:\w+\s+){0,2}about\b/.test(msg)
    || /\b(search|find|look up|browse|web|online|source|citations?|overview|research|information (?:about|on)|new|reviews?|critics?|critiques?|audience|reception|ratings?|box office|trailer|movies?|films?|shows?|series|episodes?|albums?|songs?|books?|games?|release|released|upcoming|latest|current|recent|news|today|tonight|now|live|score|price|schedule|weather|forecast|version|updated?|happened|happening|verify|fact[ -]?check|confirm|check|explain|compare|versus|vs|best|top|recommended|worth|meanings?|about|who (?:is|was|are|were)|what (?:is|are|was|were)|when (?:did|does|is|was|were|will)|where (?:is|are|was|were|can|did)|202[4-9]|203\d)\b/.test(msg);
}

/**
 * Returns a subset of tool schemas most likely to be relevant based on the
 * user's message. Keeps prompt token usage sane when 20+ tools are registered.
 */
export function getRelevantToolSchemas(
  message: string,
  maxTools: number = 15,
  options: { webSearch?: boolean; forceWebSearch?: boolean } = {},
): ChatToolDefinition[] {
  const msg = normalizeImageIntent(message).toLowerCase();
  const allSchemas = getAllToolSchemas();
  const relevantNames = new Set<string>();
  const fileTools = requestedFileTools(message);
  fileTools.forEach(name => relevantNames.add(name));

  // Search availability is independent of reasoning depth; execution stays relevance-driven.
  // Greetings and stable knowledge questions should remain plain LLM calls.
  const webSearchEnabled = options.webSearch !== false;
  const hasWebIntent = hasWebSearchIntent(message);
  if (webSearchEnabled && (options.forceWebSearch || hasWebIntent)) {
    relevantNames.add('web_search');
    relevantNames.add('web_fetch');
    relevantNames.add('news_search');
  }
  if (/\b(calculate|math|compute|arithmetic)\b/.test(msg)) {
    relevantNames.add('calculator');
  }
  if (/\b(code|run|execute|python|javascript|script)\b/.test(msg)) {
    relevantNames.add('code_execution');
  }
  if (/\b(weather|temperature|forecast)\b/.test(msg)) {
    relevantNames.add('weather_fetch');
  }
  if (/\b(remember|memory|recall|forget)\b/.test(msg)) {
    relevantNames.add('memory_set');
    relevantNames.add('memory_get');
    relevantNames.add('memory_delete');
    relevantNames.add('memory_list');
  }
  // The lead can retrieve requested imagery itself, so Low needs no extra model worker.
  if (/\b(?:images?|photos?|pictures?)\b/.test(msg)) relevantNames.add('image_search');
  if (!fileTools.length && /\b(?:generate|create|draw|design|make)\b[\s\S]*\b(?:image|photo|picture|illustration)\b/.test(msg)) relevantNames.add('generate_image');
  if (!fileTools.length && /\b(?:edit|inpaint|remove background|variation|style transfer)\b[\s\S]*\b(?:image|photo|picture)\b/.test(msg)) relevantNames.add('edit_image');
  if (webSearchEnabled && /\b(?:research|academic|paper|scholar|study)\b/.test(msg)) relevantNames.add('academic_search');
  if (/\b(?:previous|earlier|past|conversation|chats?)\b/.test(msg)) relevantNames.add('conversation_search');
  if (/\b(file|read|write|create|open)\b/.test(msg)) {
    relevantNames.add('file_read');
    relevantNames.add('file_write');
  }
  if (/\b(diagram|flowchart|mind[ -]?map|workflow|mermaid)\b/.test(msg)) {
    relevantNames.add('render_diagram');
  }
  if (/\b(?:chart|plot|graph|visualize)\b/.test(msg)) relevantNames.add('render_chart');
  if (/\b(?:docx|word document|document)\b/.test(msg)) relevantNames.add('generate_document');
  if (/\b(?:pptx?|powerpoint|presentation|slide deck)\b/.test(msg)) relevantNames.add('generate_presentation');
  if (/\b(?:xlsx|spreadsheet|workbook|excel)\b/.test(msg)) relevantNames.add('generate_spreadsheet');
  if (/\bpdf\b/.test(msg)) relevantNames.add('generate_pdf');
  if (/\b(?:usage|cost|spent|tokens?|billing)\b/.test(msg)) relevantNames.add('usage_tracker');
  if (/\b(?:provider|routing|model|route)\b/.test(msg)) relevantNames.add('provider_router');
  if (/\b(currency|convert|exchange rate)\b/.test(msg)) {
    relevantNames.add('currency_convert');
  }
  if (/\b(stock|share price|market|ticker)\b/.test(msg)) {
    relevantNames.add('stock_quote');
  }
  if (/\b(map|location|address|where is)\b/.test(msg)) {
    relevantNames.add('maps_search');
  }

  // Only inject scoped MCP/connector schemas when matched or explicitly referenced
  // so ordinary web/factual queries are never flooded with unrelated connectors.
  const scoped = getScopedTools();
  const scopedScores = new Map<string, number>();
  if (scoped.length > 0) {
    const explicitScopedIntent = /\b(?:mcp|integrations?|connectors?|workspace|github|slack|notion|gmail|drive|calendar)\b/.test(msg);
    const tokens = [...new Set(msg.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !SCOPED_STOPWORDS.has(w)))];
    const scoredScoped = scoped.map((tool) => {
      const hay = `${tool.name} ${tool.schema.function.description || ''}`.toLowerCase();
      const hayWords = new Set(hay.split(/[^a-z0-9]+/).filter(w => w.length >= 3));
      let score = 0;
      for (const tok of tokens) if (hayWords.has(tok)) score += 2;
      if (tool.name.startsWith('github_') && /\b(github|repos?|repository|repositories|pull requests?|commits?|branches|issues?\s+(?:in|on|for)\s+\S+\/\S+)\b/.test(msg)) score += 4;
      if (tool.name.startsWith('notion_') && /\b(notion|notion\s+(?:wiki|page|database|notes?)|my\s+(?:wiki|notion|notes?)|workspace\s+(?:wiki|page|doc|notes?))\b/.test(msg)) score += 4;
      if (tool.name.startsWith('slack_') && /\b(slack|dms?|workspace\s+channels?|slack\s+(?:channels?|threads?|messages?))\b/.test(msg)) score += 4;
      if (tool.name.startsWith('gdrive_') && /\b(gdrive|google\s+drive|google\s+workspace|my\s+drive|drive\s+files?|google\s+docs?)\b/.test(msg)) score += 4;
      if (tool.name.startsWith('gmail_') && /\b(gmail|google\s+workspace|my\s+(?:e?mails?|inbox)|send\s+(?:an?\s+)?e?mail|unread\s+e?mails?)\b/.test(msg)) score += 4;
      if (tool.name.startsWith('gcal_') && /\b(gcal|google\s+calendar|google\s+workspace|my\s+calendar|calendar\s+events?|my\s+(?:meetings?|schedule)|schedule\s+(?:a\s+)?meeting)\b/.test(msg)) score += 4;
      if (tool.name.startsWith('mcp__') && /\b(mcp|integrations?|connectors?|mcp\s+server)\b/.test(msg)) score += 3;
      return { name: tool.name, score };
    });
    const matched = scoredScoped.filter(s => s.score > 0).sort((a, b) => b.score - a.score);
    const toInject = matched.length > 0
      ? matched.slice(0, 8)
      : explicitScopedIntent
        ? scoredScoped.slice(0, 6)
        : [];
    for (const item of toInject) {
      relevantNames.add(item.name);
      scopedScores.set(item.name, item.score);
    }
  }

  if (relevantNames.size || /\b(?:tools?|capabilities|skills)\b/.test(msg)) relevantNames.add('tool_search');
  const priorityOf = (name: string): number => {
    if (name in CORE_WEB_PRIORITY) return CORE_WEB_PRIORITY[name];
    if (name === 'tool_search') return 1000;
    const scopedScore = scopedScores.get(name);
    if (scopedScore !== undefined) return 500 - Math.min(400, scopedScore);
    if (fileTools.includes(name)) return 10;
    return 20;
  };
  return allSchemas
    .filter((s) => relevantNames.has(s.function.name))
    .sort((a, b) => priorityOf(a.function.name) - priorityOf(b.function.name))
    .slice(0, Math.max(0, maxTools));
}
