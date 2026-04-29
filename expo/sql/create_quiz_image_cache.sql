-- Create quiz_image_cache table for caching AI image validation results
-- This reduces duplicate API calls when the same image is submitted again

CREATE TABLE IF NOT EXISTS quiz_image_cache (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  image_hash TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('starter', 'pro')),
  status TEXT NOT NULL CHECK (status IN ('accepted', 'rejected')),
  reason TEXT,
  extracted_text TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,

  CONSTRAINT unique_hash_plan UNIQUE (image_hash, plan)
);

-- Index for fast lookups by hash + plan + expiry
CREATE INDEX IF NOT EXISTS idx_quiz_image_cache_lookup
  ON quiz_image_cache (image_hash, plan, expires_at DESC);

-- Index for cleanup of expired entries
CREATE INDEX IF NOT EXISTS idx_quiz_image_cache_expires
  ON quiz_image_cache (expires_at);

-- Enable RLS
ALTER TABLE quiz_image_cache ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read cache entries
CREATE POLICY "Anyone can read quiz image cache"
  ON quiz_image_cache
  FOR SELECT
  TO authenticated
  USING (true);

-- Allow authenticated users to insert/update cache entries
CREATE POLICY "Anyone can insert quiz image cache"
  ON quiz_image_cache
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "Anyone can update quiz image cache"
  ON quiz_image_cache
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- Allow authenticated users to delete expired cache entries
CREATE POLICY "Anyone can delete quiz image cache"
  ON quiz_image_cache
  FOR DELETE
  TO authenticated
  USING (true);

-- Optional: Create a scheduled function to clean expired cache
-- Run this periodically via pg_cron or a backend cron job
CREATE OR REPLACE FUNCTION clean_expired_quiz_cache()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM quiz_image_cache
  WHERE expires_at < now();

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
