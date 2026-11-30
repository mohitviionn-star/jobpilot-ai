-- =====================================================================
-- Saved LinkedIn searches: the user pastes a LinkedIn job-search URL once;
-- we read its FILTERS and run the same search through JSearch (LinkedIn listings
-- via Google for Jobs) with every job search and every Autopilot run.
-- We never fetch LinkedIn itself.
-- =====================================================================
create table public.linkedin_searches (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  url          text not null,
  label        text not null,               -- readable summary of the filters
  filters      jsonb not null,              -- parsed LinkedInFilters
  enabled      boolean not null default true,
  last_run_at  timestamptz,
  last_found   integer,
  last_error   text,
  created_at   timestamptz not null default now()
);
create index linkedin_searches_user_idx on public.linkedin_searches (user_id, created_at);

alter table public.linkedin_searches enable row level security;
create policy "linkedin searches: read own" on public.linkedin_searches for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.linkedin_searches from anon, authenticated;
grant select on public.linkedin_searches to authenticated;
-- writes go through server actions (validated, max 3 per user)
