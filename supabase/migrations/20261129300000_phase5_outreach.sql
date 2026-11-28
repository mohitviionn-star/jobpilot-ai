-- =====================================================================
-- Phase 5: outreach (decision makers + personalised emails + Gmail drafts)
-- =====================================================================

-- ---------- decision_makers: people at the company worth emailing about one job ----------
create table public.decision_makers (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  job_id          uuid not null references public.jobs (id) on delete cascade,
  source          text not null check (source in ('apollo', 'web_research', 'company_contact')),
  name            text not null,
  title           text,
  linkedin_url    text,
  apollo_id       text,
  email           text,
  -- verified = provider says deliverable; likely = provider guess; unverified = pattern guess; none = no email
  email_status    text not null default 'none' check (email_status in ('verified', 'likely', 'unverified', 'none')),
  rank            smallint,                -- 1 = best person to contact
  reasoning       text,                    -- why this person (from the AI ranker)
  created_at      timestamptz not null default now()
);
create index decision_makers_user_job_idx on public.decision_makers (user_id, job_id, rank);

-- ---------- outreach_emails: one draft per decision maker ----------
create table public.outreach_emails (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users (id) on delete cascade,
  job_id             uuid not null references public.jobs (id) on delete cascade,
  decision_maker_id  uuid not null references public.decision_makers (id) on delete cascade,
  to_email           text,
  subject            text not null,
  body_html          text not null,
  body_text          text not null,
  review_notes       jsonb not null default '[]',   -- what the reviewer checked/fixed
  status             text not null default 'written' check (status in ('written', 'drafted', 'sent', 'replied', 'bounced', 'skipped')),
  gmail_draft_id     text,
  gmail_message_id   text,
  gmail_thread_id    text,
  drafted_at         timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (decision_maker_id)
);
create index outreach_emails_user_job_idx on public.outreach_emails (user_id, job_id);
create trigger outreach_emails_updated_at before update on public.outreach_emails for each row execute function public.set_updated_at();

-- ---------- contacted_companies: never spam the same company too often ----------
create table public.contacted_companies (
  user_id            uuid not null references auth.users (id) on delete cascade,
  company_key        text not null,          -- simplified company name or domain
  last_contacted_at  timestamptz not null default now(),
  primary key (user_id, company_key)
);

-- ---------- RLS: users read their own; the server writes ----------
alter table public.decision_makers     enable row level security;
alter table public.outreach_emails     enable row level security;
alter table public.contacted_companies enable row level security;

create policy "dm: read own"        on public.decision_makers     for select to authenticated using ((select auth.uid()) = user_id);
create policy "outreach: read own"  on public.outreach_emails     for select to authenticated using ((select auth.uid()) = user_id);
create policy "contacted: read own" on public.contacted_companies for select to authenticated using ((select auth.uid()) = user_id);
-- users may edit their draft text before it's pushed to Gmail, and mark status (sent/skipped)
create policy "outreach: update own" on public.outreach_emails for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.decision_makers, public.outreach_emails, public.contacted_companies from anon, authenticated;
grant select on public.decision_makers, public.outreach_emails, public.contacted_companies to authenticated;
grant update (subject, body_html, body_text, status) on public.outreach_emails to authenticated;
