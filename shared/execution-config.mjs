import { normalizeToolGroups } from './integrations.mjs';

export const EXECUTION_METADATA_KEY = 'void_execution_v1';
const MODEL_ID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export const ROLE_KINDS = ['researcher', 'analyst', 'fact_checker', 'answer_writer', 'custom'];
export const EXECUTION_MODES = ['single', 'sequential', 'swarm'];
export const QUOTA_MODES = ['smart_save', 'full_team'];

export const SWARM_PRESETS = [
  {
    id: 'research_swarm',
    name: 'Research & Verification Swarm',
    description: 'Parallel web/MCP research + independent verification + final synthesis.',
    executionMode: 'swarm',
    maxParallelWorkers: 3,
    roles: [
      { id: 'swarm-researcher', name: 'Lead Researcher', kind: 'researcher', instruction: 'Gather primary sources, technical references, and external MCP/connector evidence.', toolGroups: ['web', 'mcp', 'connectors'] },
      { id: 'swarm-verifier', name: 'Fact Verifier', kind: 'fact_checker', instruction: 'Verify dates, citations, metrics, and calculations independently before final delivery.', toolGroups: ['web', 'code'] },
      { id: 'swarm-writer', name: 'Synthesizer', kind: 'answer_writer', instruction: 'Synthesize verified swarm findings into a concise, structured final response.', toolGroups: ['files', 'memory'] },
    ],
  },
  {
    id: 'engineering_swarm',
    name: 'Engineering & Integrations Swarm',
    description: 'Combines repo/connector inspection, data analysis, and sandboxed code execution.',
    executionMode: 'swarm',
    maxParallelWorkers: 3,
    roles: [
      { id: 'swarm-context', name: 'Integrations Scout', kind: 'researcher', instruction: 'Inspect connected GitHub repos, Notion docs, Slack threads, and MCP servers for context.', toolGroups: ['mcp', 'connectors', 'web'] },
      { id: 'swarm-analyst', name: 'Code & Data Analyst', kind: 'analyst', instruction: 'Run calculations or sandbox verification and evaluate architectural tradeoffs.', toolGroups: ['code', 'files'] },
      { id: 'swarm-writer', name: 'Engineering Lead', kind: 'answer_writer', instruction: 'Deliver actionable technical recommendations grounded in verified tool outputs.', toolGroups: ['files', 'memory', 'connectors', 'mcp'] },
    ],
  },
  {
    id: 'executive_swarm',
    name: 'Executive Brief & Deck Swarm',
    description: 'Multi-angle analysis, quantitative check, and structured document/deck synthesis.',
    executionMode: 'swarm',
    maxParallelWorkers: 3,
    roles: [
      { id: 'swarm-researcher', name: 'Market Researcher', kind: 'researcher', instruction: 'Collect current market facts, figures, and credible references.', toolGroups: ['web', 'mcp', 'connectors'] },
      { id: 'swarm-analyst', name: 'Quantitative Analyst', kind: 'analyst', instruction: 'Analyze numbers, trends, and comparative metrics using sandbox code or data tools.', toolGroups: ['code', 'files'] },
      { id: 'swarm-verifier', name: 'Risk Reviewer', kind: 'fact_checker', instruction: 'Audit claims, missing caveats, and numeric consistency across worker findings.', toolGroups: ['web', 'code'] },
      { id: 'swarm-writer', name: 'Executive Writer', kind: 'answer_writer', instruction: 'Produce the final executive brief, chart, presentation, or document.', toolGroups: ['files', 'memory'] },
    ],
  },
];

export function defaultExecutionConfig(primaryModelId = null) {
  return { version: 1, primaryModelId, roles: [], fallbackModelIds: [], executionMode: 'sequential', maxParallelWorkers: 3, quotaMode: 'smart_save' };
}

// A device preference selects the coordinator, without discarding its team.
export function executionWithPrimary(config, primaryModelId) {
  return config ? { ...config, primaryModelId, fallbackModelIds: config.fallbackModelIds.filter(id => id !== primaryModelId) } : undefined;
}

export function suggestedRoleModel(config, eligibleIds) {
  const usage = new Map(eligibleIds.map(id => [id, 0]));
  for (const id of [config.primaryModelId, ...config.roles.map(role => role.modelId)]) {
    if (usage.has(id)) usage.set(id, usage.get(id) + 1);
  }
  return [...eligibleIds].sort((a, b) => usage.get(a) - usage.get(b))[0] || config.primaryModelId;
}

export function parseExecutionConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid execution settings.');
  if (value.version !== 1 || !(value.primaryModelId === null || typeof value.primaryModelId === 'string' && MODEL_ID.test(value.primaryModelId))) throw new Error('Choose a primary model.');
  if (!Array.isArray(value.roles) || value.roles.length > 6 || !Array.isArray(value.fallbackModelIds) || value.fallbackModelIds.length > 8) throw new Error('Use up to six roles and eight fallback models.');
  const executionMode = value.executionMode === undefined ? 'sequential'
    : EXECUTION_MODES.includes(value.executionMode) ? value.executionMode : null;
  if (!executionMode) throw new Error('Choose single, sequential, or swarm execution mode.');
  const quotaMode = value.quotaMode === undefined ? 'smart_save'
    : QUOTA_MODES.includes(value.quotaMode) ? value.quotaMode : null;
  if (!quotaMode) throw new Error('Choose smart_save or full_team quota mode.');
  const maxParallelWorkers = value.maxParallelWorkers === undefined ? 3
    : Number.isInteger(value.maxParallelWorkers) && value.maxParallelWorkers >= 1 && value.maxParallelWorkers <= 4 ? value.maxParallelWorkers : null;
  if (maxParallelWorkers === null) throw new Error('Parallel workers must be between 1 and 4.');

  const roles = value.roles.map(role => {
    if (!role || typeof role.id !== 'string' || !/^[a-z\d-]{1,64}$/i.test(role.id) || typeof role.name !== 'string' || !role.name.trim() || role.name.length > 60 || !ROLE_KINDS.includes(role.kind) || typeof role.modelId !== 'string' || !MODEL_ID.test(role.modelId) || typeof role.instruction !== 'string' || role.instruction.length > 600) throw new Error('Each role needs a name, connected model and valid instructions.');
    if (role.kind === 'custom' && !role.instruction.trim()) throw new Error('Describe what the custom role should do.');
    const toolGroups = normalizeToolGroups(role.toolGroups);
    return { id: role.id, name: role.name.trim(), kind: role.kind, modelId: role.modelId, instruction: role.instruction.trim(), ...(toolGroups ? { toolGroups } : {}) };
  });
  if (new Set(roles.map(role => role.id)).size !== roles.length || roles.filter(role => role.kind === 'answer_writer').length > 1) throw new Error('Use unique roles and one answer writer.');
  const fallbackModelIds = value.fallbackModelIds;
  if (fallbackModelIds.some(id => typeof id !== 'string' || !MODEL_ID.test(id)) || new Set(fallbackModelIds).size !== fallbackModelIds.length || fallbackModelIds.includes(value.primaryModelId)) throw new Error('Choose distinct fallback models after the primary model.');
  if (!value.primaryModelId && (roles.length || fallbackModelIds.length)) throw new Error('Choose a primary model first.');
  return {
    version: 1,
    primaryModelId: value.primaryModelId,
    executionMode,
    quotaMode,
    maxParallelWorkers,
    roles: [...roles.filter(role => role.kind !== 'answer_writer'), ...roles.filter(role => role.kind === 'answer_writer')],
    fallbackModelIds: [...fallbackModelIds],
  };
}

// Disabled or disconnected models are never revived by a saved assignment.
export function reconcileExecutionConfig(value, eligibleIds, preferredId = null) {
  const eligible = new Set(eligibleIds);
  let config;
  try { config = parseExecutionConfig(value); } catch { config = defaultExecutionConfig(); }
  const primaryModelId = eligible.has(config.primaryModelId) ? config.primaryModelId
    : eligible.has(preferredId) ? preferredId : eligibleIds[0] || null;
  return {
    ...config,
    primaryModelId,
    roles: config.roles.filter(role => eligible.has(role.modelId)),
    fallbackModelIds: config.fallbackModelIds.filter(id => eligible.has(id) && id !== primaryModelId),
  };
}
