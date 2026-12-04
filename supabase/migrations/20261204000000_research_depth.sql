-- Company research depth (user setting) + which depth produced each brief (for reuse).
--   full  = up to 5 web searches + reading up to 3 pages (most personal emails, ~$0.50/job)
--   light = up to 2 web searches, no page reading (key facts + news + talking points, ~$0.12/job)
--   off   = no research (resume + emails use the job post only)
alter table public.autopilot_settings
  add column if not exists research_depth text not null default 'light'
  check (research_depth in ('full', 'light', 'off'));
grant update (research_depth) on public.autopilot_settings to authenticated;

-- Briefs made before this setting existed were all full research
alter table public.company_research
  add column if not exists depth text not null default 'full'
  check (depth in ('full', 'light'));
-- where a reused brief came from (null = researched for this job)
alter table public.company_research
  add column if not exists reused_from timestamptz;

-- reuse lookup: this user's recent briefs
create index if not exists company_research_user_created_idx on public.company_research (user_id, created_at desc);
