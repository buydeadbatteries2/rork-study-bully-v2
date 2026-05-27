-- Add missing fields to banner_ads table for ad management, tracking, and analytics
-- Run this in the Supabase SQL Editor

ALTER TABLE public.banner_ads
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS advertiser_name TEXT,
  ADD COLUMN IF NOT EXISTS advertiser_email TEXT,
  ADD COLUMN IF NOT EXISTS start_date DATE,
  ADD COLUMN IF NOT EXISTS end_date DATE,
  ADD COLUMN IF NOT EXISTS price_per_day NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_spent NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS impressions INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicks INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ctr NUMERIC(5,4) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_override BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS priority INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Create an index on status for faster filtering
CREATE INDEX IF NOT EXISTS idx_banner_ads_status ON public.banner_ads(status);

-- Create an index on scheduled_date for date-based lookups
CREATE INDEX IF NOT EXISTS idx_banner_ads_scheduled_date ON public.banner_ads(scheduled_date);

-- Create an index on user_id for user-specific queries
CREATE INDEX IF NOT EXISTS idx_banner_ads_user_id ON public.banner_ads(user_id);

-- Auto-update the updated_at timestamp on row changes
CREATE OR REPLACE FUNCTION public.update_banner_ads_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_banner_ads_updated_at ON public.banner_ads;
CREATE TRIGGER trg_banner_ads_updated_at
  BEFORE UPDATE ON public.banner_ads
  FOR EACH ROW
  EXECUTE FUNCTION public.update_banner_ads_updated_at();

-- Enable RLS (if not already enabled)
ALTER TABLE public.banner_ads ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read all ads (for display)
CREATE POLICY IF NOT EXISTS "Allow authenticated read banner_ads"
  ON public.banner_ads
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow users to insert their own ads
CREATE POLICY IF NOT EXISTS "Allow users insert own banner_ads"
  ON public.banner_ads
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

-- Allow users to update their own ads
CREATE POLICY IF NOT EXISTS "Allow users update own banner_ads"
  ON public.banner_ads
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id);
