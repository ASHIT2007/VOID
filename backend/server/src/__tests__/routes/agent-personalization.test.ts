import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
const state = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('../../agent/effort-turn.js', () => ({ runEffortTurn: state.run }));
import { agentRouter } from '../../routes/agent.js';
let server: Server, base = '';
beforeAll(async () => {
  const app = express(); app.use(express.json({ limit: '1mb' })); app.use('/api/agent', agentRouter); server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.on('listening', resolve)); base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
beforeEach(() => { state.run.mockReset().mockImplementation(async options => options.onEvent({ type: 'done', fullText: 'Complete.' })); });
async function post(extra = {}) { return fetch(`${base}/api/agent/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'Explain recursion.', ...extra }) }); }
describe('personalization at the internal agent boundary', () => {
  it('retains saved preferences alongside task, history and artifact contracts', async () => {
    const response = await post({ personalizationInstructions: 'USER PERSONALIZATION\nUse the tutor persona.\nEND USER PERSONALIZATION', artifactInstructions: 'Return valid Markdown.', conversationContext: 'Previous question.' }); await response.text();
    expect(response.status).toBe(200); const options = state.run.mock.calls[0][0];
    expect(options.systemContext).toContain('tutor persona'); expect(options.systemContext).toContain('Previous question'); expect(options.systemContext).toContain('Return valid Markdown'); expect(options.message).toBe('Explain recursion.');
  });
  it('does not add personalization to an uncustomized request', async () => {
    await (await post()).text(); expect(state.run.mock.calls[0][0].systemContext).not.toMatch(/USER PERSONALIZATION|undefined/);
  });
  it('rejects oversized instruction context before executing the agent', async () => {
    const response = await post({ personalizationInstructions: 'x'.repeat(40001) }); expect(response.status).toBe(400); expect(state.run).not.toHaveBeenCalled();
  });
  it('accepts reasoningEffort="max" and rejects unsupported reasoningEffort values', async () => {
    const maxResponse = await post({ reasoningEffort: 'max' });
    await maxResponse.text();
    expect(maxResponse.status).toBe(200);
    expect(state.run.mock.calls[0][0].reasoningEffort).toBe('max');

    state.run.mockClear();
    const invalidResponse = await post({ reasoningEffort: 'ultra' });
    expect(invalidResponse.status).toBe(400);
    expect(state.run).not.toHaveBeenCalled();
  });
});
