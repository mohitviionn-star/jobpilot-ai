-- Which Claude models do the AI work (user setting on the Autopilot page).
--   best    = Opus for the tailored resume, emails and research (~$2 per run of 3 jobs)
--   economy = Haiku for every step (~$0.30 per run of 3 jobs)
-- The server can force economy for everyone with CLAUDE_BEST_ALLOWED=false.
alter table public.autopilot_settings
  add column if not exists ai_quality text not null default 'economy'
  check (ai_quality in ('best', 'economy'));
grant update (ai_quality) on public.autopilot_settings to authenticated;
