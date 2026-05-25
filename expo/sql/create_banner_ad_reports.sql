-- =============================================================================
-- Banner ad reports
--
-- Lets teen (13-17 / school edition) users report offensive content on banner
-- ads. Stores one report per (ad, reporter) pair, exposes a SECURITY DEFINER
-- RPC `report_banner_ad` for safe client-side submission, and locks down the
-- table with RLS so users can only see their own reports while admins can
-- moderate everything.
--
-- Safe to run multiple times: every statement is idempotent.
-- =============================================================================

-- ---- Table -------------------------------------------------------------------
create table if not exists public.banner_ad_reports (
  id uuid primary key default gen_random_uuid(),
  ad_id text not null references public.banner_ads(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  constraint banner_ad_reports_reason_check check (
    reason in (
      'inappropriate',
      'bullying',
      'harassment',
      'hate_speech',
      'spam',
      'other'
    )
  ),
  constraint banner_ad_reports_status_check check (
    status in ('pending', 'reviewed', 'dismissed', 'actioned')
  ),
  constraint banner_ad_reports_details_length check (
    details is null or char_length(details) <= 2000
  ),
  constraint banner_ad_reports_unique_per_user unique (ad_id, reporter_user_id)
);

create index if not exists banner_ad_reports_ad_id_idx
  on public.banner_ad_reports (ad_id);

create index if not exists banner_ad_reports_status_idx
  on public.banner_ad_reports (status);

create index if not exists banner_ad_reports_created_at_idx
  on public.banner_ad_reports (created_at desc);

-- ---- RLS ---------------------------------------------------------------------
alter table public.banner_ad_reports enable row level security;

-- Reporters can see their own reports.
drop policy if exists "banner_ad_reports_select_own"
  on public.banner_ad_reports;
create policy "banner_ad_reports_select_own"
  on public.banner_ad_reports
  for select
  to authenticated
  using (reporter_user_id = auth.uid());

-- Inserts go through the SECURITY DEFINER RPC below, but we still allow
-- direct authenticated inserts as long as the reporter matches auth.uid().
drop policy if exists "banner_ad_reports_insert_self"
  on public.banner_ad_reports;
create policy "banner_ad_reports_insert_self"
  on public.banner_ad_reports
  for insert
  to authenticated
  with check (reporter_user_id = auth.uid());

-- No direct update / delete from clients. Admin moderation should happen via
-- the service role or a dedicated RPC.
drop policy if exists "banner_ad_reports_no_update"
  on public.banner_ad_reports;
drop policy if exists "banner_ad_reports_no_delete"
  on public.banner_ad_reports;

-- ---- RPC: report_banner_ad ---------------------------------------------------
-- SECURITY DEFINER so we can guarantee server-side validation, dedupe, and
-- consistent error messages regardless of RLS edge cases.
-- Drop any previous signature(s) so we can change the parameter type cleanly.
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
  v_ad_exists boolean;
  v_row public.banner_ad_reports;
  v_clean_details text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  if p_ad_id is null then
    raise exception 'ad_id_required' using errcode = '22023';
  end if;

  if p_reason is null
     or p_reason not in (
       'inappropriate',
       'bullying',
       'harassment',
       'hate_speech',
       'spam',
       'other'
     )
  then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  select exists(select 1 from public.banner_ads b where b.id = p_ad_id)
    into v_ad_exists;

  if not v_ad_exists then
    raise exception 'ad_not_found' using errcode = '22023';
  end if;

  v_clean_details := nullif(btrim(coalesce(p_details, '')), '');
  if v_clean_details is not null and char_length(v_clean_details) > 2000 then
    v_clean_details := substr(v_clean_details, 1, 2000);
  end if;

  insert into public.banner_ad_reports (
    ad_id,
    reporter_user_id,
    reason,
    details,
    status
  )
  values (
    p_ad_id,
    v_uid,
    p_reason,
    v_clean_details,
    'pending'
  )
  on conflict (ad_id, reporter_user_id)
  do update set
    reason = excluded.reason,
    details = excluded.details,
    -- Reset status so a re-report re-enters the moderation queue.
    status = 'pending',
    created_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.report_banner_ad(text, text, text) from public;
grant execute on function public.report_banner_ad(text, text, text) to authenticated;
