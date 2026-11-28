-- =====================================================================
-- Phase 1: Connectors
-- connections (encrypted credential vault) + job_source_settings
-- =====================================================================

-- ---------- connections: one row per user per provider ----------
create table public.connections (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users (id) on delete cascade,
  provider               text not null check (provider in ('gmail', 'linkedin', 'apollo')),
  status                 text not null default 'connected'
                         check (status in ('connected', 'expired', 'error', 'revoked')),
  scopes                 text[] not null default '{}',
  -- AES-256-GCM encrypted JSON (access/refresh tokens or API key). Server-only.
  encrypted_credentials  text not null,
  external_account_id    text,               -- e.g. Google "sub", LinkedIn "sub"
  account_label          text,               -- e.g. the connected email / name, for display
  account_avatar_url     text,
  expires_at             timestamptz,        -- access token expiry (null = no expiry, e.g. API keys)
  last_health_check_at   timestamptz,
  last_error             text,
  metadata               jsonb not null default '{}',
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (user_id, provider)
);

create trigger connections_updated_at
  before update on public.connections
  for each row execute function public.set_updated_at();

alter table public.connections enable row level security;

-- Users may READ their own connection rows...
create policy "connections: read own" on public.connections
  for select to authenticated using ((select auth.uid()) = user_id);

-- ...but only NON-secret columns. Column-level privileges: the browser can never
-- read encrypted_credentials, even for their own row. All writes go through the
-- server using the secret (service role) key, which bypasses RLS.
revoke all on public.connections from anon, authenticated;
grant select (
  id, user_id, provider, status, scopes, external_account_id, account_label,
  account_avatar_url, expires_at, last_health_check_at, last_error, metadata,
  created_at, updated_at
) on public.connections to authenticated;

-- ---------- job sources: which listing sources the user wants searched ----------
create table public.job_source_settings (
  user_id     uuid not null references auth.users (id) on delete cascade,
  source      text not null check (source in ('linkedin_jobs', 'indeed', 'naukri', 'company_boards', 'google_jobs')),
  enabled     boolean not null default true,
  updated_at  timestamptz not null default now(),
  primary key (user_id, source)
);

create trigger job_source_settings_updated_at
  before update on public.job_source_settings
  for each row execute function public.set_updated_at();

alter table public.job_source_settings enable row level security;

create policy "job sources: read own"   on public.job_source_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "job sources: insert own" on public.job_source_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "job sources: update own" on public.job_source_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.job_source_settings to authenticated;
