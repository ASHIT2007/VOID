import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';

const NOTION_API = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

async function notionFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(`${NOTION_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `Notion API error (${res.status})`);
  }
  return data;
}

export async function validateNotionToken(token: string): Promise<{ accountLabel: string; scopes: string[] }> {
  const res = await fetch(`${NOTION_API}/users/me`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 401 || res.status === 403) throw new Error('Notion rejected this integration token.');
  if (!res.ok) throw new Error(`Notion validation failed (${res.status}).`);
  const bot = await res.json() as { name?: string };
  return { accountLabel: bot.name || 'Notion Integration', scopes: ['read', 'write'] };
}

function richTextPlain(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return items.map((t: { plain_text?: string }) => t?.plain_text || '').join('');
}

export function buildNotionTools(token: string, enabledActions?: string[]): RegisteredTool[] {
  const allow = (id: string) => !enabledActions?.length || enabledActions.includes(id);
  const tools: RegisteredTool[] = [];

  if (allow('notion_search')) {
    tools.push({
      name: 'notion_search',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'notion_search',
          description: '[Notion] Search pages and databases shared with the Notion integration.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search keyword' },
              limit: { type: 'number', description: 'Max results (1-15)' },
            },
            required: ['query'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const data = await notionFetch('/search', token, {
            method: 'POST',
            body: JSON.stringify({
              query: String(args.query || ''),
              page_size: Math.min(15, Math.max(1, Number(args.limit) || 8)),
            }),
          }) as { results?: Array<Record<string, unknown>> };
          const items = (data.results || []).map((r) => ({
            id: r.id,
            object: r.object,
            url: r.url,
            title: richTextPlain((r as { title?: unknown }).title)
              || richTextPlain(((r.properties as Record<string, { title?: unknown }> | undefined)?.title?.title))
              || String(r.id),
            last_edited_time: r.last_edited_time,
          }));
          return {
            content: JSON.stringify(items, null, 2),
            sources: items.filter(i => typeof i.url === 'string').map(i => ({ url: String(i.url), title: String(i.title) })),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Notion search failed';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('notion_read_page')) {
    tools.push({
      name: 'notion_read_page',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'notion_read_page',
          description: '[Notion] Read block content from a Notion page by its page ID.',
          parameters: {
            type: 'object',
            properties: {
              pageId: { type: 'string', description: 'Notion page UUID' },
            },
            required: ['pageId'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const pageId = encodeURIComponent(String(args.pageId || '').trim());
          const data = await notionFetch(`/blocks/${pageId}/children?page_size=50`, token) as {
            results?: Array<Record<string, unknown>>;
          };
          const lines: string[] = [];
          for (const block of data.results || []) {
            const type = String(block.type || '');
            const inner = block[type] as { rich_text?: unknown } | undefined;
            const txt = richTextPlain(inner?.rich_text);
            if (txt) lines.push(`[${type}] ${txt}`);
          }
          return { content: lines.join('\n') || 'Page has no readable text blocks.' };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not read Notion page';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('notion_create_page')) {
    tools.push({
      name: 'notion_create_page',
      options: { requiresConfirmation: true, readOnly: false, category: 'action', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'notion_create_page',
          description: '[Notion] Create a child Notion page under a parent page ID (requires user confirmation).',
          parameters: {
            type: 'object',
            properties: {
              parentPageId: { type: 'string' },
              title: { type: 'string' },
              content: { type: 'string' },
            },
            required: ['parentPageId', 'title', 'content'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const body = {
            parent: { page_id: String(args.parentPageId || '').trim() },
            properties: { title: { title: [{ text: { content: String(args.title || 'Untitled') } }] } },
            children: String(args.content || '').split('\n\n').slice(0, 20).map(para => ({
              object: 'block',
              type: 'paragraph',
              paragraph: { rich_text: [{ type: 'text', text: { content: para.slice(0, 1900) } }] },
            })),
          };
          const data = await notionFetch('/pages', token, { method: 'POST', body: JSON.stringify(body) }) as { id: string; url: string };
          return {
            content: `Created Notion page (${data.url})`,
            sources: [{ url: data.url, title: String(args.title || 'Notion page') }],
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not create Notion page';
          return { content: msg, error: msg };
        }
      },
    });
  }

  return tools;
}
