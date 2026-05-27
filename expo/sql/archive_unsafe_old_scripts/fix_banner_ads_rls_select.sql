-- Fix banner_ads RLS so all authenticated users can view active ads
-- Run this in the Supabase SQL Editor

-- Step 1: Ensure RLS is enabled
ALTER TABLE public.banner_ads ENABLE ROW LEVEL SECURITY;

-- Step 2: Drop existing SELECT policies that might be too restrictive
DO $$
BEGIN
  -- Drop any existing select policies so we can recreate cleanly
  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'banner_ads_select_own'
  ) THEN
    DROP POLICY "banner_ads_select_own" ON public.banner_ads;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'banner_ads_select_all'
  ) THEN
    DROP POLICY "banner_ads_select_all" ON public.banner_ads;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'Allow public read access to banner_ads'
  ) THEN
    DROP POLICY "Allow public read access to banner_ads" ON public.banner_ads;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'banner_ads_public_read'
  ) THEN
    DROP POLICY "banner_ads_public_read" ON public.banner_ads;
  END IF;
END $$;

-- Step 3: Create a SELECT policy that allows ALL authenticated users to read ALL banner ads
-- This is needed so users can see ads from other users on their home page
CREATE POLICY "banner_ads_public_read"
  ON public.banner_ads
  FOR SELECT
  TO authenticated
  USING (true);

-- Step 4: Ensure users can still INSERT their own ads
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'banner_ads_insert_own'
  ) THEN
    CREATE POLICY "banner_ads_insert_own"
      ON public.banner_ads
      FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- Step 5: Ensure users can UPDATE their own ads
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ads' AND policyname = 'banner_ads_update_own'
  ) THEN
    CREATE POLICY "banner_ads_update_own"
      ON public.banner_ads
      FOR UPDATE
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- Step 6: Also allow public read on banner_ad_reactions
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'banner_ad_reactions' AND policyname = 'banner_ad_reactions_public_read'
  ) THEN
    CREATE POLICY "banner_ad_reactions_public_read"
      ON public.banner_ad_reactions
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;

-- Step 7: Verify policies
SELECT tablename, policyname, permissive, roles, cmd
FROM pg_policies
WHERE tablename IN ('banner_ads', 'banner_ad_reactions')
ORDER BY tablename, cmd;
