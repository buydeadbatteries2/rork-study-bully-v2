-- ============================================================
-- SQL Migration: Update Supabase for Unified Subscription Model
-- 
-- New model: 2 plans (Starter & Pro) shared across all editions
-- Users are separated by role/edition during registration,
-- but everyone selects either Starter or Pro.
-- ============================================================

-- 1. Add new columns to subscriptions table
ALTER TABLE subscriptions
  ADD COLUMN IF NOT EXISTS edition TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS revenuecat_product_id TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS offering_id TEXT DEFAULT 'study_bully_subscriptions';

-- 2. Add comment for clarity
COMMENT ON COLUMN subscriptions.edition IS 'The edition this subscription is associated with: school_age, college_years, or careers. Derived from the user profile registered_version.';
COMMENT ON COLUMN subscriptions.revenuecat_product_id IS 'The RevenueCat product identifier for this subscription (e.g., study_bully_starter, study_bully_pro).';
COMMENT ON COLUMN subscriptions.offering_id IS 'The RevenueCat offering this subscription belongs to. Default: study_bully_subscriptions.';

-- 3. Migrate legacy plan values to unified plan names
-- Convert old edition-specific plans to just "starter" or "pro"
UPDATE subscriptions
SET plan = 'starter'
WHERE plan IN ('school_age_starter', 'college_years_starter', 'careers_starter');

UPDATE subscriptions
SET plan = 'pro'
WHERE plan IN ('school_age_pro', 'college_years_pro', 'careers_pro');

-- 4. Ensure tier column matches plan
UPDATE subscriptions
SET tier = plan
WHERE tier IS DISTINCT FROM plan;

-- 5. Backfill the edition column from the user's profile registered_version
UPDATE subscriptions s
SET edition = CASE
  WHEN p.registered_version = 'school' THEN 'school_age'
  WHEN p.registered_version = 'college' THEN 'college_years'
  WHEN p.registered_version = 'careers' THEN 'careers'
  ELSE 'college_years'
END
FROM profiles p
WHERE s.user_id = p.id
  AND s.edition IS NULL;

-- 6. Backfill revenuecat_product_id based on current plan
UPDATE subscriptions
SET revenuecat_product_id = CASE
  WHEN plan = 'pro' THEN 'study_bully_pro'
  WHEN plan = 'starter' THEN 'study_bully_starter'
  ELSE 'study_bully_starter'
END
WHERE revenuecat_product_id IS NULL;

-- 7. Normalize any "cancelled" status to "canceled" (consistent spelling)
UPDATE subscriptions
SET status = 'canceled'
WHERE status = 'cancelled';

-- 8. Create index for faster admin queries by edition
CREATE INDEX IF NOT EXISTS idx_subscriptions_edition ON subscriptions (edition);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan ON subscriptions (plan);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions (status);

-- 9. Create a view for admin dashboard subscription analytics
CREATE OR REPLACE VIEW admin_subscription_summary AS
SELECT
  s.id,
  s.user_id,
  p.email AS user_email,
  p.display_name,
  p.registered_version,
  p.registered_versions,
  s.plan,
  s.tier,
  s.edition,
  s.status,
  s.renewal_date,
  s.max_devices,
  s.free_access,
  s.revenuecat_product_id,
  s.offering_id,
  s.created_at,
  s.updated_at,
  CASE
    WHEN p.registered_versions IS NOT NULL AND array_length(p.registered_versions, 1) > 1
    THEN TRUE
    ELSE FALSE
  END AS has_multiple_editions,
  COALESCE(p.registered_versions, ARRAY[p.registered_version]) AS all_editions
FROM subscriptions s
LEFT JOIN profiles p ON s.user_id = p.id
ORDER BY s.created_at DESC;

-- 10. Ensure profiles table has registered_versions column (array of versions)
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS registered_versions TEXT[] DEFAULT NULL;

-- 11. Backfill registered_versions for profiles that only have registered_version
UPDATE profiles
SET registered_versions = ARRAY[registered_version]
WHERE registered_versions IS NULL
  AND registered_version IS NOT NULL;

-- 12. Add is_disabled and banned_until columns to profiles if not present
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS is_disabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ DEFAULT NULL;

-- ============================================================
-- Summary of changes:
--
-- subscriptions table:
--   + edition (TEXT) - which app edition this sub is for
--   + revenuecat_product_id (TEXT) - RC product ID
--   + offering_id (TEXT) - RC offering ID (default: study_bully_subscriptions)
--   ~ plan - migrated from edition-specific to unified (starter/pro)
--   ~ tier - synced with plan
--   ~ status - normalized cancelled -> canceled
--
-- profiles table:
--   + registered_versions (TEXT[]) - all editions user is registered for
--   + is_disabled (BOOLEAN) - admin disable flag
--   + banned_until (TIMESTAMPTZ) - temporary ban expiry
--
-- New view: admin_subscription_summary - prejoined sub + profile data
-- New indexes: edition, plan, status on subscriptions
-- ============================================================
