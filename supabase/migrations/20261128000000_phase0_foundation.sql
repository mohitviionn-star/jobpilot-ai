-- =====================================================================
-- Phase 0: Foundation
-- profiles, preferences, resumes + RLS + private "resumes" storage bucket
-- =====================================================================

-- ---------- helper: keep updated_at fresh ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- profiles (1 row per user) ----------
create table public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text,
  email             text,
  avatar_url        text,
  headline          text,
  location          text,
  timezone          text not null default 'Asia/Kolkata',
  years_experience  numeric(4,1),
  seniority         text,
  target_roles      text[] not null default '{}',
  onboarding_step   smallint not null default 0,   -- 0=basics 1=preferences 2=resume 3=done
  onboarding_done   boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a profile row whenever someone signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- preferences (1 row per user) ----------
create table public.preferences (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  work_modes          text[] not null default '{remote}',   -- ordered by priority
  locations           text[] not null default '{}',
  min_salary          numeric,
  currency            char(3) not null default 'INR',
  company_sizes       text[] not null default '{}',
  industries          text[] not null default '{}',
  excluded_companies  text[] not null default '{}',
  visa_required       boolean not null default false,
  notice_period_days  smallint,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint work_modes_valid check (work_modes <@ array['remote','hybrid','onsite'])
);

create trigger preferences_updated_at
  before update on public.preferences
  for each row execute function public.set_updated_at();

-- ---------- resumes ----------
create table public.resumes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  file_name     text not null,
  storage_path  text not null,
  mime_type     text not null,
  size_bytes    integer not null,
  is_master     boolean not null default false,
  parse_status  text not null default 'pending'
                check (parse_status in ('pending','parsing','parsed','failed')),
  parse_error   text,
  parsed_json   jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index resumes_user_id_idx on public.resumes (user_id);
-- at most one "master" resume per user
create unique index resumes_one_master_per_user on public.resumes (user_id) where is_master;

create trigger resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

-- ---------- Row Level Security: users only ever see their own rows ----------
alter table public.profiles    enable row level security;
alter table public.preferences enable row level security;
alter table public.resumes     enable row level security;

create policy "profiles: read own"   on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "preferences: read own"   on public.preferences for select to authenticated using ((select auth.uid()) = user_id);
create policy "preferences: insert own" on public.preferences for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "preferences: update own" on public.preferences for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "resumes: read own"   on public.resumes for select to authenticated using ((select auth.uid()) = user_id);
create policy "resumes: insert own" on public.resumes for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "resumes: update own" on public.resumes for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "resumes: delete own" on public.resumes for delete to authenticated using ((select auth.uid()) = user_id);

grant select, update                 on public.profiles    to authenticated;
grant select, insert, update         on public.preferences to authenticated;
grant select, insert, update, delete on public.resumes     to authenticated;

-- ---------- Storage: private "resumes" bucket, files stored under {user_id}/... ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'resumes', 'resumes', false, 10485760,  -- 10 MB
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
on conflict (id) do nothing;

create policy "resumes bucket: read own files" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "resumes bucket: upload own files" on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "resumes bucket: update own files" on storage.objects for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "resumes bucket: delete own files" on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
