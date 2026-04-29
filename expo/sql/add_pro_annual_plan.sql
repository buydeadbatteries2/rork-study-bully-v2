-- ============================================================
-- SQL Migration: Add Pro Annual Plan Support
--
-- Adds pro_annual as a valid plan/tier value across all relevant
-- tables. Also adds PDF download tracking (one per day per user)
-- and a billing_period column to distinguish monthly vs annual.
--
-- RevenueCat Product IDs:
--   iOS:     study_bully_pro_annual_plan
--   Testing: pro_annual_test
--   Price:   $59.99 / year
-- ============================================================

-- ============================================================
-- 1. app_subscriptions: add billing_period column
-- ============================================================
ALTER TABLE public.app_subscriptions
  ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly'
    CHECK (billing_period IN ('monthly', 'annual'));

COMMENT ON COLUMN public.app_subscriptions.billing_period IS
  'Billing frequency for the subscription: monthly or annual.';

-- ============================================================
-- 2. subscriptions (legacy table): add billing_period column
-- ============================================================
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly'
    CHECK (billing_period IN ('monthly', 'annual'));

COMMENT ON COLUMN public.subscriptions.billing_period IS
  'Billing frequency for the subscription: monthly or annual.';

-- ============================================================
-- 3. Backfill billing_period for existing pro_annual rows
--    (in case any were inserted before this migration)
-- ============================================================
UPDATE public.app_subscriptions
SET billing_period = 'annual'
WHERE plan IN ('pro_annual')
  AND billing_period = 'monthly';

UPDATE public.subscriptions
SET billing_period = 'annual'
WHERE plan IN ('pro_annual')
  AND billing_period = 'monthly';

-- ============================================================
-- 4. quiz_image_cache: update CHECK to allow pro_annual
--    (DROP the old constraint and add a new one)
-- ============================================================
ALTER TABLE public.quiz_image_cache
  DROP CONSTRAINT IF EXISTS quiz_image_cache_plan_check;

ALTER TABLE public.quiz_image_cache
  ADD CONSTRAINT quiz_image_cache_plan_check
    CHECK (plan IN ('starter', 'pro', 'pro_annual'));

-- ============================================================
-- 5. usage_tracking: add pdf_download as a valid usage_type
--    (DROP the old check and recreate with the new value)
-- ============================================================
ALTER TABLE public.usage_tracking
  DROP CONSTRAINT IF EXISTS usage_tracking_usage_type_check;

ALTER TABLE public.usage_tracking
  ADD CONSTRAINT usage_tracking_usage_type_check
    CHECK (usage_type IN ('counselor_message', 'capture', 'pdf_download'));

-- Index for daily PDF download lookups
CREATE INDEX IF NOT EXISTS idx_usage_tracking_pdf_day
  ON public.usage_tracking (user_id, usage_type, day_key)
  WHERE usage_type = 'pdf_download';

-- ============================================================
-- 6. Update admin_subscription_summary view to include
--    billing_period and recognise pro_annual plan
-- ============================================================
CREATE OR REPLACE VIEW public.admin_subscription_summary AS
SELECT
  s.id,
  s.user_id,
  p.email                                      AS user_email,
  p.display_name,
  p.registered_version,
  s.plan,
  s.tier,
  s.edition,
  s.billing_period,
  s.status,
  s.renewal_date,
  s.access_until,
  s.max_devices,
  s.free_access,
  s.revenuecat_product_id,
  s.offering_id,
  s.created_at,
  s.updated_at,
  CASE
    WHEN s.plan = 'pro_annual' THEN 'Pro Annual ($59.99/yr)'
    WHEN s.plan = 'pro'        THEN 'Pro (monthly)'
    WHEN s.plan = 'starter'    THEN 'Starter'
    ELSE s.plan
  END                                          AS plan_label,
  -- Flag users whose annual plan expires within 30 days
  CASE
    WHEN s.plan = 'pro_annual'
     AND s.access_until IS NOT NULL
     AND s.access_until <= now() + INTERVAL '30 days'
    THEN TRUE
    ELSE FALSE
  END                                          AS annual_expiring_soon
FROM public.subscriptions s
LEFT JOIN public.profiles p ON s.user_id = p.id
ORDER BY s.created_at DESC;

-- ============================================================
-- 7. Helper function: check if a user can download PDF today
--    Returns TRUE if the user has NOT yet downloaded today.
-- ============================================================
CREATE OR REPLACE FUNCTION public.can_download_pdf_today(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  today_key TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  download_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO download_count
  FROM public.usage_tracking
  WHERE user_id    = p_user_id
    AND usage_type = 'pdf_download'
    AND day_key    = today_key;

  RETURN download_count = 0;
END;
$$;

-- ============================================================
-- 8. Helper function: record a PDF download for a user today.
--    Returns FALSE (and does nothing) if they already downloaded.
-- ============================================================
CREATE OR REPLACE FUNCTION public.record_pdf_download(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  today_key  TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD');
  month_key  TEXT := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
  can_dl     BOOLEAN;
BEGIN
  can_dl := public.can_download_pdf_today(p_user_id);

  IF NOT can_dl THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.usage_tracking (user_id, usage_type, month_key, day_key)
  VALUES (p_user_id, 'pdf_download', month_key, today_key);

  RETURN TRUE;
END;
$$;

-- ============================================================
-- Summary of changes:
--
-- app_subscriptions table:
--   + billing_period (TEXT, default 'monthly') — monthly | annual
--
-- subscriptions table:
--   + billing_period (TEXT, default 'monthly') — monthly | annual
--
-- quiz_image_cache table:
--   ~ plan CHECK updated to include 'pro_annual'
--
-- usage_tracking table:
--   ~ usage_type CHECK updated to include 'pdf_download'
--   + index on (user_id, usage_type, day_key) for pdf_download
--
-- admin_subscription_summary view:
--   + billing_period column
--   + plan_label computed column (human-readable)
--   + annual_expiring_soon flag (true when annual expires in ≤30 days)
--
-- New functions:
--   can_download_pdf_today(uuid) → BOOLEAN
--   record_pdf_download(uuid)    → BOOLEAN
-- ============================================================
