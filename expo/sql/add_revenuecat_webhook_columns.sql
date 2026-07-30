-- ============================================================
-- Add RevenueCat webhook tracking columns to app_subscriptions
-- Only adds columns that don't already exist (idempotent).
-- ============================================================

-- entitlement_id: which RevenueCat entitlement is active
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS entitlement_id TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- store: which store the purchase came from (app_store, play_store, etc.)
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS store TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- original_app_user_id: RC original anonymous or alias ID
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS original_app_user_id TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- current_app_user_id: RC current app user ID (should match Supabase UUID after login)
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS current_app_user_id TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- will_renew: whether the subscription will renew at period end
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS will_renew BOOLEAN DEFAULT TRUE;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- billing_issue_detected_at: timestamp when a billing issue was detected
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS billing_issue_detected_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- latest_revenuecat_event_at: timestamp of the last RC webhook event processed
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS latest_revenuecat_event_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- latest_revenuecat_event_id: ID of the last RC webhook event (for idempotency)
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS latest_revenuecat_event_id TEXT;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- last_verified_at: when the subscription was last verified against RC
DO $$ BEGIN
  ALTER TABLE app_subscriptions ADD COLUMN IF NOT EXISTS last_verified_at TIMESTAMPTZ;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- Index for fast lookups by original_app_user_id and current_app_user_id
CREATE INDEX IF NOT EXISTS idx_app_subscriptions_original_app_user_id
  ON app_subscriptions(original_app_user_id);
CREATE INDEX IF NOT EXISTS idx_app_subscriptions_current_app_user_id
  ON app_subscriptions(current_app_user_id);
CREATE INDEX IF NOT EXISTS idx_app_subscriptions_entitlement_id
  ON app_subscriptions(entitlement_id);

-- ============================================================
-- Create revenuecat_events table for webhook event idempotency
-- ============================================================
CREATE TABLE IF NOT EXISTS revenuecat_events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id TEXT UNIQUE,
  event_type TEXT NOT NULL,
  app_user_id TEXT,
  original_app_user_id TEXT,
  product_id TEXT,
  entitlement_ids TEXT[],
  expiration_date TIMESTAMPTZ,
  store TEXT,
  processed_at TIMESTAMPTZ DEFAULT now(),
  raw_payload JSONB,
  -- Tracks whether the event was successfully processed, allowing
  -- failed events to be safely retried without violating idempotency.
  -- The unique constraint on event_id guarantees only one reservation succeeds.
  processing_status TEXT DEFAULT 'processing' CHECK (processing_status IN ('processing', 'completed', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_revenuecat_events_event_id
  ON revenuecat_events(event_id);
CREATE INDEX IF NOT EXISTS idx_revenuecat_events_app_user_id
  ON revenuecat_events(app_user_id);

-- RLS: only service role can access webhook events (not client-facing)
ALTER TABLE revenuecat_events ENABLE ROW LEVEL SECURITY;
-- No policies = no client access (service role bypasses RLS)

-- ============================================================
-- raw_payload retention: purge payloads older than 30 days.
-- This nulls out raw_payload on old rows while retaining the event
-- metadata columns for idempotency and audit purposes.
-- Run via pg_cron: SELECT cron.schedule('purge-rc-payloads', '0 3 * * *', $$UPDATE revenuecat_events SET raw_payload = NULL WHERE processed_at < now() - interval '30 days' AND raw_payload IS NOT NULL$$);
-- Or hard-delete: SELECT cron.schedule('delete-rc-events', '0 3 * * *', $$DELETE FROM revenuecat_events WHERE processed_at < now() - interval '90 days'$$);
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_revenuecat_events_processed_at
  ON revenuecat_events(processed_at);
CREATE INDEX IF NOT EXISTS idx_revenuecat_events_processing_status
  ON revenuecat_events(processing_status);

-- ============================================================
-- Update updated_at trigger (if trigger doesn't exist yet)
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_app_subscriptions_updated_at ON app_subscriptions;
CREATE TRIGGER trg_app_subscriptions_updated_at
  BEFORE UPDATE ON app_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
