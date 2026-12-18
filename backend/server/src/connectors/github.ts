import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';

const GH_API = 'https://api.github.com';

async function ghFetch(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(`${GH_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VOID-Connector/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `GitHub API error (${res.status})`);
  }
  return data;
}

export async function validateGithubToken(token: string): Promise<{ accountLabel: string; scopes: string[] }> {
  const res = await fetch(`${GH_API}/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VOID-Connector/1.0',
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error('GitHub rejected this token.');
  }
  if (!res.ok) throw new Error(`GitHub validation failed (${res.status}).`);
  const user = await res.json() as { login?: string };
  const rawScopes = res.headers.get('x-oauth-scopes') || '';
  const scopes = rawScopes.split(',').map(s => s.trim()).filter(Boolean);
  return { accountLabel: user.login ? `@${user.login}` : 'GitHub connected', scopes };
}

export function buildGithubTools(token: string, enabledActions?: string[]): RegisteredTool[] {
  const allow = (id: string) => !enabledActions?.length || enabledActions.includes(id);
  const tools: RegisteredTool[] = [];

  if (allow('github_search_repos')) {
    tools.push({
      name: 'github_search_repos',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'github_search_repos',
          description: '[GitHub] Search repositories accessible to the connected account.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Search query (repo name, topic, or owner/repo)' },
              limit: { type: 'number', description: 'Max repositories (1-10)' },
            },
            required: ['query'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const q = encodeURIComponent(String(args.query || '').trim());
          const perPage = Math.min(10, Math.max(1, Number(args.limit) || 5));
          const data = await ghFetch(`/search/repositories?q=${q}&per_page=${perPage}`, token) as {
            items?: Array<{ full_name: string; description: string | null; html_url: string; stargazers_count: number; default_branch: string }>;
          };
          const items = (data.items || []).map(r => ({
            full_name: r.full_name,
            description: r.description,
            url: r.html_url,
            stars: r.stargazers_count,
            default_branch: r.default_branch,
          }));
          return {
            content: JSON.stringify(items, null, 2),
            sources: items.map(r => ({ url: r.url, title: r.full_name })),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'GitHub search failed';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('github_list_issues')) {
    tools.push({
      name: 'github_list_issues',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'github_list_issues',
          description: '[GitHub] List recent open or closed issues for a repository (owner/repo).',
          parameters: {
            type: 'object',
            properties: {
              owner: { type: 'string', description: 'Repository owner or organization' },
              repo: { type: 'string', description: 'Repository name' },
              state: { type: 'string', enum: ['open', 'closed', 'all'] },
            },
            required: ['owner', 'repo'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const owner = encodeURIComponent(String(args.owner || '').trim());
          const repo = encodeURIComponent(String(args.repo || '').trim());
          const state = ['open', 'closed', 'all'].includes(String(args.state)) ? String(args.state) : 'open';
          const data = await ghFetch(`/repos/${owner}/${repo}/issues?state=${state}&per_page=15`, token) as Array<{
            number: number; title: string; state: string; html_url: string; user?: { login?: string }; body?: string;
          }>;
          const issues = data.map(i => ({
            number: i.number,
            title: i.title,
            state: i.state,
            author: i.user?.login,
            url: i.html_url,
            excerpt: (i.body || '').slice(0, 300),
          }));
          return {
            content: JSON.stringify(issues, null, 2),
            sources: issues.map(i => ({ url: i.url, title: `#${i.number} ${i.title}` })),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not list GitHub issues';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('github_read_file')) {
    tools.push({
      name: 'github_read_file',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'github_read_file',
          description: '[GitHub] Read a UTF-8 file from a repository by owner, repo, path, and optional ref.',
          parameters: {
            type: 'object',
            properties: {
              owner: { type: 'string' },
              repo: { type: 'string' },
              path: { type: 'string' },
              ref: { type: 'string', description: 'Optional branch, tag, or commit SHA' },
            },
            required: ['owner', 'repo', 'path'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const owner = encodeURIComponent(String(args.owner || '').trim());
          const repo = encodeURIComponent(String(args.repo || '').trim());
          const filePath = String(args.path || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
          const refQuery = args.ref ? `?ref=${encodeURIComponent(String(args.ref))}` : '';
          const data = await ghFetch(`/repos/${owner}/${repo}/contents/${filePath}${refQuery}`, token) as {
            content?: string; encoding?: string; html_url?: string; size?: number;
          };
          if (!data.content || data.encoding !== 'base64') {
            return { content: JSON.stringify(data, null, 2) };
          }
          const decoded = Buffer.from(data.content, 'base64').toString('utf8');
          const capped = decoded.length > 20_000 ? `${decoded.slice(0, 20_000)}\n...[truncated]` : decoded;
          return {
            content: capped,
            ...(data.html_url ? { sources: [{ url: data.html_url, title: `${args.owner}/${args.repo}/${args.path}` }] } : {}),
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not read GitHub file';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('github_create_issue')) {
    tools.push({
      name: 'github_create_issue',
      options: { requiresConfirmation: true, readOnly: false, category: 'action', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'github_create_issue',
          description: '[GitHub] Create a new issue in a repository (requires user confirmation).',
          parameters: {
            type: 'object',
            properties: {
              owner: { type: 'string' },
              repo: { type: 'string' },
              title: { type: 'string' },
              body: { type: 'string' },
            },
            required: ['owner', 'repo', 'title'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const owner = encodeURIComponent(String(args.owner || '').trim());
          const repo = encodeURIComponent(String(args.repo || '').trim());
          const data = await ghFetch(`/repos/${owner}/${repo}/issues`, token, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: String(args.title || ''), body: String(args.body || '') }),
          }) as { number: number; html_url: string; title: string };
          return {
            content: `Created issue #${data.number}: ${data.title} (${data.html_url})`,
            sources: [{ url: data.html_url, title: `#${data.number} ${data.title}` }],
          };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not create GitHub issue';
          return { content: msg, error: msg };
        }
      },
    });
  }

  return tools;
}
