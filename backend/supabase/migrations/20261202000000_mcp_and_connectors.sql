BEGIN;

CREATE TABLE IF NOT EXISTS public.mcp_servers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  transport text NOT NULL CHECK (transport IN ('streamable_http', 'sse')),
  endpoint_url text NOT NULL,
  encrypted_headers text,
  headers_iv text,
  headers_auth_tag text,
  cached_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'error', 'disabled')),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_synced_at timestamptz,
  UNIQUE (user_id, endpoint_url)
);

CREATE INDEX IF NOT EXISTS mcp_servers_owner ON public.mcp_servers(user_id);
ALTER TABLE public.mcp_servers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mcp_servers FROM anon, authenticated;
GRANT ALL ON public.mcp_servers TO service_role;

CREATE TABLE IF NOT EXISTS public.service_connectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connector_id text NOT NULL CHECK (connector_id IN ('github', 'notion', 'slack', 'google_workspace')),
  auth_kind text NOT NULL DEFAULT 'token' CHECK (auth_kind IN ('token', 'oauth2')),
  encrypted_token text NOT NULL,
  encrypted_refresh_token text,
  token_iv text NOT NULL,
  token_auth_tag text NOT NULL,
  masked_token text NOT NULL,
  account_label text NOT NULL DEFAULT '',
  scopes jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled_actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'authentication_error', 'error', 'disabled')),
  last_error text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, connector_id)
);

CREATE INDEX IF NOT EXISTS service_connectors_owner ON public.service_connectors(user_id);
ALTER TABLE public.service_connectors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_connectors FROM anon, authenticated;
GRANT ALL ON public.service_connectors TO service_role;

COMMIT;
