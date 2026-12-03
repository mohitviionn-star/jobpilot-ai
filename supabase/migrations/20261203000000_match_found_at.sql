-- When JobPilot first found a job for this user ("Found today / yesterday / 3 days ago").
-- Set once on insert and never updated (matched_at changes when the AI re-scores a job;
-- jobs.fetched_at changes every time any search sees the posting again).
alter table public.job_matches add column if not exists found_at timestamptz;

-- existing rows: best estimate we have is when they were (last) matched
update public.job_matches set found_at = matched_at where found_at is null;

alter table public.job_matches alter column found_at set default now();
alter table public.job_matches alter column found_at set not null;

create index if not exists job_matches_user_found_idx on public.job_matches (user_id, found_at desc);
