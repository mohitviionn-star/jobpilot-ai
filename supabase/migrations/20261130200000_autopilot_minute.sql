-- Autopilot run time can be set to the minute (the scheduler checks every 5 minutes).
alter table public.autopilot_settings add column if not exists run_minute smallint not null default 0 check (run_minute between 0 and 59);
grant update (run_minute) on public.autopilot_settings to authenticated;
