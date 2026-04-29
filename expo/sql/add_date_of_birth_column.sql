-- Add date_of_birth column to profiles table
-- This stores the user's date of birth as a date string (YYYY-MM-DD format)
-- Available for all editions (school, college, careers)

ALTER TABLE profiles
ADD COLUMN IF NOT EXISTS date_of_birth TEXT DEFAULT NULL;

-- Create index for potential age-based queries
CREATE INDEX IF NOT EXISTS idx_profiles_date_of_birth ON profiles (date_of_birth);

-- Update RLS policies to allow users to read/write their own date_of_birth
-- (existing RLS policies on profiles table should already cover this since it's a column-level addition)

-- Verify the column was added
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'profiles' AND column_name = 'date_of_birth';
