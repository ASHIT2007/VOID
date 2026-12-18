import { progressTarget } from '@void/shared/task-progress.mjs';

export type ProgressLog = { action: string; query: string; kind?: string; state?: string; agentId?: string; role?: string; roleLabel?: string; uiName?: string; modelId?: string; fromModel?: string; toModel?: string };
export type ProgressActivityKind = 'routing' | 'orchestrating' | 'search' | 'thinking' | 'writing' | 'image';
export type ProgressActivity = { kind: ProgressActivityKind; key: string; model?: string; brand?: string };

const roleNames: Record<string, string> = { primary: 'Primary', researcher: 'Researcher', analyst: 'Analyst', fact_checker: 'Fact checker', answer_writer: 'Answer writer', custom: 'Custom role', general: 'Primary' };
const roleTasks: Record<string, string> = { primary: 'Coordinating the request', researcher: 'Researching', analyst: 'Analysing', fact_checker: 'Checking facts', answer_writer: 'Writing your answer', custom: 'Working on the assigned task', general: 'Reviewing your request' };

export function progressLogForEvent(event: Record<string, unknown>): ProgressLog {
  if (event.type === 'media_status') {
    return { action: String(event.label || 'Checking images'), query: progressTarget(event.reason || '', 240), kind: 'media', state: String(event.status || 'active') };
  }
  const identity = { agentId: typeof event.agentId === 'string' ? event.agentId : undefined,
    role: typeof event.role === 'string' ? event.role : undefined,
    roleLabel: typeof event.roleLabel === 'string' ? progressTarget(event.roleLabel, 60) : undefined,
    uiName: typeof event.uiName === 'string' ? progressTarget(event.uiName, 100) : undefined,
    modelId: typeof event.modelId === 'string' ? event.modelId : undefined };
  if (event.type === 'model_route') return { ...identity, action: progressTarget(event.message, 340), query: '', kind: 'routing', state: String(event.state || 'active'),
    fromModel: typeof event.fromModel === 'string' ? event.fromModel : undefined, toModel: typeof event.toModel === 'string' ? event.toModel : undefined };
  const named = Boolean(identity.roleLabel || identity.role);
  const roleName = identity.roleLabel || roleNames[identity.role || ''] || 'Primary';
  const actor = `${roleName}${identity.uiName ? ` (${identity.uiName})` : ''}`;
  const task = event.type === 'model_runtime' ? roleTasks[identity.role || 'general'] || 'Working on the assigned task'
    : event.type === 'agent_result' ? event.status === 'failed' ? 'Could not complete the task' : event.status === 'partial' ? 'Completed with limitations' : 'Task completed'
    : String(event.operation || event.action || event.label || 'Reviewing your request');
  const state = event.type === 'agent_result' ? event.status === 'failed' ? 'failed' : 'completed' : String(event.state || (event.type === 'agent_status' && ['completed', 'failed'].includes(String(event.status)) ? event.status : 'active'));
  if (named) return { ...identity, action: `${actor}: ${task}`, query: progressTarget(event.query || event.target), kind: 'execution', state };
  return { ...identity, action: String(event.operation || event.action || event.label || 'Reviewing your request'),
    query: progressTarget(event.query || event.target), kind: String(event.kind || (event.operation || event.action ? 'task' : 'agent')),
    state: String(event.state || (event.type === 'agent_status' && ['completed', 'failed'].includes(String(event.status)) ? event.status : 'active')) };
}

function preparationLabel(prompt: string): string {
  if (/\b(?:presentation|slides?|powerpoint|pptx?|deck)\b/i.test(prompt)) return 'Preparing your presentation';
  if (/\b(?:poster|infographic|design)\b/i.test(prompt)) return 'Planning your design';
  if (/\b(?:summarize|summary|summarise)\b/i.test(prompt)) return 'Preparing your summary';
  if (/\b(?:compare|comparison|versus)\b/i.test(prompt)) return 'Preparing your comparison';
  if (/\b(?:code|debug|program|function|script)\b/i.test(prompt)) return 'Reviewing your coding request';
  if (/\b(?:explain|how|why)\b/i.test(prompt)) return 'Preparing your explanation';
  return 'Reviewing your question';
}

export function progressLabel({ stage = 'thinking', prompt = '', logs = [], isGeneratingImage = false }: {
  stage?: string; prompt?: string; logs?: Partial<ProgressLog>[]; isGeneratingImage?: boolean;
}): string {
  if (isGeneratingImage || stage === 'painting') return 'Creating your image';
  const latest = activeProgressLogs(logs).at(-1)?.log;
  if (latest?.kind === 'routing') return displayProgressAction(latest);
  if (latest?.kind === 'execution') return `${displayProgressAction(latest)}${latest.query ? ` · ${progressTarget(latest.query)}` : ''}`;
  if (latest?.kind === 'media') return displayProgressAction(latest) || 'Checking images';
  if (stage === 'generating') return /\b(?:presentation|slides?|powerpoint|pptx?|deck)\b/i.test(prompt) ? 'Building your presentation'
    : /\b(?:chart|graph|plot)\b/i.test(prompt) ? 'Building your chart' : 'Writing your answer';
  if (!latest) return preparationLabel(prompt);
  const action = progressTarget(displayProgressAction(latest), 140);
  const target = progressTarget(latest.query);
  if (/^reviewing (?:your |the )?request$/i.test(action)) return preparationLabel(prompt);
  if (/^using tool$/i.test(action)) return 'Processing the next step';
  if (!target) return action;
  if (/^Searching the (?:web|news)$/.test(action)) return `${action} for “${target}”`;
  if (action === 'Finding images') return `Finding images of “${target}”`;
  if (action === 'Reading a source') return `Reading ${target}`;
  if (action === 'Calculating') return `Calculating ${target}`;
  if (action === 'Reading a file') return `Reading ${target}`;
  if (action === 'Writing a file') return `Writing ${target}`;
  return `${action}: ${target}`;
}

// Labels and icons share one selection so finished roles and media cannot keep animating.
function activeProgressLogs(logs: Partial<ProgressLog>[]): { log: Partial<ProgressLog>; index: number }[] {
  const terminalStates = ['completed', 'omitted', 'failed'];
  const lastFinished = new Map<string, number>();
  logs.forEach((log, index) => { if (log.agentId && terminalStates.includes(log.state || '')) lastFinished.set(log.agentId, index); });
  const mediaFinishedAt = logs.map(log => log.kind === 'media' && terminalStates.includes(log.state || '')).lastIndexOf(true);
  return logs.map((log, index) => ({ log, index })).filter(({ log, index }) => log.action
    && !terminalStates.includes(log.state || '')
    && (log.kind !== 'media' || index > mediaFinishedAt)
    && (log.kind === 'routing' && log.state === 'exhausted' || !log.agentId || index > (lastFinished.get(log.agentId) ?? -1)));
}

// Display-only summaries: keep the complete execution records in message storage.
const managedModel = /^VOID managed(?: backup)?(?:\s*\(([^)]+)\))?$/i;
const uuidModel = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

function displayModel(value = '', modelId = ''): string {
  const readable = (name: string) => Boolean(name.trim()) && !managedModel.test(name.trim()) && !uuidModel.test(name.trim());
  const managedDetail = value.trim().match(managedModel)?.[1] || '';
  return readable(value) ? value.trim() : readable(modelId) ? modelId.trim() : readable(managedDetail) ? managedDetail.trim() : '';
}

function compactModel(value = '', modelId = ''): string {
  const name = displayModel(value, modelId).replace(/^.*\//, '').replace(/^gpt-oss-(\d+)b$/i, 'GPT-OSS $1B');
  return progressTarget(name, 26);
}

function displayProgressAction(log: Partial<ProgressLog>): string {
  const model = displayModel(log.uiName || '', log.modelId || '');
  const replacement = (name: string) => log.kind === 'routing' && name.toLowerCase() === log.toModel?.toLowerCase()
    ? displayModel(log.toModel) : model;
  return (log.action || '').replace(/\s*\((VOID managed(?: backup)?(?:\s*\([^)]+\))?|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})\)/gi, (_match, name: string) => (replacement(name) || displayModel(name)) ? ` (${replacement(name) || displayModel(name)})` : '')
    .replace(/\bVOID managed(?: backup)?(?:\s*\([^)]+\))?|\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi, name => replacement(name) || displayModel(name) || 'another model')
    .replace(/\bCoordinating\b/gi, 'Orchestrating').replace(/\bCombining findings\b/gi, 'Synthesizing');
}

function taskAction(log: Partial<ProgressLog>): string {
  const actor = log.roleLabel || roleNames[log.role || ''];
  return actor && log.action?.startsWith(actor)
    ? log.action.slice(actor.length).replace(/^\s*\(.*\):\s*|^:\s*/, '')
    : (log.action || '').replace(/^.*?:\s*/, '');
}

function modelBrand(name: string): string | undefined {
  if (/\b(?:openai|gpt(?![a-z])|o[134](?![a-z0-9]))/i.test(name)) return 'openai';
  if (/\b(?:anthropic|claude)/i.test(name)) return 'anthropic';
  if (/\b(?:google|gemini|gemma)/i.test(name)) return 'google';
  if (/\b(?:qwen|qwq)/i.test(name)) return 'qwen';
  if (/\bdeepseek/i.test(name)) return 'deepseek';
  if (/\b(?:meta|llama)/i.test(name)) return 'meta';
  if (/\b(?:mistral|mixtral|magistral|codestral)/i.test(name)) return 'mistral';
  if (/\b(?:nvidia|nemotron)/i.test(name)) return 'nvidia';
  if (/\bgroq/i.test(name)) return 'groq';
  if (/\bopenrouter/i.test(name)) return 'openrouter';
  if (/\bcerebras/i.test(name)) return 'cerebras';
  if (/\bsambanova/i.test(name)) return 'sambanova';
  if (/\bcloudflare/i.test(name)) return 'cloudflare';
  return undefined;
}

export function progressActivity(options: Parameters<typeof progressLabel>[0], labelOverride?: string): ProgressActivity {
  const { stage = 'thinking', logs = [], isGeneratingImage = false } = options;
  const active = activeProgressLogs(logs);
  const latest = active.at(-1)?.log;
  // Generic tool updates yield to answer streaming, matching progressLabel.
  const current = isGeneratingImage || stage === 'painting' || stage === 'generating' && !['routing', 'execution', 'media'].includes(latest?.kind || '') ? undefined : latest;
  const action = current ? taskAction(current) : labelOverride?.trim() || progressLabel(options);
  let kind: ProgressActivityKind = 'thinking';
  if (isGeneratingImage || stage === 'painting' || current?.kind === 'media') kind = 'image';
  else if (current?.kind === 'routing' || /^(?:Checking connected models(?: and routing)?|Routing(?: your request| to\b| across\b)|Rerouting\b)/i.test(action)) kind = 'routing';
  else if (/^(?:Searching the (?:web|news)\b|Reviewing (?:search results|news sources|source content)\b|Reading (?:a source|sources)\b|Reviewing sources\b)/i.test(action)) kind = 'search';
  else if (current?.role === 'answer_writer' || /^(?:Writing\b|Building your (?:presentation|chart)\b|Creating your (?:Word document|presentation|spreadsheet|PDF)\b|Synthesizing\b|Combining findings\b)/i.test(action) || stage === 'generating' && !current) kind = 'writing';
  else if (current?.kind === 'execution' || /^(?:Coordinat|Orchestrat|Assigning\b|Working on the assigned task\b)/i.test(action)) kind = 'orchestrating';
  const actor = current?.agentId || current?.roleLabel || current?.role || '';
  const identity = current && [...active].reverse().find(({ log }) => (log.uiName || log.modelId)
    && (actor ? (log.agentId || log.roleLabel || log.role) === actor : log === current))?.log;
  const rawModel = current?.kind === 'routing' ? current.toModel || current.fromModel || identity?.uiName || current.uiName || '' : identity?.uiName || current?.uiName || '';
  const modelId = current?.kind === 'routing' && current.toModel ? '' : identity?.modelId || current?.modelId || '';
  const model = compactModel(rawModel, modelId) || undefined;
  const brand = modelBrand(`${displayModel(rawModel, modelId)} ${modelId}`);
  const key = [kind, actor, rawModel, modelId, current?.fromModel || '', current?.toModel || ''].join(':');
  return { kind, key, ...(model ? { model } : {}), ...(brand ? { brand } : {}) };
}

function compactTask(log: Partial<ProgressLog>): string {
  const action = taskAction(log);
  if (/limitations|partial/i.test(action)) return 'Limited result';
  if (log.state === 'failed') return 'Failed';
  if (log.state === 'completed') return ({ primary: 'Orchestrated', researcher: 'Researched', analyst: 'Analysed', fact_checker: 'Checked facts', answer_writer: 'Answered', custom: 'Finished' } as Record<string, string>)[log.role || ''] || 'Done';
  if (/preparing the task|reviewing your request/i.test(action)) return 'Preparing';
  if (/coordinat|orchestrat|assigning/i.test(action)) return 'Orchestrating';
  if (/analys/i.test(action)) return 'Analysing';
  if (/checking facts|fact.?check|verif/i.test(action)) return 'Checking facts';
  if (/reading a source|reviewing source/i.test(action)) return 'Reading sources';
  if (/^searching the web/i.test(action)) return 'Searching the web';
  if (/^searching the news/i.test(action)) return 'Searching the news';
  if (/research|searching the web|reviewing search|searching the news/i.test(action)) return 'Researching';
  if (/combining findings|synthesiz/i.test(action)) return 'Synthesizing';
  if (/writing your answer/i.test(action)) return 'Writing';
  if (/working on the assigned task/i.test(action)) return 'Working';
  return progressTarget(displayProgressAction({ ...log, action }), 32);
}

export function compactProgressLog(log: Partial<ProgressLog>): string {
  const action = log.action || '';
  const role = progressTarget(log.roleLabel || roleNames[log.role || ''] || action.match(/^([^(:]+)\s*(?:\(|:)/)?.[1]?.trim() || action.match(/^(.+?)\s+is unavailable/i)?.[1] || 'Model', 24);
  if (log.kind === 'routing') {
    const from = compactModel(log.fromModel || action.match(/\(([^)]+)\).*?unavailable/i)?.[1] || log.uiName || '', log.modelId);
    const rawTo = log.toModel || action.match(/routing to (.+?)(?:\.\s|\.$|$)/i)?.[1] || '';
    const to = compactModel(rawTo);
    const actor = `${role}${from ? ` · ${from}` : ''}`;
    if (to && log.state !== 'exhausted') return `${actor} unavailable → ${to}`;
    if (rawTo && log.state !== 'exhausted') return `${actor} unavailable · Routing`;
    const reason = /no routing models are configured/i.test(action) ? 'No backups'
      : /routing is disabled/i.test(action) ? 'Routing off'
      : /routing models/i.test(action) ? 'No working backups' : 'No models available';
    return `${actor} unavailable · ${reason}`;
  }
  if (log.kind === 'execution' || log.role || log.roleLabel) {
    const model = compactModel(log.uiName || action.match(/\(([^)]+)\):/)?.[1] || '', log.modelId);
    const from = compactModel(log.fromModel);
    const models = from && log.toModel && from !== model ? `${from} → ${model || compactModel(log.toModel)}` : model;
    return `${role}${models ? ` · ${models}` : ''} — ${compactTask(log)}`;
  }
  if (log.kind === 'media') {
    if (log.state === 'omitted') return 'Images skipped';
    if (log.state === 'failed') return 'Images unavailable';
    if (log.state === 'completed') return 'Images selected';
    return /verif|relevance/i.test(action) ? 'Checking images' : 'Finding images';
  }
  return `${progressTarget(displayProgressAction(log), 36)}${log.query ? ` · ${progressTarget(log.query, 28)}` : ''}`;
}

export function compactProgressLabel(options: Parameters<typeof progressLabel>[0]): string {
  const full = progressLabel(options);
  const latest = activeProgressLogs(options.logs || []).at(-1)?.log;
  const current = latest && full.startsWith(displayProgressAction(latest)) ? latest : undefined;
  if (current?.kind === 'routing' && current.state !== 'exhausted') {
    const route = compactProgressLog(current);
    return progressTarget(/\bRouting\b/.test(route) ? route : `Routing · ${route}`, 100);
  }
  return current ? compactProgressLog(current) : progressTarget(full, 72);
}

export function compactProgressTrace(logs: Partial<ProgressLog>[]): string[] {
  const rows = new Map<string, Partial<ProgressLog>>();
  for (const log of logs) {
    if (!log.action) continue;
    const actor = log.agentId || log.roleLabel || log.role;
    const key = actor ? `role:${actor}` : log.kind === 'routing' ? `route:${log.action}`
      : log.kind === 'media' ? 'media' : `task:${compactProgressLog(log)}`;
    const previous = rows.get(key);
    const defined = Object.fromEntries(Object.entries(log).filter(([, value]) => value !== undefined));
    const merged = { ...previous, ...defined };
    if (previous?.kind === 'routing' && log.kind === 'execution') {
      if (previous.state === 'exhausted' && log.state === 'failed') {
        merged.kind = 'routing'; merged.state = 'exhausted'; merged.action = previous.action;
      } else {
        merged.fromModel = previous.fromModel || previous.action?.match(/\(([^)]+)\).*?unavailable/i)?.[1];
        merged.toModel = previous.toModel || previous.action?.match(/routing to (.+?)(?:\.\s|\.$|$)/i)?.[1];
      }
    }
    rows.set(key, merged);
  }
  return [...rows.values()].map(compactProgressLog).filter((line, index, all) => all.indexOf(line) === index);
}
