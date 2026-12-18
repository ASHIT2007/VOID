import { describe, expect, it } from 'vitest';
import {
  formatMinimalThinkingText,
  visibleProgressLogs,
  visibleThinkingText,
} from '../components/ChatInterface.helpers';

describe('thinking dropdown minimal text distillation', () => {
  it('condenses long noisy monologue with policy/tool confusion and glued periods into clean minimal points', () => {
    const rawWallOfText = `<think>
The user asks: "What changed in Next.js 16 caching?" However, the policy says we must follow strict grounding rules. According to the execution policy, current framework versions require verified documentation. The tool list includes mcp__brave_search__brave_web_search and mcp__fetch__fetch. There's no generic web_search.We should inspect what tools are declared. Let's attempt to call mcp__brave_search__brave_web_search with a focused query. Maybe the environment expects JSON parameters. Possibly we need to use mcp__fetch__fetch afterwards.<function=web_search>{"query":"Next.js 16 caching"}</function>
Let's check the official Next.js 16 caching defaults and opt-in directives. Let's also compare fetch caching and dynamic route behavior against Next.js 15. Let's check the official Next.js 16 caching defaults and opt-in directives again to be sure.
</think>`;

    const result = formatMinimalThinkingText(rawWallOfText);
    expect(result).not.toBeNull();
    const lines = result!.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(result!.length).toBeLessThan(240);

    expect(result).not.toMatch(/policy|tool list|instruction|mcp__|web_search|attempt to call|environment expects|possibly we need|the user asks|<think>|<\/think>|<function=/i);
    expect(result).toContain('Next.js 16 caching defaults');
    expect(result).toContain('Next.js 15');
  });

  it('normalizes glued sentence boundaries without breaking URLs, filenames, versions, or abbreviations', () => {
    const raw =
      'Check https://react.dev/reference/react/useActionState and Report.PDF for v19.2 updates.We should verify e.g. U.S. pricing at $19.99.';

    const result = formatMinimalThinkingText(raw);
    expect(result).toBe(
      [
        '• Check https://react.dev/reference/react/useActionState and Report.PDF for v19.2 updates.',
        '• We should verify e.g. U.S. pricing at $19.99.',
      ].join('\n'),
    );
  });

  it('preserves clean concise thinking text intact without mangling', () => {
    const singleLine = 'Verifying the quadratic formula roots for complex solutions.';
    expect(formatMinimalThinkingText(singleLine)).toBe(singleLine);

    const multiPoint = 'Compare HTTP/2 multiplexing vs HTTP/3 QUIC. Highlight latency on lossy networks.';
    expect(formatMinimalThinkingText(multiPoint)).toBe(
      '• Compare HTTP/2 multiplexing vs HTTP/3 QUIC.\n• Highlight latency on lossy networks.',
    );
  });

  it('caps distilled points at 3 and trims an overly long single sentence cleanly at a word boundary', () => {
    const fourPoints = [
      'Check the primary API contract.',
      'Compare response status codes.',
      'Review retry backoff defaults.',
      'Summarize edge-case timeouts.',
    ].join(' ');
    const capped = formatMinimalThinkingText(fourPoints);
    expect(capped).not.toBeNull();
    expect(capped!.split('\n')).toHaveLength(3);
    expect(capped).not.toContain('Summarize edge-case timeouts');

    const hugeSingleSentence =
      'Analyzing the complete multi-region database replication strategy across primary and read-replica clusters while accounting for eventual consistency windows, conflict resolution via vector clocks, automatic failover thresholds, and cross-zone latency under peak write throughput.';
    const trimmed = formatMinimalThinkingText(hugeSingleSentence);
    expect(trimmed).not.toBeNull();
    expect(trimmed!.length).toBeLessThanOrEqual(215);
    expect(trimmed!.endsWith('…')).toBe(true);
    expect(trimmed).not.toContain('throughp…');
  });

  it('renders meaningful search/read trace lines alongside thoughts and falls back to traces when thinking is pure noise', () => {
    const combined = formatMinimalThinkingText(
      'Checking Next.js 16 release notes.',
      ['Searched: Next.js 16 release notes', 'Reading: nextjs.org/blog', 'Searched: Next.js 16 release notes', 'Checking Next.js 16 release notes'],
    );
    expect(combined).toBe(
      [
        'Checking Next.js 16 release notes.',
        '- Searched: Next.js 16 release notes',
        '- Reading: nextjs.org/blog',
      ].join('\n'),
    );

    const noiseOnly =
      'The user just says "hi". The instruction: respond briefly. According to the search policy, no search is needed. The tool list does not include web_search.There\'s no generic web_search.Let\'s attempt to call mcp__search__run.';
    expect(formatMinimalThinkingText(noiseOnly)).toBeNull();

    const fallback = formatMinimalThinkingText(noiseOnly, [
      'Searching the web · Artemis III',
      'Reading: nasa.gov/artemis',
      'Reviewing sources',
      'Extra fourth trace line',
    ]);
    expect(fallback).toBe(
      [
        '- Searching the web · Artemis III',
        '- Reading: nasa.gov/artemis',
        '- Reviewing sources',
      ].join('\n'),
    );
  });

  it('keeps existing visibleThinkingText and visibleProgressLogs behavior backwards-compatible', () => {
    expect(
      visibleThinkingText('Checking docs.\nRouting via fallback model.\nComparing outputs.'),
    ).toBe('Checking docs.\nComparing outputs.');

    const logs = visibleProgressLogs([
      { action: 'Orchestrating specialist agent', kind: 'status', state: 'active' },
      { action: 'Searching the web', query: 'Next.js 16', kind: 'task', state: 'active' },
    ]);
    expect(logs).toEqual([
      { action: 'Reviewing the request', query: '', kind: 'status', state: 'active' },
      { action: 'Searching the web', query: 'Next.js 16', kind: 'task', state: 'active' },
    ]);
  });
});
