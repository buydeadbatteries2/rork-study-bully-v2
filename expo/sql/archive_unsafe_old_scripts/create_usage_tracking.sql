-- Usage Tracking table for counselor messages and capture limits
-- Pro: 10 counselor messages/day, 310/month
-- Starter: 40 captures/month
-- Pro: 100 captures/month

CREATE TABLE IF NOT EXISTS usage_tracking (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_type TEXT NOT NULL CHECK (usage_type IN ('counselor_message', 'capture')),
  month_key TEXT NOT NULL,
  day_key TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_usage_tracking_user_type_month ON usage_tracking (user_id, usage_type, month_key);
CREATE INDEX IF NOT EXISTS idx_usage_tracking_user_type_day ON usage_tracking (user_id, usage_type, day_key);
CREATE INDEX IF NOT EXISTS idx_usage_tracking_month_key ON usage_tracking (month_key);

ALTER TABLE usage_tracking ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can insert their own usage"
  ON usage_tracking
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can read their own usage"
  ON usage_tracking
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Service role can read all usage"
  ON usage_tracking
  FOR SELECT
  USING (auth.role() = 'service_role');

CREATE POLICY "Anon can insert usage"
  ON usage_tracking
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anon can read usage"
  ON usage_tracking
  FOR SELECT
  USING (true);
