-- Adds learning_path column to profiles for the unified Teen/Adult Path system.
-- Run once in the Supabase SQL editor.

alter table if exists public.profiles
  add column if not exists learning_path text;

-- Restrict allowed values.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_learning_path_check'
  ) then
    alter table public.profiles
      add constraint profiles_learning_path_check
      check (learning_path is null or learning_path in ('teen_path', 'adult_path'));
  end if;
end $$;

-- Backfill from legacy registered_version where possible:
--   school  -> teen_path
--   college / careers -> adult_path
update public.profiles
set learning_path = case
  when registered_version = 'school' then 'teen_path'
  when registered_version in ('college', 'careers') then 'adult_path'
  else learning_path
end
where learning_path is null and registered_version is not null;

create index if not exists profiles_learning_path_idx
  on public.profiles (learning_path);
