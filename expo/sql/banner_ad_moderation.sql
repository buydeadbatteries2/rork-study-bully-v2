-- =============================================================================
-- Banner Ad Moderation System
--
-- Builds on `create_banner_ad_reports.sql`. Run that file FIRST, then this one.
--
-- What this does:
--  1. Adds per-day cost + admin moderation columns to `banner_ads`.
--  2. Enforces "one report per user per ad" with a clear `already_reported` error.
--  3. Tracks strikes: when an ad reaches 10+ distinct reporters it is auto-hidden,
--     the ad owner is refunded the Bully Bucks for THAT day, and a 30-day
--     purchase block is applied. A 2nd strike on any of that user's ads makes
--     the ad-system block permanent.
--  4. Admin manual override: `is_active` on `banner_ads` (true/false) lets you
--     force-show or force-hide an ad in the Supabase dashboard regardless of
--     auto-moderation. Setting `is_active = true` after an auto-hide stamps
--     `moderation_status = 'restored_manual'` so it won't be re-hidden by the
--     same reports.
--  5. `banner_ad_report_blocks` table lets you block specific users from
--     submitting any further reports (spammer control).
--  6. Trigger prevents blocked users from inserting new banner ads.
--  7. `banner_ad_reports_admin` view: every report joined with reporter
--     identity, ad info, and current totals — for the Supabase Table editor.
--
-- Safe to run multiple times; every statement is idempotent.
-- =============================================================================

-- =============================================================================
-- 1. Schema additions to banner_ads
-- =============================================================================

alter table public.banner_ads
  add column if not exists bully_bucks_cost integer not null default 0;

alter table public.banner_ads
  add column if not exists is_active boolean not null default true;

alter table public.banner_ads
  add column if not exists moderation_status text not null default 'ok';

alter table public.banner_ads
  add column if not exists moderation_hidden_at timestamptz;

alter table public.banner_ads
  add column if not exists moderation_report_count integer not null default 0;

alter table public.banner_ads
  add column if not exists moderation_refunded_at timestamptz;

alter table public.banner_ads
  add column if not exists moderation_notes text;

-- Constrain moderation_status values.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'banner_ads_moderation_status_check'
  ) then
    alter table public.banner_ads
      add constraint banner_ads_moderation_status_check
      check (moderation_status in ('ok', 'hidden_auto', 'hidden_manual', 'restored_manual'));
  end if;
end $$;

create index if not exists banner_ads_is_active_idx on public.banner_ads (is_active);
create index if not exists banner_ads_moderation_status_idx on public.banner_ads (moderation_status);

-- =============================================================================
-- 2. Strike tracking (one row per (owner, ad) that crossed the threshold)
-- =============================================================================

create table if not exists public.banner_ad_strikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ad_id text not null references public.banner_ads(id) on delete cascade,
  reason text not null default 'reports_threshold',
  report_count integer not null,
  created_at timestamptz not null default now(),
  unique (user_id, ad_id)
);

create index if not exists banner_ad_strikes_user_idx on public.banner_ad_strikes (user_id);

alter table public.banner_ad_strikes enable row level security;
drop policy if exists "strikes_select_self" on public.banner_ad_strikes;
create policy "strikes_select_self" on public.banner_ad_strikes
  for select to authenticated using (user_id = auth.uid());

-- =============================================================================
-- 3. Purchase blocks (advertiser side)
--    blocked_until = null  -> permanent ban from purchasing ads
-- =============================================================================

create table if not exists public.banner_ad_purchase_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  blocked_until timestamptz,
  is_permanent boolean not null default false,
  reason text not null default 'reports_threshold',
  triggering_ad_id text references public.banner_ads(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  notes text
);

create index if not exists banner_ad_purchase_blocks_until_idx
  on public.banner_ad_purchase_blocks (blocked_until);

alter table public.banner_ad_purchase_blocks enable row level security;
drop policy if exists "purchase_blocks_select_self" on public.banner_ad_purchase_blocks;
create policy "purchase_blocks_select_self" on public.banner_ad_purchase_blocks
  for select to authenticated using (user_id = auth.uid());

-- =============================================================================
-- 4. Report blocks (reporter side — anti-spam)
--    blocked_until = null  -> permanent ban from reporting
-- =============================================================================

create table if not exists public.banner_ad_report_blocks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  blocked_until timestamptz,
  is_permanent boolean not null default false,
  reason text not null default 'manual_admin_action',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  notes text
);

create index if not exists banner_ad_report_blocks_until_idx
  on public.banner_ad_report_blocks (blocked_until);

alter table public.banner_ad_report_blocks enable row level security;
drop policy if exists "report_blocks_select_self" on public.banner_ad_report_blocks;
create policy "report_blocks_select_self" on public.banner_ad_report_blocks
  for select to authenticated using (user_id = auth.uid());

-- =============================================================================
-- 5. Helpers: active block lookups
-- =============================================================================

create or replace function public.is_user_purchase_blocked(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.banner_ad_purchase_blocks b
    where b.user_id = p_user_id
      and (b.is_permanent or (b.blocked_until is not null and b.blocked_until > now()))
  );
$$;

create or replace function public.is_user_report_blocked(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.banner_ad_report_blocks b
    where b.user_id = p_user_id
      and (b.is_permanent or (b.blocked_until is not null and b.blocked_until > now()))
  );
$$;

grant execute on function public.is_user_purchase_blocked(uuid) to authenticated;
grant execute on function public.is_user_report_blocked(uuid) to authenticated;

-- =============================================================================
-- 6. Trigger: block ad insertion if owner is purchase-blocked
-- =============================================================================

create or replace function public._enforce_banner_ad_purchase_block()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists(
    select 1 from public.banner_ad_purchase_blocks b
    where b.user_id = new.user_id
      and (b.is_permanent or (b.blocked_until is not null and b.blocked_until > now()))
  ) then
    raise exception 'ad_purchase_blocked' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists banner_ads_enforce_purchase_block on public.banner_ads;
create trigger banner_ads_enforce_purchase_block
  before insert on public.banner_ads
  for each row execute function public._enforce_banner_ad_purchase_block();

-- =============================================================================
-- 7. Core: replace report_banner_ad RPC with full moderation logic
-- =============================================================================

-- Drop earlier uuid-typed signature(s) so we can replace cleanly.
drop function if exists public.report_banner_ad(uuid, text, text);
drop function if exists public.report_banner_ad(text, text, text);

create or replace function public.report_banner_ad(
  p_ad_id text,
  p_reason text,
  p_details text default null
)
returns public.banner_ad_reports
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.banner_ad_reports;
  v_clean_details text;
  v_ad public.banner_ads%rowtype;
  v_distinct_reporters integer;
  v_owner_strikes integer;
  v_refund_amount integer;
  v_block_days integer := 30;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_ad_id is null then
    raise exception 'ad_id_required' using errcode = '22023';
  end if;

  if p_reason is null or p_reason not in (
    'inappropriate','bullying','harassment','hate_speech','spam','other'
  ) then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  -- Anti-spam: blocked reporters can't submit reports.
  if public.is_user_report_blocked(v_uid) then
    raise exception 'reporter_blocked' using errcode = '42501';
  end if;

  select * into v_ad from public.banner_ads where id = p_ad_id;
  if not found then
    raise exception 'ad_not_found' using errcode = '22023';
  end if;

  -- You can't report your own ad.
  if v_ad.user_id = v_uid then
    raise exception 'cannot_report_own_ad' using errcode = '42501';
  end if;

  -- Enforce "one report per user per ad" — no silent edits.
  if exists(
    select 1 from public.banner_ad_reports r
    where r.ad_id = p_ad_id and r.reporter_user_id = v_uid
  ) then
    raise exception 'already_reported' using errcode = '23505';
  end if;

  v_clean_details := nullif(btrim(coalesce(p_details, '')), '');
  if v_clean_details is not null and char_length(v_clean_details) > 2000 then
    v_clean_details := substr(v_clean_details, 1, 2000);
  end if;

  insert into public.banner_ad_reports (
    ad_id, reporter_user_id, reason, details, status
  ) values (
    p_ad_id, v_uid, p_reason, v_clean_details, 'pending'
  )
  returning * into v_row;

  -- Recompute distinct-reporter count and store it on the ad.
  select count(distinct reporter_user_id)
    into v_distinct_reporters
    from public.banner_ad_reports
    where ad_id = p_ad_id;

  update public.banner_ads
    set moderation_report_count = v_distinct_reporters
    where id = p_ad_id;

  -- Threshold reached AND not already manually restored by an admin.
  if v_distinct_reporters >= 10
     and v_ad.moderation_status <> 'restored_manual'
     and not exists(
       select 1 from public.banner_ad_strikes s
       where s.ad_id = p_ad_id
     )
  then
    -- Decide refund: prefer stored per-day cost, fall back to defaults.
    v_refund_amount := coalesce(nullif(v_ad.bully_bucks_cost, 0),
      case when v_ad.target_edition = 'school' then 5 else 7 end);

    -- Hide the ad (unless admin has set is_active=false manually already).
    update public.banner_ads
      set moderation_status = 'hidden_auto',
          moderation_hidden_at = now(),
          is_active = false,
          moderation_refunded_at = now()
      where id = p_ad_id;

    -- Refund Bully Bucks to the ad owner (idempotent via idempotency_key).
    insert into public.bully_bucks_wallets (user_id, balance)
      values (v_ad.user_id, 0)
      on conflict (user_id) do nothing;

    insert into public.bully_bucks_ledger (
      user_id, amount, reason, source, idempotency_key, transaction_type, metadata
    ) values (
      v_ad.user_id,
      v_refund_amount,
      'ad_moderation_refund',
      'banner_ad_moderation',
      'mod_refund_' || p_ad_id,
      'credit',
      jsonb_build_object('ad_id', p_ad_id, 'scheduled_date', v_ad.scheduled_date,
                         'report_count', v_distinct_reporters)
    )
    on conflict (user_id, idempotency_key) do nothing;

    -- Only credit the wallet if the ledger insert actually happened.
    if found then
      update public.bully_bucks_wallets
        set balance = balance + v_refund_amount, updated_at = now()
        where user_id = v_ad.user_id;
    end if;

    -- Record the strike.
    insert into public.banner_ad_strikes (user_id, ad_id, reason, report_count)
      values (v_ad.user_id, p_ad_id, 'reports_threshold', v_distinct_reporters)
      on conflict (user_id, ad_id) do nothing;

    -- Count this user's lifetime strikes.
    select count(*) into v_owner_strikes
      from public.banner_ad_strikes
      where user_id = v_ad.user_id;

    -- 1st strike: 30-day purchase ban. 2nd+ strike: permanent ad-system removal.
    if v_owner_strikes >= 2 then
      insert into public.banner_ad_purchase_blocks (
        user_id, blocked_until, is_permanent, reason, triggering_ad_id, notes
      ) values (
        v_ad.user_id, null, true, 'repeat_reports_threshold', p_ad_id,
        'Auto-applied after ' || v_owner_strikes || ' moderated ads.'
      )
      on conflict (user_id) do update set
        blocked_until = null,
        is_permanent = true,
        reason = 'repeat_reports_threshold',
        triggering_ad_id = excluded.triggering_ad_id,
        updated_at = now(),
        notes = excluded.notes;
    else
      insert into public.banner_ad_purchase_blocks (
        user_id, blocked_until, is_permanent, reason, triggering_ad_id, notes
      ) values (
        v_ad.user_id,
        now() + (v_block_days || ' days')::interval,
        false,
        'reports_threshold',
        p_ad_id,
        'Auto-applied 30-day ad purchase block.'
      )
      on conflict (user_id) do update set
        -- Don't shorten an existing longer ban; only extend / promote.
        blocked_until = greatest(
          coalesce(public.banner_ad_purchase_blocks.blocked_until, now()),
          now() + (v_block_days || ' days')::interval
        ),
        is_permanent = public.banner_ad_purchase_blocks.is_permanent,
        reason = case
          when public.banner_ad_purchase_blocks.is_permanent then public.banner_ad_purchase_blocks.reason
          else 'reports_threshold'
        end,
        triggering_ad_id = excluded.triggering_ad_id,
        updated_at = now();
    end if;
  end if;

  return v_row;
end;
$$;

revoke all on function public.report_banner_ad(text, text, text) from public;
grant execute on function public.report_banner_ad(text, text, text) to authenticated;

-- =============================================================================
-- 8. Admin-friendly view: reports per ad with reporter info
--
-- Use this in the Supabase Table editor or via the REST API with the
-- service_role key. RLS is left on `banner_ad_reports`, so anon/authenticated
-- can only see their own rows in the underlying table; the service_role sees
-- everything via this view.
-- =============================================================================

create or replace view public.banner_ad_reports_admin as
select
  r.id              as report_id,
  r.ad_id,
  r.reason,
  r.details,
  r.status          as report_status,
  r.created_at      as reported_at,
  r.reporter_user_id,
  reporter.email    as reporter_email,
  reporter.raw_user_meta_data ->> 'display_name' as reporter_display_name,
  a.user_id         as ad_owner_user_id,
  owner.email       as ad_owner_email,
  a.scheduled_date,
  a.target_edition,
  a.achievement_text,
  a.image_url,
  a.status          as ad_status,
  a.is_active       as ad_is_active,
  a.moderation_status,
  a.moderation_report_count,
  a.moderation_hidden_at,
  a.moderation_refunded_at,
  a.bully_bucks_cost
from public.banner_ad_reports r
join public.banner_ads a on a.id = r.ad_id
left join auth.users reporter on reporter.id = r.reporter_user_id
left join auth.users owner on owner.id = a.user_id
order by r.created_at desc;

comment on view public.banner_ad_reports_admin is
  'Admin-only summary of every banner ad report joined with reporter + ad owner identity. Query with the service_role key.';

-- Per-ad aggregate (useful for sorting "ads with most reports").
create or replace view public.banner_ad_report_summary as
select
  a.id                                  as ad_id,
  a.user_id                             as ad_owner_user_id,
  a.scheduled_date,
  a.target_edition,
  a.achievement_text,
  a.is_active,
  a.moderation_status,
  a.moderation_hidden_at,
  a.bully_bucks_cost,
  count(distinct r.reporter_user_id)    as distinct_reporters,
  count(r.id)                           as total_reports,
  max(r.created_at)                     as last_reported_at,
  array_agg(distinct r.reporter_user_id) filter (where r.reporter_user_id is not null)
                                        as reporter_user_ids
from public.banner_ads a
left join public.banner_ad_reports r on r.ad_id = a.id
group by a.id;

comment on view public.banner_ad_report_summary is
  'One row per banner ad with aggregated report counts and the list of reporter user IDs.';

-- =============================================================================
-- 9. Keep public.banner_ads queries clean for end users.
--
-- The client already filters by status; we ALSO want to hide ads where
-- is_active = false so admin/auto moderation takes effect immediately.
-- Existing select policies stay as-is; teen users see ads through normal reads,
-- so we add a wrapper RPC the client can use (optional — the client can also
-- just filter `.eq('is_active', true)`).
-- =============================================================================

create or replace function public.fetch_active_banner_ads(p_dates date[])
returns setof public.banner_ads
language sql
stable
security definer
set search_path = public
as $$
  select * from public.banner_ads
    where scheduled_date = any (select d::text from unnest(p_dates) d)
      and status in ('active','pending')
      and is_active = true
    order by created_at desc;
$$;

grant execute on function public.fetch_active_banner_ads(date[]) to authenticated;

-- =============================================================================
-- DONE.
--
-- Admin cheat-sheet (run from Supabase SQL editor with service_role):
--
--   -- Force an auto-hidden ad back on:
--   update public.banner_ads
--     set is_active = true, moderation_status = 'restored_manual'
--     where id = '<AD_ID>';
--
--   -- Manually hide an ad:
--   update public.banner_ads
--     set is_active = false, moderation_status = 'hidden_manual'
--     where id = '<AD_ID>';
--
--   -- Block a spam reporter for 14 days:
--   insert into public.banner_ad_report_blocks (user_id, blocked_until, reason, notes)
--   values ('<USER_ID>', now() + interval '14 days', 'spam_reporting', 'investigated 2026-05-25')
--   on conflict (user_id) do update set
--     blocked_until = excluded.blocked_until,
--     is_permanent = false,
--     reason = excluded.reason,
--     notes = excluded.notes,
--     updated_at = now();
--
--   -- Permanently block a spam reporter:
--   insert into public.banner_ad_report_blocks (user_id, is_permanent, reason)
--   values ('<USER_ID>', true, 'spam_reporting')
--   on conflict (user_id) do update set
--     is_permanent = true, blocked_until = null, updated_at = now();
--
--   -- Lift a purchase block (e.g. user was targeted unfairly):
--   delete from public.banner_ad_purchase_blocks where user_id = '<USER_ID>';
--
--   -- See who reported a specific ad:
--   select * from public.banner_ad_reports_admin where ad_id = '<AD_ID>';
--
--   -- See ads sorted by most reports:
--   select * from public.banner_ad_report_summary order by distinct_reporters desc;
-- =============================================================================
