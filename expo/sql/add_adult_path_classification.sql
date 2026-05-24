-- Adult role + path-classification rebuild
-- Run this whole file in the Supabase SQL editor.
--
-- 1. Adds `path_classification` to profiles (used by the unified Teen/Adult flow)
-- 2. Loosens any CHECK constraints so role can be 'Adult' and registered_version 'adult'
-- 3. Optional: migrates existing college/careers profiles to adult + appropriate classification

-- 1. New column ----------------------------------------------------------------
alter table public.profiles
  add column if not exists path_classification text;

-- Allowed values: Middle School, High School, College Student, Professional
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_path_classification_chk'
  ) then
    alter table public.profiles
      add constraint profiles_path_classification_chk
      check (path_classification is null or path_classification in (
        'Middle School','High School','College Student','Professional'
      ));
  end if;
end $$;

-- 2. Role + registered_version constraints --------------------------------------
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_role_check') then
    alter table public.profiles drop constraint profiles_role_check;
  end if;
  alter table public.profiles
    add constraint profiles_role_check
    check (role in ('Pupil','Student','Professional','Adult'));
end $$;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'profiles_registered_version_check') then
    alter table public.profiles drop constraint profiles_registered_version_check;
  end if;
  alter table public.profiles
    add constraint profiles_registered_version_check
    check (registered_version in ('school','college','careers','adult'));
end $$;

-- 3. Migrate legacy editions to the unified adult path -------------------------
-- College Years (registered_version = 'college')  → adult / 'College Student'
update public.profiles
   set registered_version = 'adult',
       role = 'Adult',
       path_classification = coalesce(path_classification, 'College Student')
 where registered_version = 'college';

-- Careers (registered_version = 'careers')        → adult / 'Professional'
update public.profiles
   set registered_version = 'adult',
       role = 'Adult',
       path_classification = coalesce(path_classification, 'Professional')
 where registered_version = 'careers';

-- Teen Path (registered_version = 'school') → fill classification from grade_level
update public.profiles
   set path_classification = case grade_level
     when 'middle' then 'Middle School'
     when 'high'   then 'High School'
     else path_classification
   end
 where registered_version = 'school'
   and path_classification is null;

-- 4. Keep handle_new_user trigger in sync (if you installed oauth_profile_provisioning.sql)
-- Make new OAuth profiles default to Adult Path; the app overwrites with the
-- real selection right after sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    display_name,
    first_name,
    last_name,
    avatar_url,
    auth_provider,
    role,
    registered_version
  ) values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      split_part(new.email, '@', 1)
    ),
    new.raw_user_meta_data->>'given_name',
    new.raw_user_meta_data->>'family_name',
    coalesce(
      new.raw_user_meta_data->>'avatar_url',
      new.raw_user_meta_data->>'picture'
    ),
    coalesce(new.raw_app_meta_data->>'provider', 'email'),
    'Adult',
    'adult'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
