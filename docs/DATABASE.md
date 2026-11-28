# Database (Supabase Postgres)

Every user-owned table has `user_id uuid references auth.users` and the RLS policy `user_id = auth.uid()`.
Migrations live in `supabase/migrations/`. Generate types with `supabase gen types typescript`.

## Tables by phase

### Phase 0: Profile
| Table | Key columns |
|-------|-------------|
| `profiles` | `id (= auth.uid)`, `full_name`, `headline`, `location`, `timezone`, `years_experience`, `target_roles text[]`, `onboarding_done` |
| `preferences` | `user_id`, `work_modes jsonb` (ranked remote/hybrid/onsite), `locations text[]`, `min_salary`, `currency`, `company_sizes text[]`, `industries text[]`, `excluded_companies text[]`, `visa_required`, `notice_period_days` |
| `resumes` | `id`, `user_id`, `storage_path`, `parsed_json jsonb`, `is_master bool`, `embedding vector(…)`, `created_at` |

### Phase 1: Connectors
| Table | Key columns |
|-------|-------------|
| `connections` | `id`, `user_id`, `provider` (gmail/linkedin/apollo), `status`, `scopes text[]`, `encrypted_credentials text`, `expires_at`, `external_account_id`, `last_health_check_at`, `error` |
| `job_source_settings` | `user_id`, `source`, `enabled` |

### Phase 2: Copilot & LinkedIn
| Table | Key columns |
|-------|-------------|
| `voice_profiles` | `user_id`, `samples jsonb`, `style_guide jsonb`, `updated_at` |
| `linkedin_posts` | `id`, `user_id`, `topic`, `content`, `status` (draft/scheduled/published), `linkedin_urn`, `published_at` |
| `copilot_threads` / `copilot_messages` | thread title; `role`, `content jsonb`, `tool_calls jsonb` |

### Phase 3: Jobs
| Table | Key columns |
|-------|-------------|
| `jobs` (shared, no user_id) | `id`, `source`, `external_id`, `dedupe_hash unique`, `title`, `company_name`, `company_domain`, `location`, `work_mode`, `salary_min/max`, `description`, `apply_url`, `posted_at`, `embedding vector` |
| `job_matches` | `user_id`, `job_id`, `score int`, `reasons jsonb`, `gaps jsonb`, `status` (new/saved/hidden/in_pipeline) |

### Phases 4–5: Pipelines & outreach
| Table | Key columns |
|-------|-------------|
| `pipeline_runs` | `id`, `user_id`, `trigger` (manual/daily), `target_count`, `status`, `started_at`, `finished_at`, `cost_usd`, `apollo_credits` |
| `job_pipelines` | `id`, `run_id`, `user_id`, `job_id`, `status`, `current_step` |
| `pipeline_steps` | `id`, `job_pipeline_id`, `step` (research/tailor/render/find_people/enrich/write/review/draft), `status`, `attempt`, `output jsonb`, `error`, `idempotency_key unique` |
| `company_research` | `job_pipeline_id`, `company_domain`, `brief jsonb`, `sources jsonb` |
| `resume_variants` | `id`, `user_id`, `job_id`, `variant_json`, `change_log jsonb`, `ats_score_before/after`, `pdf_path` |
| `decision_makers` | `id`, `job_pipeline_id`, `name`, `title`, `linkedin_url`, `apollo_id`, `email`, `email_status`, `rank`, `reasoning` |
| `outreach_emails` | `id`, `user_id`, `decision_maker_id`, `subject`, `body_html`, `gmail_draft_id`, `gmail_thread_id`, `status` (drafted/sent/replied/bounced), `follow_up_due_at` |
| `contacted_companies` | `user_id`, `company_domain`, `last_contacted_at` (prevents spamming the same company) |

### Phase 6–7: Autopilot & billing
| Table | Key columns |
|-------|-------------|
| `autopilot_settings` | `user_id`, `enabled`, `daily_count`, `run_hour_local`, `min_score`, `emails_per_job`, `daily_ai_budget_usd`, `daily_apollo_cap` |
| `applications` | Kanban tracker: `user_id`, `job_id`, `stage`, `notes` |
| `usage_events` | `user_id`, `kind` (llm/apollo/job_api), `units`, `cost_usd`, `created_at` |
| `subscriptions` | `user_id`, `plan`, `provider`, `status`, `current_period_end` |
| `audit_log` | `user_id`, `action`, `metadata`, `created_at` |

## Storage buckets (all private, RLS by folder `{user_id}/…`)
- `resumes/`: uploaded originals
- `tailored-resumes/`: generated PDFs
- `imports/`: LinkedIn data-export ZIPs (deleted after parsing)

## Extensions
`vector` (pgvector), `pg_trgm` (fuzzy company match), `pgcrypto`
