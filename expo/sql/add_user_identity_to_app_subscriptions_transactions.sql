-- ============================================================
-- SQL Migration: Add user identity columns to app_subscriptions
-- and app_transactions, then backfill from profiles
-- ============================================================

ALTER TABLE public.app_subscriptions
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;

ALTER TABLE public.app_transactions
  ADD COLUMN IF NOT EXISTS user_name TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE public.app_subscriptions AS subscription
SET
  user_name = COALESCE(NULLIF(profile.display_name, ''), split_part(profile.email, '@', 1)),
  email = profile.email
FROM public.profiles AS profile
WHERE profile.id = subscription.user_id
  AND (subscription.user_name IS NULL OR subscription.email IS NULL);

UPDATE public.app_transactions AS transaction
SET
  user_name = COALESCE(NULLIF(profile.display_name, ''), split_part(profile.email, '@', 1)),
  email = profile.email
FROM public.profiles AS profile
WHERE profile.id = transaction.user_id
  AND (transaction.user_name IS NULL OR transaction.email IS NULL);

COMMENT ON COLUMN public.app_subscriptions.user_name IS 'Cached username/display name for the subscription owner.';
COMMENT ON COLUMN public.app_subscriptions.email IS 'Cached email address for the subscription owner.';
COMMENT ON COLUMN public.app_transactions.user_name IS 'Cached username/display name for the transaction owner.';
COMMENT ON COLUMN public.app_transactions.email IS 'Cached email address for the transaction owner.';
