-- =====================================================================
-- Phase 6: Autopilot (daily automation) + contact cooldown
-- =====================================================================

-- ---------- autopilot_settings: each user's own rules (all editable) ----------
create table public.autopilot_settings (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  enabled                boolean  not null default false,
  daily_count            smallint not null default 3  check (daily_count between 1 and 10),   -- N jobs per day
  run_hour               smallint not null default 7  check (run_hour between 0 and 23),      -- local hour (profiles.timezone)
  min_score              smallint not null default 70 check (min_score between 0 and 100),
  run_search             boolean  not null default true,   -- search for new jobs first
  run_outreach           boolean  not null default true,   -- find people + Gmail drafts (else: resume only)
  person_cooldown_days   smallint not null default 30 check (person_cooldown_days between 0 and 365),
  company_cooldown_days  smallint not null default 14 check (company_cooldown_days between 0 and 365),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create trigger autopilot_settings_updated_at before update on public.autopilot_settings for each row execute function public.set_updated_at();

-- ---------- autopilot_runs: one row per user per local day (the unique key is also the "lock") ----------
create table public.autopilot_runs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  run_date     date not null,                      -- the user's LOCAL date
  trigger      text not null default 'schedule' check (trigger in ('schedule', 'manual')),
  status       text not null default 'running' check (status in ('running', 'done', 'failed')),
  phase        text,                               -- search | pick | jobs
  jobs         jsonb not null default '[]',        -- [{ job_id, title, company, score, status, drafts, note }]
  summary      jsonb not null default '{}',
  error        text,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  updated_at   timestamptz not null default now(),
  unique (user_id, run_date)
);
create index autopilot_runs_user_idx on public.autopilot_runs (user_id, run_date desc);
create trigger autopilot_runs_updated_at before update on public.autopilot_runs for each row execute function public.set_updated_at();

-- ---------- contact_log: everyone we ever drafted to (survives "Search again"), read by the cooldown ----------
create table public.contact_log (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  email        text not null,                      -- lowercase
  company_key  text not null,                      -- domain or simplified company name
  job_id       uuid references public.jobs (id) on delete set null,
  kind         text not null default 'initial' check (kind in ('initial', 'followup')),
  drafted_at   timestamptz not null default now()
);
create index contact_log_user_email_idx   on public.contact_log (user_id, email, drafted_at desc);
create index contact_log_user_company_idx on public.contact_log (user_id, company_key, drafted_at desc);

-- backfill from drafts made before this migration
insert into public.contact_log (user_id, email, company_key, job_id, drafted_at)
select e.user_id, lower(e.to_email), coalesce(nullif(split_part(lower(e.to_email), '@', 2), ''), 'unknown'), e.job_id, coalesce(e.drafted_at, e.created_at)
from public.outreach_emails e
where e.status = 'drafted' and e.to_email is not null;

-- ---------- RLS ----------
alter table public.autopilot_settings enable row level security;
alter table public.autopilot_runs     enable row level security;
alter table public.contact_log        enable row level security;

create policy "autopilot settings: read own"   on public.autopilot_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "autopilot settings: insert own" on public.autopilot_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "autopilot settings: update own" on public.autopilot_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "autopilot runs: read own" on public.autopilot_runs for select to authenticated using ((select auth.uid()) = user_id);
create policy "contact log: read own"    on public.contact_log    for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.autopilot_settings, public.autopilot_runs, public.contact_log from anon, authenticated;
grant select on public.autopilot_settings, public.autopilot_runs, public.contact_log to authenticated;
-- insert (first save) is allowed for the own row only (RLS); updates only touch these columns
grant insert on public.autopilot_settings to authenticated;
grant update (enabled, daily_count, run_hour, min_score, run_search, run_outreach, person_cooldown_days, company_cooldown_days)
  on public.autopilot_settings to authenticated;
