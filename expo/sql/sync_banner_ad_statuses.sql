-- Run this in the Supabase SQL Editor to:
-- 1. Fix all current banner_ads statuses immediately
-- 2. Create an RPC function so the app can sync statuses automatically

-- ============================================
-- STEP 1: Fix all current entries right now
-- ============================================

-- Mark past ads as completed
UPDATE public.banner_ads
SET status = 'completed'
WHERE scheduled_date::date < CURRENT_DATE
  AND status IN ('pending', 'active');

-- Mark today's ads as active
UPDATE public.banner_ads
SET status = 'active'
WHERE scheduled_date::date = CURRENT_DATE
  AND status = 'pending';

-- Revert future ads incorrectly marked active back to pending
UPDATE public.banner_ads
SET status = 'pending'
WHERE scheduled_date::date > CURRENT_DATE
  AND status = 'active';

-- ============================================
-- STEP 2: Create RPC function for app to call
-- Uses SECURITY DEFINER to bypass RLS
-- ============================================

CREATE OR REPLACE FUNCTION public.sync_banner_ad_statuses(target_date DATE DEFAULT CURRENT_DATE)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  activated INT;
  completed INT;
  reverted INT;
BEGIN
  -- Activate today's pending ads
  WITH updated AS (
    UPDATE public.banner_ads
    SET status = 'active'
    WHERE scheduled_date::date = target_date
      AND status = 'pending'
    RETURNING id
  )
  SELECT COUNT(*) INTO activated FROM updated;

  -- Complete past ads
  WITH updated AS (
    UPDATE public.banner_ads
    SET status = 'completed'
    WHERE scheduled_date::date < target_date
      AND status IN ('pending', 'active')
    RETURNING id
  )
  SELECT COUNT(*) INTO completed FROM updated;

  -- Revert future ads marked active back to pending
  WITH updated AS (
    UPDATE public.banner_ads
    SET status = 'pending'
    WHERE scheduled_date::date > target_date
      AND status = 'active'
    RETURNING id
  )
  SELECT COUNT(*) INTO reverted FROM updated;

  RETURN json_build_object(
    'activated', activated,
    'completed', completed,
    'reverted', reverted
  );
END;
$$;
