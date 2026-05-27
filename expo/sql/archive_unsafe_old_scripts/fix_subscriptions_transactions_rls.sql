-- ============================================================
-- SQL Migration: Enable RLS policies for subscriptions and transactions
--
-- Problem: Data from the app is not reaching Supabase because
-- Row Level Security is blocking inserts/updates on these tables.
-- Banner_ads works because it has proper RLS policies.
-- This script adds the same pattern for subscriptions and transactions.
--
-- Run this in the Supabase SQL Editor.
-- ============================================================

-- =====================
-- SUBSCRIPTIONS TABLE
-- =====================

-- Enable RLS (if not already enabled)
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read their own subscriptions
DROP POLICY IF EXISTS "Allow users read own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users read own subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = user_id);

-- Allow users to insert their own subscriptions
DROP POLICY IF EXISTS "Allow users insert own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users insert own subscriptions"
  ON public.subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = user_id);

-- Allow users to update their own subscriptions
DROP POLICY IF EXISTS "Allow users update own subscriptions" ON public.subscriptions;
CREATE POLICY "Allow users update own subscriptions"
  ON public.subscriptions
  FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = user_id);

-- Allow service role (admin dashboard) to read all subscriptions
DROP POLICY IF EXISTS "Allow service role read all subscriptions" ON public.subscriptions;
CREATE POLICY "Allow service role read all subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO service_role
  USING (true);

-- Allow anon to read all subscriptions (for admin dashboard using anon key)
-- Remove this if your admin dashboard uses service_role key instead
DROP POLICY IF EXISTS "Allow anon read all subscriptions" ON public.subscriptions;
CREATE POLICY "Allow anon read all subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO anon
  USING (true);

-- =====================
-- TRANSACTIONS TABLE
-- =====================

-- Enable RLS (if not already enabled)
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read their own transactions
DROP POLICY IF EXISTS "Allow users read own transactions" ON public.transactions;
CREATE POLICY "Allow users read own transactions"
  ON public.transactions
  FOR SELECT
  TO authenticated
  USING (auth.uid()::text = user_id);

-- Allow users to insert their own transactions
DROP POLICY IF EXISTS "Allow users insert own transactions" ON public.transactions;
CREATE POLICY "Allow users insert own transactions"
  ON public.transactions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid()::text = user_id);

-- Allow service role (admin dashboard) to read all transactions
DROP POLICY IF EXISTS "Allow service role read all transactions" ON public.transactions;
CREATE POLICY "Allow service role read all transactions"
  ON public.transactions
  FOR SELECT
  TO service_role
  USING (true);

-- Allow anon to read all transactions (for admin dashboard using anon key)
-- Remove this if your admin dashboard uses service_role key instead
DROP POLICY IF EXISTS "Allow anon read all transactions" ON public.transactions;
CREATE POLICY "Allow anon read all transactions"
  ON public.transactions
  FOR SELECT
  TO anon
  USING (true);

-- =====================
-- INDEXES for performance
-- =====================

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON public.subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);

-- =====================
-- Auto-update timestamps
-- =====================

-- Add updated_at column to subscriptions if not exists
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE OR REPLACE FUNCTION public.update_subscriptions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_subscriptions_updated_at();

-- ============================================================
-- VERIFICATION: Run these queries to confirm RLS is working
--
-- Check RLS is enabled:
--   SELECT tablename, rowsecurity FROM pg_tables
--   WHERE schemaname = 'public' AND tablename IN ('subscriptions', 'transactions');
--
-- Check policies exist:
--   SELECT schemaname, tablename, policyname, permissive, roles, cmd
--   FROM pg_policies
--   WHERE tablename IN ('subscriptions', 'transactions');
-- ============================================================
