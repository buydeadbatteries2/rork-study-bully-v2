-- ============================================================
-- SQL Migration: Fix RLS for app_subscriptions & app_transactions
--
-- Problem: The admin dashboard uses the Supabase anon key (no auth session),
-- so RLS policies that require auth.uid() = user_id block all reads.
-- This adds anon read-all and update policies so the admin dashboard
-- can view and manage all subscription/transaction data.
--
-- Run this in the Supabase SQL Editor.
-- ============================================================

-- =====================
-- APP_SUBSCRIPTIONS
-- =====================

-- Allow anon to read all app_subscriptions (admin dashboard)
DROP POLICY IF EXISTS "Allow anon read all app_subscriptions" ON public.app_subscriptions;
CREATE POLICY "Allow anon read all app_subscriptions"
  ON public.app_subscriptions
  FOR SELECT
  TO anon
  USING (true);

-- Allow anon to update all app_subscriptions (admin dashboard actions)
DROP POLICY IF EXISTS "Allow anon update all app_subscriptions" ON public.app_subscriptions;
CREATE POLICY "Allow anon update all app_subscriptions"
  ON public.app_subscriptions
  FOR UPDATE
  TO anon
  USING (true);

-- Allow anon to delete app_subscriptions (admin user deletion)
DROP POLICY IF EXISTS "Allow anon delete all app_subscriptions" ON public.app_subscriptions;
CREATE POLICY "Allow anon delete all app_subscriptions"
  ON public.app_subscriptions
  FOR DELETE
  TO anon
  USING (true);

-- Allow service_role full access to app_subscriptions
DROP POLICY IF EXISTS "Allow service_role all app_subscriptions" ON public.app_subscriptions;
CREATE POLICY "Allow service_role all app_subscriptions"
  ON public.app_subscriptions
  FOR ALL
  TO service_role
  USING (true);

-- =====================
-- APP_TRANSACTIONS
-- =====================

-- Allow anon to read all app_transactions (admin dashboard)
DROP POLICY IF EXISTS "Allow anon read all app_transactions" ON public.app_transactions;
CREATE POLICY "Allow anon read all app_transactions"
  ON public.app_transactions
  FOR SELECT
  TO anon
  USING (true);

-- Allow anon to update all app_transactions (admin dashboard)
DROP POLICY IF EXISTS "Allow anon update all app_transactions" ON public.app_transactions;
CREATE POLICY "Allow anon update all app_transactions"
  ON public.app_transactions
  FOR UPDATE
  TO anon
  USING (true);

-- Allow anon to delete app_transactions (admin user deletion)
DROP POLICY IF EXISTS "Allow anon delete all app_transactions" ON public.app_transactions;
CREATE POLICY "Allow anon delete all app_transactions"
  ON public.app_transactions
  FOR DELETE
  TO anon
  USING (true);

-- Allow service_role full access to app_transactions
DROP POLICY IF EXISTS "Allow service_role all app_transactions" ON public.app_transactions;
CREATE POLICY "Allow service_role all app_transactions"
  ON public.app_transactions
  FOR ALL
  TO service_role
  USING (true);

-- ============================================================
-- VERIFICATION: Run these to confirm policies are in place
--
-- Check RLS is enabled:
--   SELECT tablename, rowsecurity FROM pg_tables
--   WHERE schemaname = 'public' AND tablename IN ('app_subscriptions', 'app_transactions');
--
-- Check policies exist:
--   SELECT schemaname, tablename, policyname, permissive, roles, cmd
--   FROM pg_policies
--   WHERE tablename IN ('app_subscriptions', 'app_transactions');
-- ============================================================
