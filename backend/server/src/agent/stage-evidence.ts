export interface StageToolResult {
  name: string;
  content: string;
  error?: string;
  originalCharacters: number;
}

/** Keep every stage represented and always serialize complete JSON. */
export function stageEvidence(stages: Array<{
  agent: { label: string }; ok: boolean; report?: unknown; error?: string;
  sources: unknown[]; toolResults?: StageToolResult[]; omittedToolResults?: number;
}>, maxCharacters = 24_000): string {
  if (!stages.length) return '[]';
  const perStage = Math.floor((maxCharacters - stages.length - 2) / stages.length);
  return JSON.stringify(stages.map(stage => {
    const report = stage.report && typeof stage.report === 'object' ? stage.report : {};
    const record = { ...report, role: stage.agent.label, completed: stage.ok,
      ...(stage.error ? { failure: stage.error } : {}), retrievedSources: stage.sources,
      toolResults: stage.toolResults || [], omittedToolResults: stage.omittedToolResults || 0 };
    const originalCharacters = JSON.stringify(record).length;
    if (originalCharacters <= perStage) return record;
    const compact = (value: unknown, textLimit: number, items: number): unknown => {
      if (typeof value === 'string') return value.length <= textLimit ? value : /^https?:\/\//i.test(value) ? '[source URL omitted for length]' : `${value.slice(0, textLimit)} [truncated; ${value.length} characters originally]`;
      if (Array.isArray(value)) return value.slice(0, items).map(item => compact(item, textLimit, items));
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, compact(item, textLimit, items)]));
      return value;
    };
    for (let step = 0; step < 8; step++) {
      const bounded = { ...compact(record, Math.max(32, 1500 >> step), Math.max(1, 12 >> step)) as typeof record,
        role: stage.agent.label, completed: stage.ok, detailsTruncated: true, originalCharacters,
        truncationNotice: 'Text/list entries omitted. Omitted details were not verified.' };
      if (JSON.stringify(bounded).length <= perStage) return bounded;
    }
    const minimal = { role: stage.agent.label, completed: stage.ok, detailsTruncated: true, originalCharacters,
      failure: stage.error?.slice(0, 160),
      toolResults: (stage.toolResults || []).slice(-1).map(result => ({ name: result.name, content: result.content.slice(0, 160), originalCharacters: result.originalCharacters })),
      truncationNotice: 'Most stage details omitted for length; recover missing evidence before relying on it.' };
    if (JSON.stringify(minimal).length > perStage) throw new Error('Evidence budget is too small to represent every stage safely');
    return minimal;
  }));
}
