-- =====================================================================
-- Phase 2: MCP server (personal access tokens) + AI Copilot chat history
-- =====================================================================

-- ---------- mcp_tokens: personal tokens for using JobPilot's MCP server from Claude Code / Desktop ----------
-- Only a SHA-256 hash is stored; the token itself is shown once when created.
create table public.mcp_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text not null,
  token_hash    text not null unique,
  token_hint    text not null,                 -- last 4 characters, to recognise it in the list
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index mcp_tokens_user_idx on public.mcp_tokens (user_id, created_at desc);

-- ---------- copilot_threads / copilot_messages: chat history (Claude message content is stored as-is) ----------
create table public.copilot_threads (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null default 'New chat',
  -- a write action waiting for the user's Approve / Reject: { tool_use_id, name, input, assistant_index }
  pending     jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index copilot_threads_user_idx on public.copilot_threads (user_id, updated_at desc);
create trigger copilot_threads_updated_at before update on public.copilot_threads for each row execute function public.set_updated_at();

create table public.copilot_messages (
  id          bigint generated always as identity primary key,
  thread_id   uuid not null references public.copilot_threads (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     jsonb not null,                  -- Anthropic content blocks (text, tool_use, tool_result)
  created_at  timestamptz not null default now()
);
create index copilot_messages_thread_idx on public.copilot_messages (thread_id, id);

-- ---------- RLS: users read their own; the server writes ----------
alter table public.mcp_tokens       enable row level security;
alter table public.copilot_threads  enable row level security;
alter table public.copilot_messages enable row level security;

create policy "mcp tokens: read own"       on public.mcp_tokens       for select to authenticated using ((select auth.uid()) = user_id);
create policy "copilot threads: read own"  on public.copilot_threads  for select to authenticated using ((select auth.uid()) = user_id);
create policy "copilot messages: read own" on public.copilot_messages for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.mcp_tokens, public.copilot_threads, public.copilot_messages from anon, authenticated;
-- token hashes never reach the browser
grant select (id, user_id, name, token_hint, last_used_at, revoked_at, created_at) on public.mcp_tokens to authenticated;
grant select on public.copilot_threads, public.copilot_messages to authenticated;
