-- ============================================================
-- SQL Migration: Simplify to Single-Version Access
--
-- Each registered user can only access the version they registered for.
-- Users cannot use their credentials to access another version.
-- Removes the registered_versions array and multi-edition concept.
-- ============================================================

-- 1. Drop the registered_versions column from profiles
-- Each user now only has a single registered_version
ALTER TABLE profiles
  DROP COLUMN IF EXISTS registered_versions;

-- 2. Update the admin_subscription_summary view to remove multi-edition references
CREATE OR REPLACE VIEW admin_subscription_summary AS
SELECT
  s.id,
  s.user_id,
  p.email AS user_email,
  p.display_name,
  p.registered_version,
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
  s.updated_at
FROM subscriptions s
LEFT JOIN profiles p ON s.user_id = p.id
ORDER BY s.created_at DESC;

-- 3. Ensure the edition column on subscriptions matches the user's single registered_version
UPDATE subscriptions s
SET edition = CASE
  WHEN p.registered_version = 'school' THEN 'school_age'
  WHEN p.registered_version = 'college' THEN 'college_years'
  WHEN p.registered_version = 'careers' THEN 'careers'
  ELSE 'college_years'
END
FROM profiles p
WHERE s.user_id = p.id;

-- 4. Add a unique constraint so each user can only have one subscription
-- (since they can only access one version)
-- Note: Only run this if you don't already have this constraint
-- ALTER TABLE subscriptions ADD CONSTRAINT unique_user_subscription UNIQUE (user_id);

-- 5. Ensure registered_version is NOT NULL for all profiles
UPDATE profiles
SET registered_version = 'college'
WHERE registered_version IS NULL;

-- 6. Add NOT NULL constraint to registered_version if not already set
-- ALTER TABLE profiles ALTER COLUMN registered_version SET NOT NULL;

-- ============================================================
-- Summary of changes:
--
-- profiles table:
--   - registered_versions (TEXT[]) REMOVED
--   ~ registered_version is now the single source of truth
--     for which version the user has access to
--
-- admin_subscription_summary view:
--   - Simplified to remove multi-edition fields
--   - No longer references registered_versions array
--
-- subscriptions table:
--   ~ edition column synced with user's registered_version
--
-- App behavior change:
--   - Users can only log into the version they registered for
--   - Attempting to log in to a different version shows an error
--   - To access a different version, user must create a new account
-- ============================================================
