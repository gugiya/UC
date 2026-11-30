ALTER TABLE team_members ADD COLUMN IF NOT EXISTS is_excluded boolean NOT NULL DEFAULT false;
