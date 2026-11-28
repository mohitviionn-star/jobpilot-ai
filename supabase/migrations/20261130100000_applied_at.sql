-- When did the user apply? Set automatically whenever a match's status becomes 'applied'
-- (from the Jobs page, the Apply manually page, anywhere), and cleared if it's undone.
alter table public.job_matches add column if not exists applied_at timestamptz;

create or replace function public.set_applied_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'applied' and (old.status is distinct from 'applied') then
    new.applied_at := now();
  elsif new.status <> 'applied' then
    new.applied_at := null;
  end if;
  return new;
end $$;

create trigger job_matches_applied_at before update of status on public.job_matches
  for each row execute function public.set_applied_at();

-- existing applied rows: best guess is "now" (we didn't record it before)
update public.job_matches set applied_at = now() where status = 'applied' and applied_at is null;
