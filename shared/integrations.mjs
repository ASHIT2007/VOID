export const MCP_TRANSPORTS = ['streamable_http', 'sse'];

export const CONNECTOR_IDS = [
  'github',
  'notion',
  'slack',
  'google_workspace',
];

export const TOOL_GROUPS = ['web', 'code', 'files', 'memory', 'mcp', 'connectors'];

export const CONNECTOR_CATALOG = {
  github: {
    id: 'github',
    name: 'GitHub',
    description: 'Search repositories, read files, inspect issues, and create scoped issues.',
    authLabel: 'Personal Access Token',
    tokenPlaceholder: 'github_pat_... or ghp_...',
    tokenHint: 'Use a fine-grained PAT with repository Contents / Issues scopes.',
    actions: [
      { id: 'github_search_repos', label: 'Search repositories & code', readOnly: true },
      { id: 'github_list_issues', label: 'List repository issues', readOnly: true },
      { id: 'github_read_file', label: 'Read file content from repository', readOnly: true },
      { id: 'github_create_issue', label: 'Create issue (requires confirmation)', readOnly: false },
    ],
  },
  notion: {
    id: 'notion',
    name: 'Notion',
    description: 'Search pages and databases, read Notion content, and create pages.',
    authLabel: 'Internal Integration Secret',
    tokenPlaceholder: 'ntn_... or secret_...',
    tokenHint: 'Share target pages or databases with your Notion integration.',
    actions: [
      { id: 'notion_search', label: 'Search Notion pages & databases', readOnly: true },
      { id: 'notion_read_page', label: 'Read page blocks & text', readOnly: true },
      { id: 'notion_create_page', label: 'Create Notion page (requires confirmation)', readOnly: false },
    ],
  },
  slack: {
    id: 'slack',
    name: 'Slack',
    description: 'List channels, read recent channel messages, and post messages.',
    authLabel: 'Bot User OAuth Token',
    tokenPlaceholder: 'xoxb-...',
    tokenHint: 'Requires channels:read, channels:history, and chat:write scopes.',
    actions: [
      { id: 'slack_list_channels', label: 'List workspace channels', readOnly: true },
      { id: 'slack_read_messages', label: 'Read channel history', readOnly: true },
      { id: 'slack_post_message', label: 'Post message (requires confirmation)', readOnly: false },
    ],
  },
  google_workspace: {
    id: 'google_workspace',
    name: 'Google Workspace',
    description: 'Search Google Drive files, read & send Gmail messages, and list or create Calendar events.',
    authLabel: 'Google OAuth Access Token',
    tokenPlaceholder: 'ya29....',
    tokenHint: 'Provide a Google OAuth 2.0 access token with Drive, Gmail, and/or Calendar scopes.',
    actions: [
      { id: 'gdrive_search_files', label: 'Search Google Drive files', readOnly: true },
      { id: 'gmail_list_messages', label: 'List & search Gmail messages', readOnly: true },
      { id: 'gmail_send_message', label: 'Send Gmail email (requires confirmation)', readOnly: false },
      { id: 'gcal_list_events', label: 'List Google Calendar events', readOnly: true },
      { id: 'gcal_create_event', label: 'Create Calendar event (requires confirmation)', readOnly: false },
    ],
  },
};

export function slugifyIdentifier(value, maxLen = 20) {
  const cleaned = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (cleaned || 'server').slice(0, maxLen).replace(/_+$/g, '') || 'server';
}

/** OpenAI/Groq-safe tool name strictly <= 64 chars: mcp__<serverSlug>__<toolSlug> */
export function mcpToolName(serverNameOrId, toolName, collisionSuffix = '') {
  const suffix = collisionSuffix ? `_${slugifyIdentifier(collisionSuffix, 6)}` : '';
  const serverPart = slugifyIdentifier(serverNameOrId, 18);
  const availForTool = Math.max(8, 64 - 5 - serverPart.length - suffix.length - 2);
  const toolPart = slugifyIdentifier(toolName, availForTool);
  return `mcp__${serverPart}__${toolPart}${suffix}`.slice(0, 64);
}

export function normalizeToolGroups(value) {
  if (!Array.isArray(value)) return undefined;
  const valid = [...new Set(value.filter(item => typeof item === 'string' && TOOL_GROUPS.includes(item)))];
  return valid.length ? valid : undefined;
}
