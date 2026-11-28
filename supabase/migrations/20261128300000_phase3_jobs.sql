-- =====================================================================
-- Phase 3: Job discovery & matching
-- jobs (shared catalogue) + job_matches (per-user AI scores) + job_searches (run log)
-- =====================================================================

-- More job sources for the toggles on the Connectors page
alter table public.job_source_settings drop constraint job_source_settings_source_check;
alter table public.job_source_settings add constraint job_source_settings_source_check
  check (source in ('linkedin_jobs', 'indeed', 'naukri', 'company_boards', 'google_jobs', 'remote_boards', 'adzuna'));

-- ---------- jobs: one row per unique posting, shared by all users ----------
create table public.jobs (
  id               uuid primary key default gen_random_uuid(),
  source           text not null,                 -- remotive | adzuna | jsearch
  external_id      text not null,
  dedupe_hash      text not null unique,          -- same job from two sources = one row
  title            text not null,
  company_name     text not null,
  company_domain   text,
  company_logo     text,
  location         text,
  country          text,
  work_mode        text not null default 'unknown' check (work_mode in ('remote', 'hybrid', 'onsite', 'unknown')),
  employment_type  text,
  salary_min       numeric,
  salary_max       numeric,
  salary_currency  text,
  description      text not null default '',
  apply_url        text not null,
  publisher        text,                          -- e.g. "LinkedIn", "Indeed" (via JSearch)
  posted_at        timestamptz,
  fetched_at       timestamptz not null default now(),
  unique (source, external_id)
);

create index jobs_posted_at_idx on public.jobs (posted_at desc);

alter table public.jobs enable row level security;
-- Job postings are public information: any logged-in user may read them.
-- Only the server (secret key) writes them.
create policy "jobs: logged-in users can read" on public.jobs for select to authenticated using (true);
revoke all on public.jobs from anon, authenticated;
grant select on public.jobs to authenticated;

-- ---------- job_matches: how well a job fits a specific user ----------
create table public.job_matches (
  user_id     uuid not null references auth.users (id) on delete cascade,
  job_id      uuid not null references public.jobs (id) on delete cascade,
  score       smallint not null check (score between 0 and 100),
  verdict     text,                               -- one-line summary
  reasons     jsonb not null default '[]',        -- why it matches
  gaps        jsonb not null default '[]',        -- what's missing
  status      text not null default 'new' check (status in ('new', 'saved', 'hidden', 'applied', 'in_pipeline')),
  matched_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, job_id)
);

create index job_matches_user_score_idx on public.job_matches (user_id, score desc);

create trigger job_matches_updated_at
  before update on public.job_matches
  for each row execute function public.set_updated_at();

alter table public.job_matches enable row level security;
create policy "matches: read own"   on public.job_matches for select to authenticated using ((select auth.uid()) = user_id);
create policy "matches: update own" on public.job_matches for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Scores are written by the server; users may only change the STATUS (save / hide / applied)
revoke all on public.job_matches from anon, authenticated;
grant select on public.job_matches to authenticated;
grant update (status) on public.job_matches to authenticated;

-- ---------- job_searches: one row per "Find jobs" run (history + rate limiting) ----------
create table public.job_searches (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  queries       text[] not null default '{}',
  sources       text[] not null default '{}',
  fetched_count integer not null default 0,
  kept_count    integer not null default 0,
  scored_count  integer not null default 0,
  status        text not null default 'running' check (status in ('running', 'done', 'failed')),
  error         text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);

create index job_searches_user_created_idx on public.job_searches (user_id, created_at desc);

alter table public.job_searches enable row level security;
create policy "searches: read own" on public.job_searches for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.job_searches from anon, authenticated;
grant select on public.job_searches to authenticated;
