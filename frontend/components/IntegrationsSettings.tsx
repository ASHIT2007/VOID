'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check, ChevronDown, ChevronRight, KeyRound, Loader2, Lock, Plug, Plus,
  RefreshCw, Server, ShieldCheck, Trash2, Unplug,
} from 'lucide-react';
import {
  CONNECTOR_CATALOG, CONNECTOR_IDS, mcpToolName,
  type McpTransportKind, type ServiceConnectorId,
} from '@void/shared/integrations.mjs';
import { supabase } from '@/lib/supabase';
import { ConnectorLogo, McpServerLogo } from './ConnectorLogo';
import VoidSelect from './ui/VoidSelect';

interface DiscoveredMcpTool {
  name: string;
  description: string;
  readOnly: boolean;
}

interface McpServerRecord {
  id: string;
  name: string;
  endpointUrl: string;
  transport: McpTransportKind;
  hasHeaders: boolean;
  cachedTools: DiscoveredMcpTool[];
  enabledTools: string[];
  enabled: boolean;
  status: string;
  lastError: string | null;
  lastSyncedAt: string | null;
}

interface ConnectorRecord {
  id: string;
  connectorId: ServiceConnectorId;
  accountLabel: string;
  maskedToken: string;
  scopes: string[];
  enabledActions: string[];
  enabled: boolean;
  status: string;
  lastError: string | null;
}

const card = 'rounded-2xl border border-gray-200 bg-gray-50/70 p-4 dark:border-white/[.08] dark:bg-[#161616] sm:p-5';
const field = 'w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-900 outline-none transition-colors focus:border-gray-500 dark:border-white/10 dark:bg-white/[.03] dark:text-white dark:focus:border-white/40';
const primaryBtn = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gray-900 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-gray-700 disabled:pointer-events-none disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-neutral-200';
const secondaryBtn = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:pointer-events-none disabled:opacity-40 dark:border-white/10 dark:bg-white/[.03] dark:text-neutral-200 dark:hover:bg-white/[.07]';

async function authHeaders(): Promise<HeadersInit> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Sign in before managing integrations.');
  return { 'Content-Type': 'application/json', 'x-void-user-token': session.access_token };
}

export default function IntegrationsSettings({ preview = false }: { preview?: boolean }) {
  const [loading, setLoading] = useState(!preview);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [error, setError] = useState('');
  const [servers, setServers] = useState<McpServerRecord[]>([]);
  const [connectors, setConnectors] = useState<ConnectorRecord[]>([]);

  // MCP Add Form
  const [showAddMcp, setShowAddMcp] = useState(false);
  const [mcpName, setMcpName] = useState('');
  const [mcpUrl, setMcpUrl] = useState('');
  const [mcpTransport, setMcpTransport] = useState<McpTransportKind>('streamable_http');
  const [mcpHeaderName, setMcpHeaderName] = useState('Authorization');
  const [mcpBearer, setMcpBearer] = useState('');
  const [savingMcp, setSavingMcp] = useState(false);
  const [expandedServer, setExpandedServer] = useState<string | null>(null);
  const [busyServerId, setBusyServerId] = useState<string | null>(null);

  // Connector forms
  const [editingConnector, setEditingConnector] = useState<ServiceConnectorId | null>(null);
  const [connectorToken, setConnectorToken] = useState('');
  const [savingConnector, setSavingConnector] = useState<ServiceConnectorId | null>(null);
  const [expandedConnector, setExpandedConnector] = useState<ServiceConnectorId | null>(null);

  const load = useCallback(async () => {
    if (preview) return;
    setLoading(true);
    setError('');
    try {
      const headers = await authHeaders();
      const [mcpRes, connRes] = await Promise.all([
        fetch('/api/mcp', { headers }),
        fetch('/api/connectors', { headers }),
      ]);
      const [mcpBody, connBody] = await Promise.all([mcpRes.json(), connRes.json()]);
      if (!mcpRes.ok) throw new Error(mcpBody.error || 'Could not load MCP servers.');
      if (!connRes.ok) throw new Error(connBody.error || 'Could not load connectors.');
      setServers(Array.isArray(mcpBody.servers) ? mcpBody.servers : []);
      setConnectors(Array.isArray(connBody.connectors) ? connBody.connectors : []);
      setMigrationRequired(Boolean(mcpBody.migrationRequired || connBody.migrationRequired));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load integrations.');
    } finally {
      setLoading(false);
    }
  }, [preview]);

  useEffect(() => {
    void load();
  }, [load]);

  const addMcpServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) return;
    setSavingMcp(true);
    setError('');
    try {
      const headerKey = mcpHeaderName.trim() || 'Authorization';
      const rawAuth = mcpBearer.trim();
      const headerValue = headerKey.toLowerCase() === 'authorization' && rawAuth && !/^(?:Bearer|Key|Basic)\s+/i.test(rawAuth)
        ? `Bearer ${rawAuth}`
        : rawAuth;
      const customHeaders = rawAuth ? { [headerKey]: headerValue } : undefined;
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          name: mcpName.trim(),
          endpointUrl: mcpUrl.trim(),
          transport: mcpTransport,
          ...(customHeaders ? { headers: customHeaders } : {}),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not connect MCP server.');
      setServers(prev => [body.server, ...prev]);
      setExpandedServer(body.server.id);
      setMcpName('');
      setMcpUrl('');
      setMcpHeaderName('Authorization');
      setMcpBearer('');
      setShowAddMcp(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect MCP server.');
    } finally {
      setSavingMcp(false);
    }
  };

  const patchMcpServer = async (id: string, payload: Record<string, unknown>) => {
    if (preview) return;
    setBusyServerId(id);
    setError('');
    try {
      const res = await fetch('/api/mcp', {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ id, ...payload }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not update MCP server.');
      setServers(prev => prev.map(item => item.id === id ? body.server : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update MCP server.');
    } finally {
      setBusyServerId(null);
    }
  };

  const deleteMcpServer = async (id: string) => {
    if (preview) return;
    setBusyServerId(id);
    setError('');
    try {
      const res = await fetch(`/api/mcp?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error('Could not remove MCP server.');
      setServers(prev => prev.filter(item => item.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove MCP server.');
    } finally {
      setBusyServerId(null);
    }
  };

  const connectService = async (connectorId: ServiceConnectorId) => {
    if (preview) return;
    setSavingConnector(connectorId);
    setError('');
    try {
      const res = await fetch('/api/connectors', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ connectorId, token: connectorToken.trim() }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not connect service.');
      setConnectors(prev => [...prev.filter(c => c.connectorId !== connectorId), body.connector]);
      setEditingConnector(null);
      setConnectorToken('');
      setExpandedConnector(connectorId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect service.');
    } finally {
      setSavingConnector(null);
    }
  };

  const patchConnector = async (connectorId: ServiceConnectorId, payload: Record<string, unknown>) => {
    if (preview) return;
    setSavingConnector(connectorId);
    setError('');
    try {
      const res = await fetch('/api/connectors', {
        method: 'PATCH',
        headers: await authHeaders(),
        body: JSON.stringify({ connectorId, ...payload }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Could not update connector.');
      setConnectors(prev => prev.map(item => item.connectorId === connectorId ? body.connector : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update connector.');
    } finally {
      setSavingConnector(null);
    }
  };

  const disconnectService = async (connectorId: ServiceConnectorId) => {
    if (preview) return;
    setSavingConnector(connectorId);
    setError('');
    try {
      const res = await fetch(`/api/connectors?connectorId=${encodeURIComponent(connectorId)}`, {
        method: 'DELETE',
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error('Could not disconnect service.');
      setConnectors(prev => prev.filter(item => item.connectorId !== connectorId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect service.');
    } finally {
      setSavingConnector(null);
    }
  };

  return (
    <div className="space-y-8 text-gray-900 dark:text-neutral-100">
      <header className="flex flex-wrap items-center justify-between gap-3 pr-10">
        <div className="flex items-center gap-2.5">
          <Plug size={18} className="text-neutral-400" />
          <h3 className="text-lg font-semibold tracking-tight">Integrations</h3>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh integrations" title="Refresh" className={secondaryBtn}>
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
        </button>
      </header>

      {migrationRequired && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          Database tables for MCP servers and connectors are pending. Apply <code className="font-mono">backend/supabase/migrations/20261202000000_mcp_and_connectors.sql</code> and <code className="font-mono">20261211000000_expand_connectors.sql</code> in Supabase to save integrations.
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* App Connectors */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-400">
            Connected Apps
          </h4>
          <span className="inline-flex items-center gap-1 text-[11px] text-gray-500 dark:text-neutral-400">
            <ShieldCheck size={12} /> Write actions require confirmation
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-1">
          {CONNECTOR_IDS.map((id) => {
            const spec = CONNECTOR_CATALOG[id];
            const conn = connectors.find(c => c.connectorId === id);
            const busy = savingConnector === id;
            const isEditing = editingConnector === id;
            const isExpanded = expandedConnector === id;

            return (
              <div key={id} className={card}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className={`relative flex size-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${conn?.enabled ? 'border-emerald-500/35 bg-emerald-500/10 text-gray-900 dark:text-white' : 'border-gray-200 bg-white text-gray-700 dark:border-white/10 dark:bg-white/[.04] dark:text-neutral-300'}`}>
                      <ConnectorLogo connectorId={id} size={19} />
                      <span className={`absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2 ring-white dark:ring-[#161616] ${conn?.enabled ? 'bg-emerald-500' : conn ? 'bg-amber-500' : 'bg-gray-400 dark:bg-neutral-600'}`} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h5 className="text-sm font-semibold">{spec.name}</h5>
                        {conn && (
                          <span className="truncate rounded-md border border-gray-200 bg-white px-2 py-0.5 font-mono text-[10px] text-gray-600 dark:border-white/10 dark:bg-white/[.04] dark:text-neutral-300">
                            {conn.accountLabel || conn.maskedToken}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-gray-500 dark:text-neutral-400">{spec.description}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {conn ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void patchConnector(id, { enabled: !conn.enabled })}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${conn.enabled ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-gray-200 text-gray-600 dark:bg-white/10 dark:text-neutral-400'}`}
                        >
                          {conn.enabled ? 'Enabled' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedConnector(isExpanded ? null : id)}
                          className={secondaryBtn}
                        >
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          Actions ({conn.enabledActions.length}/{spec.actions.length})
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => { setEditingConnector(isEditing ? null : id); setConnectorToken(''); }}
                          className={secondaryBtn}
                          title="Replace token"
                        >
                          <KeyRound size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void disconnectService(id)}
                          className={secondaryBtn}
                          title="Disconnect"
                        >
                          {busy ? <Loader2 size={13} className="animate-spin" /> : <Unplug size={13} />}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setEditingConnector(isEditing ? null : id); setConnectorToken(''); }}
                        className={primaryBtn}
                      >
                        <Plus size={13} />
                        Connect {spec.name}
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <form
                    className="mt-4 space-y-2.5 border-t border-gray-200 pt-3 dark:border-white/[.08]"
                    onSubmit={(e) => { e.preventDefault(); void connectService(id); }}
                  >
                    <label className="block text-[11px] text-gray-500 dark:text-neutral-400">
                      {spec.authLabel}
                      <input
                        type="password"
                        required
                        value={connectorToken}
                        onChange={(e) => setConnectorToken(e.target.value)}
                        placeholder={spec.tokenPlaceholder}
                        className={`${field} mt-1.5 font-mono`}
                      />
                    </label>
                    <p className="text-[11px] text-gray-500 dark:text-neutral-500">{spec.tokenHint}</p>
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy || !connectorToken.trim()} className={primaryBtn}>
                        {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                        Verify & Save Token
                      </button>
                      <button type="button" onClick={() => setEditingConnector(null)} className={secondaryBtn}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {conn && isExpanded && (
                  <div className="mt-4 space-y-2 border-t border-gray-200 pt-3 dark:border-white/[.08]">
                    {spec.actions.map((action) => {
                      const active = conn.enabledActions.includes(action.id);
                      return (
                        <label key={action.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-2 hover:bg-gray-100 dark:hover:bg-white/[.03]">
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={active}
                              disabled={busy}
                              onChange={() => {
                                const next = active
                                  ? conn.enabledActions.filter(a => a !== action.id)
                                  : [...conn.enabledActions, action.id];
                                void patchConnector(id, { enabledActions: next });
                              }}
                              className="size-3.5 rounded accent-gray-900 dark:accent-white"
                            />
                            <span className="text-xs font-medium">{action.label}</span>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-500 dark:border-white/10 dark:text-neutral-400">
                            {!action.readOnly && <Lock size={10} />}
                            {action.readOnly ? 'Read' : 'Approval'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Remote MCP Servers */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-neutral-400">
              Remote MCP Servers
            </h4>
            <p className="mt-0.5 text-[11px] text-gray-500 dark:text-neutral-500">
              Add Streamable HTTP or SSE Model Context Protocol servers over public HTTPS.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddMcp(v => !v)}
            className={primaryBtn}
          >
            <Plus size={13} />
            Add MCP Server
          </button>
        </div>

        {showAddMcp && (
          <form onSubmit={addMcpServer} className={`${card} space-y-3`}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-[11px] text-gray-500 dark:text-neutral-400">
                Server Name
                <input
                  required
                  maxLength={80}
                  value={mcpName}
                  onChange={e => setMcpName(e.target.value)}
                  placeholder="e.g. Linear MCP, Docs Server"
                  className={`${field} mt-1`}
                />
              </label>
              <label className="text-[11px] text-gray-500 dark:text-neutral-400">
                Transport
                <VoidSelect
                  value={mcpTransport}
                  onChange={e => setMcpTransport(e.target.value as McpTransportKind)}
                  className="mt-1 text-xs"
                  options={[
                    { value: 'streamable_http', label: 'Streamable HTTP (Recommended)' },
                    { value: 'sse', label: 'Server-Sent Events (SSE)' },
                  ]}
                />
              </label>
            </div>
            <label className="block text-[11px] text-gray-500 dark:text-neutral-400">
              HTTPS Endpoint URL
              <input
                type="url"
                required
                value={mcpUrl}
                onChange={e => setMcpUrl(e.target.value)}
                placeholder="https://mcp.example.com/mcp"
                className={`${field} mt-1 font-mono`}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-[11px] text-gray-500 dark:text-neutral-400">
                Auth Header Name
                <input
                  value={mcpHeaderName}
                  onChange={e => setMcpHeaderName(e.target.value)}
                  placeholder="Authorization"
                  className={`${field} mt-1 font-mono`}
                />
              </label>
              <label className="sm:col-span-2 text-[11px] text-gray-500 dark:text-neutral-400">
                Token / Header Value <span className="opacity-70">(optional — encrypted at rest)</span>
                <input
                  type="password"
                  value={mcpBearer}
                  onChange={e => setMcpBearer(e.target.value)}
                  placeholder="Bearer token or API key"
                  className={`${field} mt-1 font-mono`}
                />
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={savingMcp || !mcpName.trim() || !mcpUrl.trim()} className={primaryBtn}>
                {savingMcp ? <Loader2 size={13} className="animate-spin" /> : <Server size={13} />}
                {savingMcp ? 'Inspecting tools…' : 'Inspect & Connect'}
              </button>
              <button type="button" onClick={() => setShowAddMcp(false)} className={secondaryBtn}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {servers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-gray-200 px-5 py-8 text-center dark:border-white/10">
            <Server size={20} className="mx-auto mb-2 text-gray-400 dark:text-neutral-500" />
            <p className="text-xs font-medium">No MCP servers connected yet</p>
            <p className="mt-1 text-[11px] text-gray-500 dark:text-neutral-400">
              Connect any remote Streamable HTTP or SSE MCP server to expose its tools directly to VOID and your Swarm workers.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {servers.map(srv => {
              const busy = busyServerId === srv.id;
              const isOpen = expandedServer === srv.id;
              return (
                <div key={srv.id} className={card}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className={`relative flex size-10 shrink-0 items-center justify-center rounded-xl border ${srv.enabled ? 'border-emerald-500/35 bg-emerald-500/10 text-gray-900 dark:text-white' : 'border-gray-200 bg-white text-gray-500 dark:border-white/10 dark:bg-white/[.04] dark:text-neutral-400'}`}>
                        <McpServerLogo name={srv.name} endpointUrl={srv.endpointUrl} size={19} />
                        <span className={`absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2 ring-white dark:ring-[#161616] ${srv.enabled ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h5 className="truncate text-sm font-semibold">{srv.name}</h5>
                          <span className="rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] uppercase text-gray-500 dark:border-white/10 dark:text-neutral-400">
                            {srv.transport === 'sse' ? 'SSE' : 'HTTP'}
                          </span>
                        </div>
                        <p className="mt-1 truncate font-mono text-[11px] text-gray-500 dark:text-neutral-400">
                          {srv.endpointUrl}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void patchMcpServer(srv.id, { enabled: !srv.enabled })}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${srv.enabled ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-gray-200 text-gray-600 dark:bg-white/10 dark:text-neutral-400'}`}
                      >
                        {srv.enabled ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void patchMcpServer(srv.id, { action: 'sync' })}
                        className={secondaryBtn}
                        title="Re-discover MCP tools"
                      >
                        <RefreshCw size={12} className={busy ? 'animate-spin' : ''} />
                        Sync
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedServer(isOpen ? null : srv.id)}
                        className={secondaryBtn}
                      >
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        Tools ({srv.enabledTools.length}/{srv.cachedTools.length})
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void deleteMcpServer(srv.id)}
                        className={secondaryBtn}
                        title="Remove MCP server"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-4 space-y-1.5 border-t border-gray-200 pt-3 dark:border-white/[.08]">
                      {srv.cachedTools.map(tool => {
                        const checked = srv.enabledTools.includes(tool.name);
                        return (
                          <label key={tool.name} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl px-2.5 py-2 hover:bg-gray-100 dark:hover:bg-white/[.03]">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={busy}
                                onChange={() => {
                                  const next = checked
                                    ? srv.enabledTools.filter(t => t !== tool.name)
                                    : [...srv.enabledTools, tool.name];
                                  void patchMcpServer(srv.id, { enabledTools: next });
                                }}
                                className="mt-0.5 size-3.5 rounded accent-gray-900 dark:accent-white"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-mono text-xs font-medium" title={mcpToolName(srv.name, tool.name)}>
                                  {tool.name}
                                </p>
                                {tool.description && (
                                  <p className="mt-0.5 line-clamp-2 text-[11px] text-gray-500 dark:text-neutral-400">
                                    {tool.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] text-gray-500 dark:border-white/10 dark:text-neutral-400">
                              {!tool.readOnly && <Lock size={10} />}
                              {tool.readOnly ? 'Read' : 'Approval'}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
