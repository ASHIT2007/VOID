import { browserTool } from './browser-workspace.js';
export function registerMemoryTools(): void {
  browserTool('memory_set', 'Store or update a memory by its exact key locally on this device and account only while memory is on. Names must be non-empty and at most 120 characters; values at most 10000 characters; tags at most 300 characters. Cloud memory sync is disabled. Explain the proposed memory and get device workspace approval.', {
    key: { type: 'string' }, value: { type: 'string' }, tags: { type: 'string' }
  }, ['key', 'value']);
  browserTool('memory_get', 'Read matching saved memories while memory is on. Use key for an exact memory name or query for a text search across names, values and tags. Reads run directly; returned matches are sent to the connected model. Storage is local to this account and device; cloud sync is disabled.', { key: { type: 'string' }, query: { type: 'string' } });
  browserTool('memory_list', 'Audit saved local memory entries for this device and account and their enabled state. When memory is off, only the enabled state and count are returned to the model. Cloud sync is disabled.', {});
  browserTool('memory_delete', 'Delete one local memory entry after explicit user approval.', { key: { type: 'string' } }, ['key']);
}
