-- =============================================================================
-- OAuth (Google / Apple) profile provisioning
-- Run this once in the Supabase SQL editor.
--
-- What it does:
--   1. Ensures a `profiles` row is created automatically the moment Supabase
--      Auth creates a new auth.users row (email/password, Google, or Apple).
--   2. Extracts display name + avatar from Google/Apple OAuth metadata.
--   3. Locks down `profiles` with RLS so a user can only read/update their own
--      row, but the auth trigger (SECURITY DEFINER) can still insert it.
--   4. Idempotent — safe to run multiple times.
-- =============================================================================

-- Make sure the profiles table exists (no-op if you already created it).
create table if not exists public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               text,
  display_name        text,
  first_name          text,
  last_name           text,
  avatar_url          text,
  role                text,
  registered_version  text,
  auth_provider       text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Add columns if the table predates this migration.
alter table public.profiles add column if not exists email          text;
alter table public.profiles add column if not exists display_name   text;
alter table public.profiles add column if not exists first_name     text;
alter table public.profiles add column if not exists last_name      text;
alter table public.profiles add column if not exists avatar_url     text;
alter table public.profiles add column if not exists auth_provider  text;
alter table public.profiles add column if not exists created_at     timestamptz not null default now();
alter table public.profiles add column if not exists updated_at     timestamptz not null default now();

-- ---------------------------------------------------------------------------
-- 1) Auto-provision profile on new auth user (Google / Apple / email)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta            jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  provider_name   text  := coalesce(new.raw_app_meta_data->>'provider', 'email');
  full_name_val   text  := coalesce(
                             meta->>'full_name',
                             meta->>'name',
                             nullif(trim(concat_ws(' ', meta->>'given_name', meta->>'family_name')), ''),
                             split_part(coalesce(new.email, ''), '@', 1)
                           );
  first_name_val  text  := coalesce(meta->>'given_name',  meta->>'first_name');
  last_name_val   text  := coalesce(meta->>'family_name', meta->>'last_name');
  avatar_val      text  := coalesce(meta->>'avatar_url',  meta->>'picture');
begin
  insert into public.profiles (
    id, email, display_name, first_name, last_name, avatar_url, auth_provider
  ) values (
    new.id,
    new.email,
    full_name_val,
    first_name_val,
    last_name_val,
    avatar_val,
    provider_name
  )
  on conflict (id) do update set
    email         = coalesce(excluded.email,         public.profiles.email),
    display_name  = coalesce(public.profiles.display_name, excluded.display_name),
    first_name    = coalesce(public.profiles.first_name,   excluded.first_name),
    last_name     = coalesce(public.profiles.last_name,    excluded.last_name),
    avatar_url    = coalesce(public.profiles.avatar_url,   excluded.avatar_url),
    auth_provider = coalesce(public.profiles.auth_provider, excluded.auth_provider),
    updated_at    = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2) Keep email / provider in sync if user later links Apple/Google
-- ---------------------------------------------------------------------------
create or replace function public.handle_user_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.profiles
     set email         = coalesce(new.email, public.profiles.email),
         auth_provider = coalesce(new.raw_app_meta_data->>'provider', public.profiles.auth_provider),
         updated_at    = now()
   where id = new.id;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update on auth.users
  for each row execute function public.handle_user_updated();

-- ---------------------------------------------------------------------------
-- 3) Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by owner" on public.profiles;
create policy "Profiles are viewable by owner"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 4) Backfill profiles for any auth.users that don't have one yet
-- ---------------------------------------------------------------------------
insert into public.profiles (id, email, display_name, first_name, last_name, avatar_url, auth_provider)
select
  u.id,
  u.email,
  coalesce(
    u.raw_user_meta_data->>'full_name',
    u.raw_user_meta_data->>'name',
    nullif(trim(concat_ws(' ', u.raw_user_meta_data->>'given_name', u.raw_user_meta_data->>'family_name')), ''),
    split_part(coalesce(u.email, ''), '@', 1)
  ),
  coalesce(u.raw_user_meta_data->>'given_name',  u.raw_user_meta_data->>'first_name'),
  coalesce(u.raw_user_meta_data->>'family_name', u.raw_user_meta_data->>'last_name'),
  coalesce(u.raw_user_meta_data->>'avatar_url',  u.raw_user_meta_data->>'picture'),
  coalesce(u.raw_app_meta_data->>'provider', 'email')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null;

-- Done.
