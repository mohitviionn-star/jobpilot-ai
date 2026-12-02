-- Every job that passes your filters is kept as a match, not only the ~24 the AI scores per search.
-- Jobs the AI hasn't read yet: ai_scored = false, score = 0 (unknown), ranked by keyword_score.
-- The next search (or "Score with AI") gives them a real score.
alter table public.job_matches
  add column if not exists ai_scored boolean not null default true,
  add column if not exists keyword_score smallint not null default 0;

create index if not exists job_matches_user_unscored_idx on public.job_matches (user_id, keyword_score desc) where not ai_scored;
