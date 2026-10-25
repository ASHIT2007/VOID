import { describe, it, expect } from 'vitest';
import { stageEvidence } from '../../agent/stage-evidence.js';
import { createSession, addMessage, getMessages, getOwnedSession, pruneMessages, deleteSession } from '../../agent/agent-session.js';
import { acquireTurn } from '../../lib/turn-limits.js';
describe('orchestration boundaries', () => {
  it('keeps every role and failure in valid bounded JSON, including pathological large reports', () => {
    const stages = Array.from({ length: 7 }, (_, i) => ({ agent: { label: `Role ${i}` }, ok: i !== 5, error: i === 5 ? 'Provider unavailable' : undefined,
      report: { summary: 'evidence'.repeat(5000), findings: Array(24).fill('finding'.repeat(1000)), sources: [{ url: 'https://example.com/' + 'q'.repeat(5000) }] },
      sources: [], toolResults: [{ name: 'file_read', content: 'actual file content'.repeat(4000), originalCharacters: 76000 }] }));
    const serialized = stageEvidence(stages, 12000);
    expect(serialized.length).toBeLessThanOrEqual(12000);
    const packet = JSON.parse(serialized); expect(packet).toHaveLength(7);
    expect(packet.map((stage: any) => stage.role)).toEqual(stages.map(stage => stage.agent.label));
    expect(packet[5]).toMatchObject({ completed: false, failure: 'Provider unavailable', detailsTruncated: true });
    expect(serialized).not.toContain('https://example.com/qqqq');
    expect(packet[0].toolResults[0].content).toContain('actual file content');
  });
  it('pins the current request and its tool output while pruning complete older turns', () => {
    const session = createSession('prune-boundary', 'alice');
    addMessage(session.id, { role: 'system', content: 'policy' });
    addMessage(session.id, { role: 'user', content: 'old request '.repeat(500) });
    addMessage(session.id, { role: 'assistant', content: 'old answer '.repeat(500) });
    const current = { role: 'user' as const, content: 'Compare my actual file' }; addMessage(session.id, current);
    addMessage(session.id, { role: 'assistant', content: null, tool_calls: [{ id: 'call', type: 'function', function: { name: 'file_read', arguments: '{}' } }] });
    addMessage(session.id, { role: 'tool', tool_call_id: 'call', content: 'ACTUAL RESULT '.repeat(400) });
    pruneMessages(session.id, 100, 3);
    const messages = getMessages(session.id); expect(messages[0].role).toBe('system'); expect(messages[1]).toBe(current);
    expect(messages.at(-1)?.content).toContain('ACTUAL RESULT'); expect(messages).toHaveLength(4);
    expect(getOwnedSession(session.id, 'bob')).toBeUndefined(); expect(getOwnedSession(session.id, 'alice')).toBe(session);
    expect(() => createSession(session.id, 'bob')).toThrow('different account'); deleteSession(session.id);
  });
  it('limits simultaneous turns per account and serializes each conversation without leaking capacity', () => {
    const a = acquireTurn('alice', 'same')!; expect(acquireTurn('alice', 'same')).toBeNull();
    const b = acquireTurn('alice', 'second')!, c = acquireTurn('alice', 'third')!;
    expect(acquireTurn('alice', 'fourth')).toBeNull(); const other = acquireTurn('bob', 'same'); expect(other).toBeTypeOf('function');
    a(); a(); b(); c(); other!(); const again = acquireTurn('alice', 'same'); expect(again).toBeTypeOf('function'); again!();
  });
});
