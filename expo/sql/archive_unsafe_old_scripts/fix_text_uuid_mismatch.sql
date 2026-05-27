-- ============================================================
-- SQL Fix: Resolve text = uuid type mismatch
--
-- Problem: subscriptions.user_id and transactions.user_id are TEXT type,
-- but profiles.id is UUID type. JOINs and comparisons fail with:
--   "operator does not exist: text = uuid"
--
-- Solution: Cast user_id to uuid in JOINs, or cast profiles.id to text.
-- We'll use explicit casts in the view and update RLS policies.
--
-- Run this in the Supabase SQL Editor.
-- ============================================================

-- =====================
-- Option A: ALTER columns to uuid (RECOMMENDED if tables are empty or small)
-- If your subscriptions.user_id and transactions.user_id store UUID strings,
-- convert them to actual uuid type for consistency with profiles.id
-- =====================

-- Convert subscriptions.user_id from text to uuid
ALTER TABLE public.subscriptions
  ALTER COLUMN user_id TYPE uuid USING user_id::uuid;

-- Convert transactions.user_id from text to uuid
ALTER TABLE public.transactions
  ALTER COLUMN user_id TYPE uuid USING user_id::uuid;

-- =====================
-- Recreate RLS policies with correct types (no more ::text cast needed)
-- =====================

-- SUBSCRIPTIONS
DROP POLICY IF EXISTS "Allow users read own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users read own subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow users insert own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users insert own subscriptions"
  ON public.subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow users update own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users update own subscriptions"
  ON public.subscriptions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow service role read all subscriptions" ON public.subscriptions;
CREATE POLICY "Allow service role read all subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO service_role
  USING (true);

DROP POLICY IF EXISTS "Allow anon read all subscriptions" ON public.subscriptions;
CREATE POLICY "Allow anon read all subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO anon
  USING (true);

-- TRANSACTIONS
DROP POLICY IF EXISTS "Allow users read own transactions" ON public.transactions;
CREATE POLICY "Allow users read own transactions"
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow users insert own transactions" ON public.transactions;
CREATE POLICY "Allow users insert own transactions"
  ON public.transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Allow service role read all transactions" ON public.transactions;
CREATE POLICY "Allow service role read all transactions"
  ON public.transactions
  FOR SELECT
  TO service_role
  USING (true);

DROP POLICY IF EXISTS "Allow anon read all transactions" ON public.transactions;
CREATE POLICY "Allow anon read all transactions"
  ON public.transactions
  FOR SELECT
  TO anon
  USING (true);

-- =====================
-- Recreate the admin_subscription_summary view (JOIN now works: uuid = uuid)
-- =====================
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

-- =====================
-- Verify the fix
-- =====================
-- Run this after to confirm:
--   SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_name IN ('subscriptions', 'transactions') AND column_name = 'user_id';
-- Both should show 'uuid' now.
