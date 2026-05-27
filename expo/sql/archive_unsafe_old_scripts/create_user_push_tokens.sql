-- User push tokens table - stores Expo push tokens per user/device
CREATE TABLE IF NOT EXISTS public.user_push_tokens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  expo_push_token TEXT NOT NULL,
  platform TEXT,
  device_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(expo_push_token)
);

CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user_id ON public.user_push_tokens(user_id);

ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;

-- Anyone authenticated can read tokens (needed so we can find the recipient's token to send a push)
CREATE POLICY user_push_tokens_select ON public.user_push_tokens FOR SELECT TO authenticated USING (true);
CREATE POLICY user_push_tokens_insert ON public.user_push_tokens FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY user_push_tokens_update ON public.user_push_tokens FOR UPDATE TO authenticated USING (true);
CREATE POLICY user_push_tokens_delete ON public.user_push_tokens FOR DELETE TO authenticated USING (true);
