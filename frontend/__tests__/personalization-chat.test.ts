import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { defaultPersonalization } from '@void/shared/personalization.mjs';
const state = vi.hoisted(() => ({ owner: 'owner-a', profiles: {} as Record<string, string>, failure: false, fetch: vi.fn(), owners: [] as string[] }));
vi.mock('@/lib/deployment-access', () => ({ requireDeploymentAccess: () => null }));
vi.mock('@/lib/ai/server', () => ({ authenticatedUser: async () => state.owner, loadByokContext: async (userId: string) => ({ userId, mode: 'AUTO', models: [{ id: 'model', enabled: true, capabilities: { text: true } }] }), serviceDb: () => ({ from: () => {
  let owner = ''; const query = { select: () => query, eq: (_key: string, value: string) => { owner = value; state.owners.push(value); return query; }, maybeSingle: async () => ({ data: { system_prompt: state.profiles[owner] || '' }, error: state.failure ? new Error('unavailable') : null }) }; return query;
} }) }));
vi.mock('@/lib/reliability', () => ({ fetchWithRetry: state.fetch, publicServiceError: () => 'Please retry.' }));
import { POST } from '@/app/api/chat/route';
async function send(extra = {}) {
  return await (await POST(new NextRequest('http://localhost/api/chat', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'Explain how recursion works.' }], systemPrompt: 'FORGED CLIENT INSTRUCTIONS', personalizationInstructions: 'FORGED CONTEXT', ...extra }) }))).text();
}
beforeEach(() => {
  state.owner = 'owner-a'; state.profiles = {}; state.failure = false; state.owners = []; state.fetch.mockReset();
  state.fetch.mockImplementation(async () => new Response('event: done\ndata: {"type":"done","fullText":"A useful explanation."}\n\n'));
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service');
});
afterEach(() => vi.unstubAllEnvs());
describe('saved personalization reaching the agent', () => {
  it('compiles the verified owner\'s persona and skill, ignoring forged client context', async () => {
    const config = defaultPersonalization(); config.persona = { name: 'Tutor', instructions: 'Explain with worked examples.' };
    config.skills = [{ id: 'study', name: 'Study method', description: 'For learning concepts', content: 'Use a tiny trace of the algorithm.', enabled: true, mode: 'relevant', source: 'SKILL.md' }];
    state.profiles['owner-a'] = JSON.stringify(config); await send({ userId: 'owner-b' });
    const forwarded = JSON.parse(String(state.fetch.mock.calls[0][1].body));
    expect(forwarded.personalizationInstructions).toContain('Tutor'); expect(forwarded.personalizationInstructions).toContain('tiny trace');
    expect(forwarded.personalizationInstructions).not.toContain('FORGED'); expect(state.owners).toEqual(['owner-a']); expect(forwarded.message).toBe('Explain how recursion works.');
  });
  it('loads preferences fresh after an account switch and never reuses another owner', async () => {
    state.profiles['owner-a'] = 'Use Spanish.'; state.profiles['owner-b'] = 'Use Hindi.'; await send(); state.owner = 'owner-b'; await send();
    expect(JSON.parse(state.fetch.mock.calls[0][1].body).personalizationInstructions).toContain('Spanish');
    const second = JSON.parse(state.fetch.mock.calls[1][1].body).personalizationInstructions; expect(second).toContain('Hindi'); expect(second).not.toContain('Spanish');
  });
  it('honors a paused setup and stops if saved instructions cannot be read', async () => {
    state.profiles['owner-a'] = JSON.stringify({ ...defaultPersonalization(), enabled: false, instructions: 'PRIVATE PAUSED' }); await send();
    expect(JSON.parse(state.fetch.mock.calls[0][1].body).personalizationInstructions).toBeUndefined();
    state.fetch.mockClear(); state.failure = true; expect(await send()).toContain('error'); expect(state.fetch).not.toHaveBeenCalled();
  });
});
