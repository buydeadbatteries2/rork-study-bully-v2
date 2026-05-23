-- Permanent account deletion for the signed-in user.
-- Wipes every row owned by the user across all known tables and then
-- removes the auth.users row itself. Runs as SECURITY DEFINER so it can
-- reach auth.users; the function itself enforces that callers can only
-- delete their own account via auth.uid().

create or replace function public.delete_user_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  uid_text text;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  uid_text := uid::text;

  -- Bully Bucks
  begin delete from public.bully_bucks_ledger where user_id = uid; exception when undefined_table then null; end;
  begin delete from public.user_character_unlocks where user_id = uid; exception when undefined_table then null; end;
  begin delete from public.bully_bucks_wallets where user_id = uid; exception when undefined_table then null; end;

  -- Subscriptions / transactions metadata
  begin delete from public.app_transactions where user_id = uid; exception when undefined_table then null; end;
  begin delete from public.app_subscriptions where user_id = uid; exception when undefined_table then null; end;

  -- Usage tracking & image cache references
  begin delete from public.usage_tracking where user_id = uid; exception when undefined_table then null; end;

  -- Push tokens (user_id stored as TEXT)
  begin delete from public.user_push_tokens where user_id = uid_text; exception when undefined_table then null; end;

  -- Friends, battles, friend codes (user_id stored as TEXT)
  begin delete from public.battle_participants where user_id = uid_text; exception when undefined_table then null; end;
  begin
    delete from public.battles where creator_id = uid_text;
    -- Cleanup battles where the user was the sole remaining participant
    delete from public.battles b
      where not exists (select 1 from public.battle_participants p where p.battle_id = b.id);
  exception when undefined_table then null; end;
  begin
    delete from public.friends where user_id = uid_text or friend_id = uid_text;
  exception when undefined_table then null; end;
  begin delete from public.friend_codes where user_id = uid_text; exception when undefined_table then null; end;

  -- Banner ads created by user (best-effort; supports uuid or text user_id columns)
  begin execute 'delete from public.banner_ad_reactions where user_id::text = $1' using uid_text; exception when undefined_table then null; when others then null; end;
  begin execute 'delete from public.banner_ads where user_id::text = $1' using uid_text; exception when undefined_table then null; when others then null; end;

  -- User-owned quizzes / study sources, if such tables exist in this project
  begin execute 'delete from public.quizzes where user_id::text = $1' using uid_text; exception when undefined_table then null; when others then null; end;
  begin execute 'delete from public.study_sources where user_id::text = $1' using uid_text; exception when undefined_table then null; when others then null; end;
  begin execute 'delete from public.uploaded_files where user_id::text = $1' using uid_text; exception when undefined_table then null; when others then null; end;

  -- Profile
  begin delete from public.profiles where id = uid; exception when undefined_table then null; end;

  -- Finally remove the auth user. Any tables with ON DELETE CASCADE
  -- referencing auth.users(id) will be cleaned up automatically.
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_user_account() from public;
grant execute on function public.delete_user_account() to authenticated;
