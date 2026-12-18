import { describe, expect, it } from 'vitest';
import {
  AUTOMATIC_CLIENT_TOOLS,
  mergeClientToolApproval,
  updateApprovalState,
} from '../components/ChatApprovalCard';

describe('inline chat client-tool approvals', () => {
  it('captures interactive approval events like external_action_approve and code_execution', () => {
    const ext = mergeClientToolApproval([], {
      type: 'client_tool',
      requestId: 'req-1',
      name: 'external_action_approve',
      args: { source: 'github', toolName: 'github_create_issue', args: { owner: 'a', repo: 'b' } },
      expiresAt: 9_999_999_999_999,
    });
    expect(ext).toHaveLength(1);
    expect(ext[0].status).toBe('pending');
    expect(ext[0].name).toBe('external_action_approve');

    const deduped = mergeClientToolApproval(ext, {
      type: 'client_tool',
      requestId: 'req-1',
      name: 'external_action_approve',
      args: {},
    });
    expect(deduped).toHaveLength(1);
  });

  it('skips automatic device tools that run silently without approval', () => {
    for (const toolName of AUTOMATIC_CLIENT_TOOLS) {
      const next = mergeClientToolApproval([], {
        type: 'client_tool',
        requestId: `req-${toolName}`,
        name: toolName,
        args: { title: 'x' },
      });
      expect(next).toEqual([]);
    }
  });

  it('transitions pending inline approvals across busy, approved, declined, and error states', () => {
    const initial = mergeClientToolApproval([], {
      type: 'client_tool',
      requestId: 'req-2',
      name: 'code_execution',
      args: { language: 'python', code: 'print(1)' },
    });
    const busy = updateApprovalState(initial, 'req-2', 'busy');
    expect(busy?.[0].status).toBe('busy');

    const approved = updateApprovalState(busy, 'req-2', 'approved');
    expect(approved?.[0].status).toBe('approved');

    const errored = updateApprovalState(initial, 'req-2', 'error', 'Permission denied');
    expect(errored?.[0].status).toBe('error');
    expect(errored?.[0].error).toBe('Permission denied');
  });
});
