import type { ChatMessage } from '@void/shared/types.js';
import crypto from 'crypto';
import { estimateContentTokens } from '../lib/content.js';

// ── Types ───────────────────────────────────────────────────────────────

export interface PendingConfirmation {
  toolName: string;
  args: Record<string, unknown>;
  requestId: string;
}

export interface Source {
  index: number;
  url: string;
  title: string;
  snippet: string;
}

export interface AgentSession {
  id: string;
  ownerId?: string;
  messages: ChatMessage[];
  createdAt: number;
  lastActiveAt: number;
  pendingConfirmation: PendingConfirmation | null;
  sources: Source[];
}

// ── In-memory session store ─────────────────────────────────────────────
const sessionStore = new Map<string, AgentSession>();

/** Create a new agent session (or use a supplied ID). */
export function createSession(id?: string, ownerId?: string): AgentSession {
  const sessionId = id || crypto.randomUUID();
  if (sessionStore.has(sessionId) && sessionStore.get(sessionId)?.ownerId !== ownerId) throw new Error('Session belongs to a different account.');
  if (!sessionStore.has(sessionId)) {
    if (sessionStore.size >= 1000) cleanupStaleSessions(30 * 60 * 1000);
    if (sessionStore.size >= 1000 || [...sessionStore.values()].filter(session => session.ownerId === ownerId).length >= 100) throw new Error('Too many active conversation sessions. Wait before opening another conversation.');
  }
  const session: AgentSession = {
    id: sessionId,
    ownerId,
    messages: [],
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
    pendingConfirmation: null,
    sources: [],
  };
  sessionStore.set(sessionId, session);
  return session;
}

export function getOwnedSession(id: string, ownerId: string): AgentSession | undefined {
  const session = ownerId ? getSession(id) : undefined;
  return session?.ownerId === ownerId ? session : undefined;
}

/** Retrieve a session (returns undefined if not found). */
export function getSession(id: string): AgentSession | undefined {
  const session = sessionStore.get(id);
  if (session) {
    session.lastActiveAt = Date.now();
  }
  return session;
}

/** Release transient extraction sessions immediately after their result is saved. */
export function deleteSession(id: string): void {
  sessionStore.delete(id);
}

/** Append a message to the session history. */
export function addMessage(id: string, message: ChatMessage): void {
  const session = getSession(id);
  if (session) {
    session.messages.push(message);
    session.lastActiveAt = Date.now();
  }
}

/** Return all messages for a session. */
export function getMessages(id: string): ChatMessage[] {
  const session = getSession(id);
  return session ? session.messages : [];
}

/** Set a pending confirmation (pauses the agent loop). */
export function setConfirmation(id: string, confirmation: PendingConfirmation): void {
  const session = getSession(id);
  if (session) {
    session.pendingConfirmation = confirmation;
    session.lastActiveAt = Date.now();
  }
}

/** Clear the pending confirmation. */
export function clearConfirmation(id: string): void {
  const session = getSession(id);
  if (session) {
    session.pendingConfirmation = null;
    session.lastActiveAt = Date.now();
  }
}

/** Track a retrieved source for citation verification. */
export function addSource(id: string, source: Source): void {
  const session = getSession(id);
  if (session) {
    session.sources.push(source);
    session.lastActiveAt = Date.now();
  }
}

/** Return all sources for a session. */
export function getSources(id: string): Source[] {
  const session = getSession(id);
  return session ? session.sources : [];
}

/**
 * Prune older messages to stay within a token budget.
 * Keeps the system prompt, current turn and complete earlier turns that fit.
 */
export function pruneMessages(id: string, maxTokens: number, preserveFrom?: number): void {
  const session = getSession(id);
  if (!session || session.messages.length <= 1) return;
  // Keep the current request and every result from this turn together. A model
  // with insufficient context must be rejected by routing, not lose evidence.
  let lastUser = session.messages.length - 1;
  while (lastUser > 1 && session.messages[lastUser].role !== 'user') lastUser--;
  const anchor = Math.max(1, preserveFrom ?? lastUser);
  const protectedMessages = session.messages.slice(anchor);
  let tokens = estimateContentTokens(session.messages[0].content)
    + protectedMessages.reduce((sum, message) => sum + estimateContentTokens(message.content)
      + (message.tool_calls ? Math.ceil(JSON.stringify(message.tool_calls).length / 4) : 0), 0);
  let start = anchor;
  // Retain complete earlier turns, including their tool-call/result pairs.
  while (start > 1) {
    let previous = start - 1;
    while (previous > 1 && session.messages[previous].role !== 'user') previous--;
    const cost = session.messages.slice(previous, start).reduce((sum, message) => sum + estimateContentTokens(message.content)
      + (message.tool_calls ? Math.ceil(JSON.stringify(message.tool_calls).length / 4) : 0), 0);
    if (tokens + cost > maxTokens) break;
    tokens += cost; start = previous;
  }
  session.messages = [session.messages[0], ...session.messages.slice(start)];
  session.lastActiveAt = Date.now();
}

/** Remove sessions that haven't been touched in `maxAgeMs`. */
export function cleanupStaleSessions(maxAgeMs: number): void {
  const now = Date.now();
  for (const [id, session] of sessionStore.entries()) {
    if (now - session.lastActiveAt > maxAgeMs) {
      sessionStore.delete(id);
    }
  }
}

// Auto-cleanup every 30 minutes.
setInterval(() => cleanupStaleSessions(30 * 60 * 1000), 30 * 60 * 1000);
