import type { ToolGroup } from './integrations.mjs';

export type ExecutionMode = 'single' | 'sequential' | 'swarm';
export type QuotaMode = 'smart_save' | 'full_team';
export type ExecutionRole = {
  id: string;
  name: string;
  kind: 'researcher' | 'analyst' | 'fact_checker' | 'answer_writer' | 'custom';
  modelId: string;
  instruction: string;
  toolGroups?: ToolGroup[];
};
export type ExecutionConfig = {
  version: 1;
  primaryModelId: string | null;
  roles: ExecutionRole[];
  fallbackModelIds: string[];
  executionMode?: ExecutionMode;
  quotaMode?: QuotaMode;
  maxParallelWorkers?: number;
};

export interface SwarmPreset {
  id: string;
  name: string;
  description: string;
  executionMode: 'swarm';
  maxParallelWorkers: number;
  roles: Array<Omit<ExecutionRole, 'modelId'>>;
}

export const EXECUTION_METADATA_KEY: string;
export const ROLE_KINDS: ExecutionRole['kind'][];
export const EXECUTION_MODES: ExecutionMode[];
export const QUOTA_MODES: QuotaMode[];
export const SWARM_PRESETS: SwarmPreset[];
export function defaultExecutionConfig(primaryModelId?: string | null): ExecutionConfig;
export function executionWithPrimary(config: ExecutionConfig | undefined, primaryModelId: string): ExecutionConfig | undefined;
export function suggestedRoleModel(config: ExecutionConfig, eligibleIds: string[]): string | null;
export function parseExecutionConfig(value: unknown): ExecutionConfig;
export function reconcileExecutionConfig(value: unknown, eligibleIds: string[], preferredId?: string | null): ExecutionConfig;
