-- Bully Bucks: virtual currency tables and RPC functions

create table if not exists public.bully_bucks_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bully_bucks_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null,
  reason text not null,
  source text,
  idempotency_key text,
  metadata jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key)
);

create index if not exists idx_bully_bucks_ledger_user on public.bully_bucks_ledger (user_id, created_at desc);

alter table public.bully_bucks_ledger
  add column if not exists transaction_type text;

update public.bully_bucks_ledger
  set transaction_type = case when amount < 0 then 'debit' else 'credit' end
  where transaction_type is null;

alter table public.bully_bucks_ledger
  alter column transaction_type set default 'credit';

create table if not exists public.user_character_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  character_id text not null,
  character_name text,
  unlocked_at timestamptz not null default now(),
  unique (user_id, character_id)
);

create index if not exists idx_user_character_unlocks_user on public.user_character_unlocks (user_id);

-- RLS
alter table public.bully_bucks_wallets enable row level security;
alter table public.bully_bucks_ledger enable row level security;
alter table public.user_character_unlocks enable row level security;

drop policy if exists "wallets_select_self" on public.bully_bucks_wallets;
create policy "wallets_select_self" on public.bully_bucks_wallets
  for select using (auth.uid() = user_id);

drop policy if exists "ledger_select_self" on public.bully_bucks_ledger;
create policy "ledger_select_self" on public.bully_bucks_ledger
  for select using (auth.uid() = user_id);

drop policy if exists "unlocks_select_self" on public.user_character_unlocks;
create policy "unlocks_select_self" on public.user_character_unlocks
  for select using (auth.uid() = user_id);

-- Drop old function signatures (parameter names may have changed)
do $do$
begin
  -- credit_bully_bucks variants
  begin execute 'drop function if exists public.credit_bully_bucks(integer, text, text, text)'; exception when others then null; end;
  begin execute 'drop function if exists public.credit_bully_bucks(integer, text, text)'; exception when others then null; end;
  begin execute 'drop function if exists public.credit_bully_bucks(integer, text)'; exception when others then null; end;
  -- spend_bully_bucks variants
  begin execute 'drop function if exists public.spend_bully_bucks(integer, text, text, text)'; exception when others then null; end;
  begin execute 'drop function if exists public.spend_bully_bucks(integer, text, text)'; exception when others then null; end;
  begin execute 'drop function if exists public.spend_bully_bucks(integer, text)'; exception when others then null; end;
  -- unlock_bully_character variants
  begin execute 'drop function if exists public.unlock_bully_character(text, text, integer)'; exception when others then null; end;
  begin execute 'drop function if exists public.unlock_bully_character(text, text)'; exception when others then null; end;
  begin execute 'drop function if exists public.unlock_bully_character(text)'; exception when others then null; end;
  -- reward_battle_winner variants
  begin execute 'drop function if exists public.reward_battle_winner(uuid, text)'; exception when others then null; end;
  -- get_bully_bucks_balance
  begin execute 'drop function if exists public.get_bully_bucks_balance()'; exception when others then null; end;
end $do$;

-- Get balance
create or replace function public.get_bully_bucks_balance()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  bal integer;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  insert into public.bully_bucks_wallets (user_id, balance)
  values (uid, 0)
  on conflict (user_id) do nothing;

  select balance into bal from public.bully_bucks_wallets where user_id = uid;
  return coalesce(bal, 0);
end;
$$;

-- Safety note: Do not expose a generic credit_bully_bucks RPC to authenticated users. Purchased Bully Bucks must be redeemed through redeem_bully_bucks_purchase during testing or through RevenueCat webhook/service_role in production.

-- Spend (positive amount, deducts)
create or replace function public.spend_bully_bucks(
  p_amount integer,
  p_reason text,
  p_source text default null,
  p_idempotency_key text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_balance integer;
  new_balance integer;
  existing_id uuid;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount';
  end if;

  insert into public.bully_bucks_wallets (user_id, balance)
  values (uid, 0)
  on conflict (user_id) do nothing;

  if p_idempotency_key is not null then
    select id into existing_id from public.bully_bucks_ledger
      where user_id = uid and idempotency_key = p_idempotency_key
      limit 1;
    if existing_id is not null then
      select balance into new_balance from public.bully_bucks_wallets where user_id = uid;
      return coalesce(new_balance, 0);
    end if;
  end if;

  select balance into current_balance from public.bully_bucks_wallets where user_id = uid for update;
  if coalesce(current_balance, 0) < p_amount then
    raise exception 'insufficient_balance';
  end if;

  update public.bully_bucks_wallets
    set balance = balance - p_amount, updated_at = now()
    where user_id = uid
    returning balance into new_balance;

  insert into public.bully_bucks_ledger (user_id, amount, reason, source, idempotency_key, transaction_type)
  values (uid, -p_amount, p_reason, p_source, p_idempotency_key, 'debit');

  return new_balance;
end;
$$;

-- Unlock a character (spends 15)
create or replace function public.unlock_bully_character(
  p_character_id text,
  p_character_name text default null,
  p_cost integer default 15
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_balance integer;
  new_balance integer;
  already_unlocked boolean;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;

  select exists (
    select 1 from public.user_character_unlocks
    where user_id = uid and character_id = p_character_id
  ) into already_unlocked;

  if already_unlocked then
    select balance into new_balance from public.bully_bucks_wallets where user_id = uid;
    return jsonb_build_object('balance', coalesce(new_balance, 0), 'already_unlocked', true);
  end if;

  insert into public.bully_bucks_wallets (user_id, balance)
  values (uid, 0)
  on conflict (user_id) do nothing;

  select balance into current_balance from public.bully_bucks_wallets where user_id = uid for update;
  if coalesce(current_balance, 0) < p_cost then
    raise exception 'insufficient_balance';
  end if;

  update public.bully_bucks_wallets
    set balance = balance - p_cost, updated_at = now()
    where user_id = uid
    returning balance into new_balance;

  insert into public.bully_bucks_ledger (user_id, amount, reason, source, idempotency_key, transaction_type)
  values (uid, -p_cost, 'character_unlock', p_character_id, 'unlock_' || p_character_id, 'debit');

  insert into public.user_character_unlocks (user_id, character_id, character_name)
  values (uid, p_character_id, p_character_name)
  on conflict (user_id, character_id) do nothing;

  return jsonb_build_object('balance', new_balance, 'already_unlocked', false);
end;
$$;

-- Battle rewards are validated server-side. The client cannot choose an arbitrary winner.
create or replace function public.reward_battle_winner(
  p_winner_user_id uuid,
  p_battle_id text
)
returns integer
language plpgsql
security definer
set search_path = public
as $reward_battle_winner$
declare
  uid uuid := auth.uid();
  battle_uuid uuid;
  calculated_winner_user_id text;
  completed_participant_count integer;
  new_balance integer;
  existing_id uuid;
  idem_key text;
begin
  if uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_winner_user_id is null then
    raise exception 'invalid_winner';
  end if;
  if p_battle_id is null or btrim(p_battle_id) = '' then
    raise exception 'invalid_battle_id';
  end if;

  begin
    battle_uuid := p_battle_id::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid_battle_id';
  end;

  idem_key := 'battle_win_' || battle_uuid::text;

  perform 1
    from public.battles
    where id = battle_uuid
    for update;
  if not found then
    raise exception 'battle_not_found';
  end if;

  if not exists (
    select 1
    from public.battle_participants
    where battle_id = battle_uuid
      and user_id = uid::text
  ) then
    raise exception 'caller_not_participant';
  end if;

  if not exists (
    select 1
    from public.battle_participants
    where battle_id = battle_uuid
      and user_id = p_winner_user_id::text
  ) then
    raise exception 'winner_not_participant';
  end if;

  select count(*) into completed_participant_count
    from public.battle_participants
    where battle_id = battle_uuid
      and status = 'completed';

  if coalesce(completed_participant_count, 0) < 2 then
    raise exception 'not_enough_completed_participants';
  end if;

  select user_id into calculated_winner_user_id
    from public.battle_participants
    where battle_id = battle_uuid
      and status = 'completed'
      and score is not null
    order by score desc, time_taken_seconds asc nulls last, completed_at asc nulls last, user_id asc
    limit 1;

  if calculated_winner_user_id is null then
    raise exception 'winner_could_not_be_calculated';
  end if;

  if calculated_winner_user_id <> p_winner_user_id::text then
    raise exception 'winner_mismatch';
  end if;

  select id into existing_id
    from public.bully_bucks_ledger
    where user_id = p_winner_user_id
      and idempotency_key = idem_key
    limit 1;
  if existing_id is not null then
    select balance into new_balance
      from public.bully_bucks_wallets
      where user_id = p_winner_user_id;
    return coalesce(new_balance, 0);
  end if;

  insert into public.bully_bucks_wallets (user_id, balance)
  values (p_winner_user_id, 0)
  on conflict (user_id) do nothing;

  update public.bully_bucks_wallets
    set balance = balance + 1, updated_at = now()
    where user_id = p_winner_user_id
    returning balance into new_balance;

  insert into public.bully_bucks_ledger (user_id, amount, reason, source, idempotency_key, transaction_type)
  values (p_winner_user_id, 1, 'battle_win_reward', battle_uuid::text, idem_key, 'credit');

  update public.battles
    set winner_id = p_winner_user_id::text,
        status = 'completed',
        completed_at = coalesce(completed_at, now())
    where id = battle_uuid;

  return new_balance;
end;
$reward_battle_winner$;

revoke execute on function public.reward_battle_winner(uuid, text) from anon;
revoke execute on function public.reward_battle_winner(uuid, text) from public;
grant execute on function public.get_bully_bucks_balance() to authenticated;
grant execute on function public.spend_bully_bucks(integer, text, text, text) to authenticated;
grant execute on function public.unlock_bully_character(text, text, integer) to authenticated;
grant execute on function public.reward_battle_winner(uuid, text) to authenticated;
