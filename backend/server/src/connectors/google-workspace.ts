import type { RegisteredTool, ToolResult } from '../agent/tool-registry.js';
import { connectorFetchJson, connectorTool } from './http-utils.js';

const USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

function gHeaders(token: string, json = false): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

export async function validateGoogleWorkspaceToken(token: string): Promise<{ accountLabel: string; scopes: string[] }> {
  const { data } = await connectorFetchJson(USERINFO_URL, { headers: gHeaders(token) }, 12_000);
  const user = data as { email?: string; name?: string };
  return {
    accountLabel: user.email || user.name || 'Google Workspace',
    scopes: ['drive.readonly', 'gmail', 'calendar'],
  };
}

function encodeRawEmail(to: string, subject: string, body: string): string {
  const cleanTo = to.replace(/[\r\n]+/g, ' ').trim();
  const cleanSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  const mime = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ].join('\r\n');
  return Buffer.from(mime, 'utf8').toString('base64url');
}

export function buildGoogleWorkspaceTools(token: string, enabledActions?: string[]): RegisteredTool[] {
  const allow = (id: string) => !enabledActions?.length || enabledActions.includes(id);
  const tools: RegisteredTool[] = [];

  if (allow('gdrive_search_files')) {
    tools.push(connectorTool({
      name: 'gdrive_search_files',
      readOnly: true,
      description: '[Google Workspace] Search files in Google Drive by name or fullText query.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search text or Drive query fragment' },
          limit: { type: 'number', description: 'Max files to return (1-20)' },
        },
        required: ['query'],
      },
    }, async (args): Promise<ToolResult> => {
      try {
        const raw = String(args.query || '').replace(/'/g, "\\'").trim();
        const pageSize = Math.min(20, Math.max(1, Number(args.limit) || 10));
        const q = encodeURIComponent(`trashed = false and (name contains '${raw}' or fullText contains '${raw}')`);
        const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
        const { data } = await connectorFetchJson(
          `${DRIVE_API}/files?q=${q}&pageSize=${pageSize}&fields=${fields}`,
          { headers: gHeaders(token) },
        );
        const files = ((data as { files?: Array<Record<string, unknown>> }).files || []);
        return {
          content: JSON.stringify(files, null, 2),
          sources: files
            .filter(f => typeof f.webViewLink === 'string')
            .map(f => ({ url: String(f.webViewLink), title: String(f.name || f.id) })),
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Google Drive search failed';
        return { content: msg, error: msg };
      }
    }));
  }

  if (allow('gmail_list_messages')) {
    tools.push(connectorTool({
      name: 'gmail_list_messages',
      readOnly: true,
      description: '[Google Workspace] Search and summarize recent Gmail messages.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional Gmail search query (e.g. from:alice is:unread)' },
          limit: { type: 'number', description: 'Max messages (1-15)' },
        },
      },
    }, async (args): Promise<ToolResult> => {
      try {
        const maxResults = Math.min(15, Math.max(1, Number(args.limit) || 8));
        const q = args.query ? `&q=${encodeURIComponent(String(args.query))}` : '';
        const { data } = await connectorFetchJson(
          `${GMAIL_API}/users/me/messages?maxResults=${maxResults}${q}`,
          { headers: gHeaders(token) },
        );
        const ids = ((data as { messages?: Array<{ id: string }> }).messages || []).slice(0, maxResults);
        const details = await Promise.all(ids.map(async (m) => {
          const msgRes = await connectorFetchJson(
            `${GMAIL_API}/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
            { headers: gHeaders(token) },
          );
          const payload = msgRes.data as {
            id?: string;
            snippet?: string;
            payload?: { headers?: Array<{ name?: string; value?: string }> };
          };
          const hdrs = payload.payload?.headers || [];
          const pick = (name: string) => hdrs.find(h => h.name?.toLowerCase() === name)?.value || '';
          return {
            id: payload.id || m.id,
            from: pick('from'),
            subject: pick('subject'),
            date: pick('date'),
            snippet: payload.snippet || '',
          };
        }));
        return { content: JSON.stringify(details, null, 2) };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Gmail list failed';
        return { content: msg, error: msg };
      }
    }));
  }

  if (allow('gmail_send_message')) {
    tools.push(connectorTool({
      name: 'gmail_send_message',
      readOnly: false,
      description: '[Google Workspace] Send an email through Gmail (requires user confirmation).',
      parameters: {
        type: 'object',
        properties: {
          to: { type: 'string', description: 'Recipient email address' },
          subject: { type: 'string', description: 'Email subject line' },
          body: { type: 'string', description: 'Plain-text email body' },
        },
        required: ['to', 'subject', 'body'],
      },
    }, async (args): Promise<ToolResult> => {
      try {
        const raw = encodeRawEmail(String(args.to || ''), String(args.subject || ''), String(args.body || ''));
        const { data } = await connectorFetchJson(`${GMAIL_API}/users/me/messages/send`, {
          method: 'POST',
          headers: gHeaders(token, true),
          body: JSON.stringify({ raw }),
        });
        const sent = data as { id?: string; threadId?: string };
        return { content: `Email sent via Gmail (id: ${sent.id || 'unknown'}).` };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Gmail send failed';
        return { content: msg, error: msg };
      }
    }));
  }

  if (allow('gcal_list_events')) {
    tools.push(connectorTool({
      name: 'gcal_list_events',
      readOnly: true,
      description: '[Google Workspace] List upcoming Google Calendar events.',
      parameters: {
        type: 'object',
        properties: {
          timeMin: { type: 'string', description: 'Optional ISO-8601 start timestamp (defaults to now)' },
          limit: { type: 'number', description: 'Max events (1-20)' },
        },
      },
    }, async (args): Promise<ToolResult> => {
      try {
        const timeMin = encodeURIComponent(String(args.timeMin || new Date().toISOString()));
        const maxResults = Math.min(20, Math.max(1, Number(args.limit) || 10));
        const { data } = await connectorFetchJson(
          `${CALENDAR_API}/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${timeMin}&maxResults=${maxResults}`,
          { headers: gHeaders(token) },
        );
        const items = ((data as { items?: Array<Record<string, unknown>> }).items || []).map(ev => ({
          id: ev.id,
          summary: ev.summary,
          start: ev.start,
          end: ev.end,
          htmlLink: ev.htmlLink,
        }));
        return {
          content: JSON.stringify(items, null, 2),
          sources: items.filter(e => typeof e.htmlLink === 'string').map(e => ({ url: String(e.htmlLink), title: String(e.summary || 'Calendar event') })),
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Calendar list failed';
        return { content: msg, error: msg };
      }
    }));
  }

  if (allow('gcal_create_event')) {
    tools.push(connectorTool({
      name: 'gcal_create_event',
      readOnly: false,
      description: '[Google Workspace] Create a Google Calendar event (requires user confirmation).',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Event title' },
          startIso: { type: 'string', description: 'ISO-8601 start dateTime' },
          endIso: { type: 'string', description: 'ISO-8601 end dateTime' },
          description: { type: 'string' },
          location: { type: 'string' },
        },
        required: ['summary', 'startIso', 'endIso'],
      },
    }, async (args): Promise<ToolResult> => {
      try {
        const { data } = await connectorFetchJson(`${CALENDAR_API}/calendars/primary/events`, {
          method: 'POST',
          headers: gHeaders(token, true),
          body: JSON.stringify({
            summary: String(args.summary || ''),
            description: args.description ? String(args.description) : undefined,
            location: args.location ? String(args.location) : undefined,
            start: { dateTime: String(args.startIso) },
            end: { dateTime: String(args.endIso) },
          }),
        });
        const ev = data as { id?: string; htmlLink?: string; summary?: string };
        return {
          content: `Created Calendar event "${ev.summary || args.summary}" (id: ${ev.id || 'unknown'}).`,
          ...(ev.htmlLink ? { sources: [{ url: ev.htmlLink, title: ev.summary || 'Calendar event' }] } : {}),
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Calendar event creation failed';
        return { content: msg, error: msg };
      }
    }));
  }

  return tools;
}
