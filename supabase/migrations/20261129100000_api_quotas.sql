-- Remembers the latest known quota of each external job API (one shared app key per provider).
-- JSearch reports its own remaining requests in response headers; for Adzuna we count our calls per day.
create table public.api_quotas (
  provider     text primary key check (provider in ('jsearch', 'adzuna', 'remotive')),
  limit_total  integer,              -- e.g. 200 requests / month (null = unknown)
  remaining    integer,              -- as reported by the provider (null = unknown)
  used_today   integer not null default 0,
  usage_day    date not null default current_date,
  reset_at     timestamptz,          -- when the provider's counter resets
  updated_at   timestamptz not null default now()
);

alter table public.api_quotas enable row level security;
-- Any logged-in user may see the quota (it's app-wide, not personal). Only the server writes.
create policy "quotas: logged-in users can read" on public.api_quotas for select to authenticated using (true);
revoke all on public.api_quotas from anon, authenticated;
grant select on public.api_quotas to authenticated;
