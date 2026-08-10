-- Extend trade_direction enum with Deriv-style contract directions
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'higher';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'lower';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'touch';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'no_touch';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'even';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'odd';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'matches';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'differs';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'over';
ALTER TYPE trade_direction ADD VALUE IF NOT EXISTS 'under';

-- Create contract_type enum to group directions
DO $$ BEGIN
  CREATE TYPE contract_type AS ENUM (
    'rise_fall', 'higher_lower', 'touch_no_touch', 'even_odd', 'matches_differs', 'over_under'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Add new columns to trades for advanced contracts
ALTER TABLE public.trades
  ADD COLUMN IF NOT EXISTS contract_type contract_type NOT NULL DEFAULT 'rise_fall',
  ADD COLUMN IF NOT EXISTS barrier numeric,
  ADD COLUMN IF NOT EXISTS digit_prediction smallint,
  ADD COLUMN IF NOT EXISTS close_digit smallint;

-- Index for settlement scans
CREATE INDEX IF NOT EXISTS trades_open_expires_idx ON public.trades (status, expires_at);
