import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';

const SLACK_API = 'https://slack.com/api';

async function slackCall(method: string, token: string, payload?: Record<string, unknown>, query?: string) {
  const isGet = Boolean(query !== undefined);
  const res = await fetch(`${SLACK_API}/${method}${query ? `?${query}` : ''}`, {
    method: isGet ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(isGet ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
    },
    ...(isGet ? {} : { body: JSON.stringify(payload || {}) }),
    signal: AbortSignal.timeout(12_000),
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'invalid_json' })) as Record<string, unknown>;
  if (!res.ok || !data.ok) {
    throw new Error(String(data.error || `Slack API error (${res.status})`));
  }
  return data;
}

export async function validateSlackToken(token: string): Promise<{ accountLabel: string; scopes: string[] }> {
  const data = await slackCall('auth.test', token, {}) as { team?: string; user?: string };
  return {
    accountLabel: data.team ? `${data.team}${data.user ? ` (@${data.user})` : ''}` : 'Slack Workspace',
    scopes: ['channels:read', 'channels:history', 'chat:write'],
  };
}

export function buildSlackTools(token: string, enabledActions?: string[]): RegisteredTool[] {
  const allow = (id: string) => !enabledActions?.length || enabledActions.includes(id);
  const tools: RegisteredTool[] = [];

  if (allow('slack_list_channels')) {
    tools.push({
      name: 'slack_list_channels',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'slack_list_channels',
          description: '[Slack] List accessible public and private channels in the Slack workspace.',
          parameters: { type: 'object', properties: { limit: { type: 'number' } } },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const limit = Math.min(50, Math.max(1, Number(args.limit) || 25));
          const data = await slackCall('conversations.list', token, undefined, `types=public_channel,private_channel&limit=${limit}`) as {
            channels?: Array<{ id: string; name: string; num_members?: number; topic?: { value?: string } }>;
          };
          const channels = (data.channels || []).map(c => ({
            id: c.id,
            name: `#${c.name}`,
            members: c.num_members,
            topic: c.topic?.value || '',
          }));
          return { content: JSON.stringify(channels, null, 2) };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Slack channel list failed';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('slack_read_messages')) {
    tools.push({
      name: 'slack_read_messages',
      options: { requiresConfirmation: false, readOnly: true, category: 'retrieval', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'slack_read_messages',
          description: '[Slack] Read recent messages from a Slack channel by channel ID.',
          parameters: {
            type: 'object',
            properties: {
              channelId: { type: 'string', description: 'Slack channel ID (e.g. C01234567)' },
              limit: { type: 'number', description: 'Max messages (1-30)' },
            },
            required: ['channelId'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const ch = encodeURIComponent(String(args.channelId || '').trim());
          const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));
          const data = await slackCall('conversations.history', token, undefined, `channel=${ch}&limit=${limit}`) as {
            messages?: Array<{ ts: string; user?: string; text?: string }>;
          };
          const msgs = (data.messages || []).map(m => ({ ts: m.ts, user: m.user, text: m.text }));
          return { content: JSON.stringify(msgs, null, 2) };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not read Slack messages';
          return { content: msg, error: msg };
        }
      },
    });
  }

  if (allow('slack_post_message')) {
    tools.push({
      name: 'slack_post_message',
      options: { requiresConfirmation: true, readOnly: false, category: 'action', source: 'connector', group: 'connectors' },
      schema: {
        type: 'function',
        function: {
          name: 'slack_post_message',
          description: '[Slack] Post a message to a Slack channel (requires user confirmation).',
          parameters: {
            type: 'object',
            properties: {
              channelId: { type: 'string' },
              text: { type: 'string' },
            },
            required: ['channelId', 'text'],
          },
        },
      },
      handler: async (args): Promise<ToolResult> => {
        try {
          const data = await slackCall('chat.postMessage', token, {
            channel: String(args.channelId || '').trim(),
            text: String(args.text || ''),
          }) as { channel: string; ts: string };
          return { content: `Posted message to Slack channel ${data.channel} (ts: ${data.ts}).` };
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not post Slack message';
          return { content: msg, error: msg };
        }
      },
    });
  }

  return tools;
}
