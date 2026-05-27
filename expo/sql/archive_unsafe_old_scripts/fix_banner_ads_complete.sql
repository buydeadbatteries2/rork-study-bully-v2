-- COMPLETE FIX for banner_ads RLS and sync function
-- Run this ENTIRE script in the Supabase SQL Editor
-- This ensures all users (authenticated AND anonymous) can read banner ads

-- Step 1: Enable RLS
ALTER TABLE public.banner_ads ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop ALL existing SELECT policies to start clean
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE tablename = 'banner_ads' AND cmd = 'SELECT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.banner_ads', pol.policyname);
    RAISE NOTICE 'Dropped SELECT policy: %', pol.policyname;
  END LOOP;
END $$;

-- Step 3: Create SELECT policy for authenticated users
CREATE POLICY "banner_ads_authenticated_read"
  ON public.banner_ads
  FOR SELECT
  TO authenticated
  USING (true);

-- Step 4: Create SELECT policy for anonymous users (anon key)
CREATE POLICY "banner_ads_anon_read"
  ON public.banner_ads
  FOR SELECT
  TO anon
  USING (true);

-- Step 5: Ensure INSERT policy exists (users can insert their own ads)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'banner_ads' AND cmd = 'INSERT'
  ) THEN
    CREATE POLICY "banner_ads_insert_own"
      ON public.banner_ads
      FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid()::text = user_id::text);
  END IF;
END $$;

-- Step 6: Drop restrictive UPDATE policies and recreate with broader access
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE tablename = 'banner_ads' AND cmd = 'UPDATE'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.banner_ads', pol.policyname);
    RAISE NOTICE 'Dropped UPDATE policy: %', pol.policyname;
  END LOOP;
END $$;

-- Allow users to update their own ads
CREATE POLICY "banner_ads_update_own"
  ON public.banner_ads
  FOR UPDATE
  TO authenticated
  USING (auth.uid()::text = user_id::text);

-- Step 7: Create or replace the sync function with SECURITY DEFINER
-- This allows the function to bypass RLS and update ALL ads regardless of owner
CREATE OR REPLACE FUNCTION public.sync_banner_ad_statuses(target_date TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  activated_count INTEGER := 0;
  completed_count INTEGER := 0;
  reverted_count INTEGER := 0;
BEGIN
  -- Activate pending ads scheduled for today
  WITH activated AS (
    UPDATE public.banner_ads
    SET status = 'active'
    WHERE status = 'pending'
      AND scheduled_date = target_date::date
    RETURNING id
  )
  SELECT COUNT(*) INTO activated_count FROM activated;

  -- Complete expired ads (past dates)
  WITH completed AS (
    UPDATE public.banner_ads
    SET status = 'completed'
    WHERE status IN ('pending', 'active')
      AND scheduled_date < target_date::date
    RETURNING id
  )
  SELECT COUNT(*) INTO completed_count FROM completed;

  -- Revert future active ads back to pending
  WITH reverted AS (
    UPDATE public.banner_ads
    SET status = 'pending'
    WHERE status = 'active'
      AND scheduled_date > target_date::date
    RETURNING id
  )
  SELECT COUNT(*) INTO reverted_count FROM reverted;

  RETURN json_build_object(
    'activated', activated_count,
    'completed', completed_count,
    'reverted', reverted_count
  );
END;
$$;

-- Step 8: Fix banner_ad_reactions RLS too
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE tablename = 'banner_ad_reactions' AND cmd = 'SELECT'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.banner_ad_reactions', pol.policyname);
  END LOOP;
END $$;

ALTER TABLE public.banner_ad_reactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "banner_ad_reactions_read_all"
  ON public.banner_ad_reactions
  FOR SELECT
  TO authenticated, anon
  USING (true);

-- Ensure insert/update on reactions for authenticated users
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'banner_ad_reactions' AND cmd = 'INSERT'
  ) THEN
    CREATE POLICY "banner_ad_reactions_insert"
      ON public.banner_ad_reactions
      FOR INSERT
      TO authenticated
      WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'banner_ad_reactions' AND cmd = 'UPDATE'
  ) THEN
    CREATE POLICY "banner_ad_reactions_update"
      ON public.banner_ad_reactions
      FOR UPDATE
      TO authenticated
      USING (true);
  END IF;
END $$;

-- Step 9: Verify everything
SELECT tablename, policyname, permissive, roles, cmd
FROM pg_policies
WHERE tablename IN ('banner_ads', 'banner_ad_reactions')
ORDER BY tablename, cmd;

-- Step 10: Check if there are any ads in the table
SELECT id, status, scheduled_date, target_edition, user_name, created_at
FROM public.banner_ads
ORDER BY created_at DESC
LIMIT 10;
