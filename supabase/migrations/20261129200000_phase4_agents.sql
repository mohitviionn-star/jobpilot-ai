-- =====================================================================
-- Phase 4: per-job agent crew (company research + tailored resume + PDF)
-- =====================================================================

-- ---------- job_pipelines: one run of the agents for one job ----------
create table public.job_pipelines (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  job_id       uuid not null references public.jobs (id) on delete cascade,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  -- per-step state: { research: {status, started_at, finished_at, error}, tailor: {...}, pdf: {...} }
  steps        jsonb not null default '{}',
  current_step text,
  error        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, job_id)
);

create index job_pipelines_user_idx on public.job_pipelines (user_id, created_at desc);
create trigger job_pipelines_updated_at before update on public.job_pipelines for each row execute function public.set_updated_at();

-- ---------- company_research: the research agent's brief ----------
create table public.company_research (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  job_id        uuid not null references public.jobs (id) on delete cascade,
  company_name  text not null,
  brief         jsonb not null,           -- CompanyBriefSchema
  sources       jsonb not null default '[]',
  created_at    timestamptz not null default now(),
  unique (user_id, job_id)
);

-- ---------- resume_variants: the tailored resume for one job ----------
create table public.resume_variants (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  job_id           uuid not null references public.jobs (id) on delete cascade,
  master_resume_id uuid references public.resumes (id) on delete set null,
  variant_json     jsonb not null,        -- same shape as ResumeSchema
  change_log       jsonb not null default '[]',
  keywords         jsonb not null default '[]',  -- JD keywords: [{ keyword, before, after }]
  ats_before       smallint,
  ats_after        smallint,
  pdf_path         text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, job_id)
);

create trigger resume_variants_updated_at before update on public.resume_variants for each row execute function public.set_updated_at();

-- ---------- RLS: users read their own; the server (secret key) writes ----------
alter table public.job_pipelines    enable row level security;
alter table public.company_research enable row level security;
alter table public.resume_variants  enable row level security;

create policy "pipelines: read own" on public.job_pipelines    for select to authenticated using ((select auth.uid()) = user_id);
create policy "research: read own"  on public.company_research for select to authenticated using ((select auth.uid()) = user_id);
create policy "variants: read own"  on public.resume_variants  for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.job_pipelines, public.company_research, public.resume_variants from anon, authenticated;
grant select on public.job_pipelines, public.company_research, public.resume_variants to authenticated;

-- ---------- Storage: private bucket for generated PDFs ({user_id}/{job_id}.pdf) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tailored-resumes', 'tailored-resumes', false, 5242880, array['application/pdf'])
on conflict (id) do nothing;

create policy "tailored resumes: read own files" on storage.objects for select to authenticated
  using (bucket_id = 'tailored-resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
