-- ============================================================
-- Create new app_subscriptions table
-- ============================================================
CREATE TABLE IF NOT EXISTS app_subscriptions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name TEXT,
  email TEXT,
  plan TEXT NOT NULL DEFAULT 'starter',
  tier TEXT NOT NULL DEFAULT 'starter',
  status TEXT NOT NULL DEFAULT 'active',
  renewal_date TIMESTAMPTZ,
  paused_until TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  access_until TIMESTAMPTZ,
  is_free_trial BOOLEAN DEFAULT FALSE,
  trial_ends_at TIMESTAMPTZ,
  trial_used BOOLEAN DEFAULT FALSE,
  pre_pause_plan TEXT,
  pre_pause_tier TEXT,
  pause_start_date TIMESTAMPTZ,
  pause_months INTEGER,
  max_devices INTEGER DEFAULT 2,
  free_access BOOLEAN DEFAULT FALSE,
  edition TEXT,
  revenuecat_product_id TEXT,
  offering_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Create new app_transactions table
-- ============================================================
CREATE TABLE IF NOT EXISTS app_transactions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_name TEXT,
  email TEXT,
  amount_usd NUMERIC(10, 2) NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  provider TEXT DEFAULT 'apple',
  currency TEXT DEFAULT 'USD',
  external_transaction_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- Indexes for performance
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_app_subscriptions_user_id ON app_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_app_transactions_user_id ON app_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_app_transactions_external_txn ON app_transactions(external_transaction_id);

-- ============================================================
-- RLS Policies for app_subscriptions
-- ============================================================
ALTER TABLE app_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own app_subscription"
  ON app_subscriptions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own app_subscription"
  ON app_subscriptions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own app_subscription"
  ON app_subscriptions FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own app_subscription"
  ON app_subscriptions FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================================
-- RLS Policies for app_transactions
-- ============================================================
ALTER TABLE app_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own app_transactions"
  ON app_transactions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own app_transactions"
  ON app_transactions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own app_transactions"
  ON app_transactions FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own app_transactions"
  ON app_transactions FOR DELETE
  USING (auth.uid() = user_id);
