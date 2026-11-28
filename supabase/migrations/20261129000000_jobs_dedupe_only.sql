-- Dedupe is done by dedupe_hash only. The extra (source, external_id) uniqueness could
-- reject an upsert when a source edits a job's title (new hash, same external id).
alter table public.jobs drop constraint if exists jobs_source_external_id_key;
create index if not exists jobs_source_external_idx on public.jobs (source, external_id);
