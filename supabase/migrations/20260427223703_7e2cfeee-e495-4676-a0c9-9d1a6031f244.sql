
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS xp integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS level integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS referral_code text UNIQUE,
  ADD COLUMN IF NOT EXISTS referred_by uuid,
  ADD COLUMN IF NOT EXISTS last_bonus_claim date,
  ADD COLUMN IF NOT EXISTS bonus_streak integer NOT NULL DEFAULT 0;

UPDATE public.profiles
SET referral_code = upper(substr(replace(id::text,'-',''),1,8))
WHERE referral_code IS NULL;

CREATE OR REPLACE FUNCTION public.set_referral_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NEW.referral_code IS NULL THEN
    NEW.referral_code := upper(substr(replace(NEW.id::text,'-',''),1,8));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_referral_code ON public.profiles;
CREATE TRIGGER profiles_referral_code
BEFORE INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_referral_code();

DO $$ BEGIN
  CREATE TYPE aviator_round_status AS ENUM ('pending','running','crashed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE aviator_bet_status AS ENUM ('placed','cashed_out','lost');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.aviator_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_number bigserial NOT NULL UNIQUE,
  server_seed text NOT NULL,
  server_seed_hash text NOT NULL,
  client_seed text NOT NULL,
  nonce bigint NOT NULL,
  crash_multiplier numeric NOT NULL,
  status aviator_round_status NOT NULL DEFAULT 'pending',
  starts_at timestamptz NOT NULL DEFAULT now(),
  crashed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.aviator_rounds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "aviator_rounds public read" ON public.aviator_rounds;
CREATE POLICY "aviator_rounds public read" ON public.aviator_rounds FOR SELECT USING (true);

CREATE TABLE IF NOT EXISTS public.aviator_bets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.aviator_rounds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  account_type account_type NOT NULL DEFAULT 'demo',
  stake numeric NOT NULL CHECK (stake > 0),
  auto_cashout numeric,
  cashed_out_at numeric,
  payout numeric NOT NULL DEFAULT 0,
  status aviator_bet_status NOT NULL DEFAULT 'placed',
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);
ALTER TABLE public.aviator_bets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "aviator_bets select own or admin" ON public.aviator_bets;
CREATE POLICY "aviator_bets select own or admin" ON public.aviator_bets
  FOR SELECT USING (auth.uid() = user_id OR has_role(auth.uid(),'admin'::app_role));
DROP POLICY IF EXISTS "aviator_bets insert own" ON public.aviator_bets;
CREATE POLICY "aviator_bets insert own" ON public.aviator_bets
  FOR INSERT WITH CHECK (auth.uid() = user_id);
DROP POLICY IF EXISTS "aviator_bets admin update" ON public.aviator_bets;
CREATE POLICY "aviator_bets admin update" ON public.aviator_bets
  FOR UPDATE USING (has_role(auth.uid(),'admin'::app_role));

CREATE INDEX IF NOT EXISTS aviator_bets_round_idx ON public.aviator_bets(round_id);
CREATE INDEX IF NOT EXISTS aviator_bets_user_idx ON public.aviator_bets(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id uuid NOT NULL,
  referee_id uuid NOT NULL UNIQUE,
  total_commission numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "referrals select own" ON public.referrals;
CREATE POLICY "referrals select own" ON public.referrals
  FOR SELECT USING (auth.uid() = referrer_id OR auth.uid() = referee_id OR has_role(auth.uid(),'admin'::app_role));

CREATE TABLE IF NOT EXISTS public.daily_bonus_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  claim_date date NOT NULL DEFAULT current_date,
  amount numeric NOT NULL,
  streak_day integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, claim_date)
);
ALTER TABLE public.daily_bonus_claims ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "bonus select own" ON public.daily_bonus_claims;
CREATE POLICY "bonus select own" ON public.daily_bonus_claims
  FOR SELECT USING (auth.uid() = user_id OR has_role(auth.uid(),'admin'::app_role));
DROP POLICY IF EXISTS "bonus insert own" ON public.daily_bonus_claims;
CREATE POLICY "bonus insert own" ON public.daily_bonus_claims
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE VIEW public.leaderboard_weekly AS
WITH t AS (
  SELECT user_id,
         (payout_amount - stake) AS pnl,
         date_trunc('week', settled_at) AS week
  FROM public.trades
  WHERE account_type = 'live' AND status IN ('won','lost') AND settled_at IS NOT NULL
), a AS (
  SELECT user_id,
         (payout - stake) AS pnl,
         date_trunc('week', settled_at) AS week
  FROM public.aviator_bets
  WHERE account_type = 'live' AND settled_at IS NOT NULL
), unioned AS (
  SELECT * FROM t UNION ALL SELECT * FROM a
)
SELECT user_id, week, sum(pnl)::numeric AS pnl, count(*) AS plays
FROM unioned
GROUP BY user_id, week;

GRANT SELECT ON public.leaderboard_weekly TO anon, authenticated;

ALTER PUBLICATION supabase_realtime ADD TABLE public.aviator_rounds;
ALTER PUBLICATION supabase_realtime ADD TABLE public.aviator_bets;
