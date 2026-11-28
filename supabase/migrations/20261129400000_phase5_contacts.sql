-- =====================================================================
-- Phase 5b: evidence-based contacts (no guessed emails) + Hunter + outreach runs
-- =====================================================================

-- Hunter.io joins the connectors (user brings their own API key, stored encrypted)
alter table public.connections drop constraint if exists connections_provider_check;
alter table public.connections add constraint connections_provider_check check (provider in ('gmail', 'linkedin', 'apollo', 'hunter'));

-- Where each contact came from
alter table public.decision_makers drop constraint if exists decision_makers_source_check;
alter table public.decision_makers add constraint decision_makers_source_check
  check (source in ('apollo', 'web_research', 'company_contact', 'job_posting', 'hunter'));

-- How sure we are about the email:
--   verified   = Hunter's verifier says "valid" (mailbox exists)
--   published  = the company itself published it (job posting / own website), proof in evidence_url
--   likely     = verifier couldn't confirm (catch-all server)      -> NO draft
--   unverified = found but not checked / failed the check           -> NO draft
--   none       = no email                                           -> NO draft
alter table public.decision_makers drop constraint if exists decision_makers_email_status_check;
alter table public.decision_makers add constraint decision_makers_email_status_check
  check (email_status in ('verified', 'published', 'likely', 'unverified', 'none'));

alter table public.decision_makers add column if not exists evidence_url text;      -- page proving the person / email
alter table public.decision_makers add column if not exists email_note   text;      -- plain-English: how the email was confirmed
alter table public.decision_makers add column if not exists is_generic   boolean not null default false; -- shared inbox (careers@, hr@)

-- ---------- outreach_runs: progress of the outreach agents for one job ----------
create table public.outreach_runs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  job_id       uuid not null references public.jobs (id) on delete cascade,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  steps        jsonb not null default '{}',   -- { find_people: {...}, write_emails: {...}, gmail_drafts: {...} }
  current_step text,
  error        text,
  summary      jsonb not null default '{}',   -- e.g. { contacts: 3, confirmed: 2, drafts: 2, hunter_credits: 3 }
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, job_id)
);
create index outreach_runs_user_idx on public.outreach_runs (user_id, updated_at desc);
create trigger outreach_runs_updated_at before update on public.outreach_runs for each row execute function public.set_updated_at();

alter table public.outreach_runs enable row level security;
create policy "outreach runs: read own" on public.outreach_runs for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.outreach_runs from anon, authenticated;
grant select on public.outreach_runs to authenticated;
