-- Friends table
CREATE TABLE IF NOT EXISTS public.friends (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  user_friend_code TEXT NOT NULL,
  friend_friend_code TEXT NOT NULL,
  user_display_name TEXT,
  friend_display_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'removed')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(user_id, friend_id)
);

-- Friend codes table (one per user)
CREATE TABLE IF NOT EXISTS public.friend_codes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  friend_code TEXT NOT NULL UNIQUE,
  display_name TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Battles table
CREATE TABLE IF NOT EXISTS public.battles (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  creator_id TEXT NOT NULL,
  creator_display_name TEXT,
  quiz_id TEXT NOT NULL,
  quiz_title TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT now(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  winner_id TEXT,
  winner_display_name TEXT
);

-- Battle participants table
CREATE TABLE IF NOT EXISTS public.battle_participants (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  battle_id UUID NOT NULL REFERENCES public.battles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  display_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'completed')),
  score INTEGER,
  total_questions INTEGER,
  time_taken_seconds INTEGER,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE(battle_id, user_id)
);

-- RLS policies
ALTER TABLE public.friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_participants ENABLE ROW LEVEL SECURITY;

-- Friends policies
CREATE POLICY friends_select ON public.friends FOR SELECT TO authenticated USING (true);
CREATE POLICY friends_insert ON public.friends FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY friends_update ON public.friends FOR UPDATE TO authenticated USING (true);
CREATE POLICY friends_delete ON public.friends FOR DELETE TO authenticated USING (true);

-- Friend codes policies
CREATE POLICY friend_codes_select ON public.friend_codes FOR SELECT TO authenticated USING (true);
CREATE POLICY friend_codes_insert ON public.friend_codes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY friend_codes_update ON public.friend_codes FOR UPDATE TO authenticated USING (true);

-- Battles policies
CREATE POLICY battles_select ON public.battles FOR SELECT TO authenticated USING (true);
CREATE POLICY battles_insert ON public.battles FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY battles_update ON public.battles FOR UPDATE TO authenticated USING (true);

-- Battle participants policies
CREATE POLICY battle_participants_select ON public.battle_participants FOR SELECT TO authenticated USING (true);
CREATE POLICY battle_participants_insert ON public.battle_participants FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY battle_participants_update ON public.battle_participants FOR UPDATE TO authenticated USING (true);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_friends_user_id ON public.friends(user_id);
CREATE INDEX IF NOT EXISTS idx_friends_friend_id ON public.friends(friend_id);
CREATE INDEX IF NOT EXISTS idx_friends_status ON public.friends(status);
CREATE INDEX IF NOT EXISTS idx_friend_codes_user_id ON public.friend_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_friend_codes_code ON public.friend_codes(friend_code);
CREATE INDEX IF NOT EXISTS idx_battles_creator_id ON public.battles(creator_id);
CREATE INDEX IF NOT EXISTS idx_battles_status ON public.battles(status);
CREATE INDEX IF NOT EXISTS idx_battle_participants_battle_id ON public.battle_participants(battle_id);
CREATE INDEX IF NOT EXISTS idx_battle_participants_user_id ON public.battle_participants(user_id);
