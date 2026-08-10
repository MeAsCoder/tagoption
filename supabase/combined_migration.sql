-- ============ ENUMS ============
create type public.app_role as enum ('admin', 'user');
create type public.account_type as enum ('live', 'demo');
create type public.trade_direction as enum ('call', 'put');
create type public.trade_status as enum ('open', 'won', 'lost', 'refunded');
create type public.asset_category as enum ('crypto', 'forex', 'stock', 'commodity', 'index');
create type public.price_source as enum ('binance', 'synthetic');
create type public.deposit_provider as enum ('mpesa', 'crypto');
create type public.deposit_status as enum ('pending', 'confirmed', 'failed', 'cancelled');
create type public.withdrawal_status as enum ('pending', 'approved', 'rejected', 'paid');
create type public.tx_type as enum ('deposit', 'withdrawal', 'trade_stake', 'trade_payout', 'adjustment');

-- ============ updated_at helper ============
create or replace function public.update_updated_at_column()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============ PROFILES ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  phone text,
  country text,
  currency text not null default 'USD',
  balance numeric(18,2) not null default 0,
  demo_balance numeric(18,2) not null default 10000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.update_updated_at_column();

-- ============ USER ROLES ============
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  )
$$;

-- ============ ASSETS ============
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  symbol text not null unique,
  name text not null,
  category public.asset_category not null,
  price_source public.price_source not null default 'synthetic',
  binance_symbol text,
  base_price numeric(18,8) not null default 100,
  volatility numeric(8,4) not null default 0.001,
  payout_pct numeric(5,2) not null default 85,
  min_stake numeric(18,2) not null default 1,
  max_stake numeric(18,2) not null default 10000,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.assets enable row level security;

-- ============ TRADES ============
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_type public.account_type not null default 'live',
  asset_symbol text not null,
  direction public.trade_direction not null,
  stake numeric(18,2) not null check (stake > 0),
  payout_pct numeric(5,2) not null,
  open_price numeric(18,8) not null,
  close_price numeric(18,8),
  payout_amount numeric(18,2) not null default 0,
  status public.trade_status not null default 'open',
  opens_at timestamptz not null default now(),
  expires_at timestamptz not null,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.trades enable row level security;
create index trades_user_status_idx on public.trades(user_id, status);
create index trades_expires_idx on public.trades(expires_at) where status = 'open';

-- ============ DEPOSITS ============
create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider public.deposit_provider not null,
  amount numeric(18,2) not null check (amount > 0),
  currency text not null default 'USD',
  status public.deposit_status not null default 'pending',
  external_ref text,
  checkout_url text,
  raw_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deposits enable row level security;
create trigger deposits_updated_at before update on public.deposits
for each row execute function public.update_updated_at_column();
create index deposits_user_idx on public.deposits(user_id);
create index deposits_external_ref_idx on public.deposits(external_ref);

-- ============ WITHDRAWALS ============
create table public.withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric(18,2) not null check (amount > 0),
  method text not null,
  destination text not null,
  status public.withdrawal_status not null default 'pending',
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.withdrawals enable row level security;
create trigger withdrawals_updated_at before update on public.withdrawals
for each row execute function public.update_updated_at_column();

-- ============ TRANSACTIONS ============
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_type public.account_type not null default 'live',
  type public.tx_type not null,
  amount numeric(18,2) not null,
  balance_after numeric(18,2) not null,
  ref_id uuid,
  note text,
  created_at timestamptz not null default now()
);
alter table public.transactions enable row level security;
create index transactions_user_idx on public.transactions(user_id, created_at desc);

-- ============ RLS POLICIES ============

-- profiles
create policy "profiles select own or admin" on public.profiles
  for select using (auth.uid() = id or public.has_role(auth.uid(), 'admin'));
create policy "profiles insert self" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles update own" on public.profiles
  for update using (auth.uid() = id);
create policy "profiles admin update" on public.profiles
  for update using (public.has_role(auth.uid(), 'admin'));

-- user_roles
create policy "user_roles select own or admin" on public.user_roles
  for select using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));
create policy "user_roles admin manage" on public.user_roles
  for all using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- assets — public read of active; admins manage
create policy "assets public read active" on public.assets
  for select using (active or public.has_role(auth.uid(), 'admin'));
create policy "assets admin manage" on public.assets
  for all using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- trades
create policy "trades select own or admin" on public.trades
  for select using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));
create policy "trades insert own" on public.trades
  for insert with check (auth.uid() = user_id);
create policy "trades admin update" on public.trades
  for update using (public.has_role(auth.uid(), 'admin'));

-- deposits
create policy "deposits select own or admin" on public.deposits
  for select using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));
create policy "deposits insert own" on public.deposits
  for insert with check (auth.uid() = user_id);
create policy "deposits admin update" on public.deposits
  for update using (public.has_role(auth.uid(), 'admin'));

-- withdrawals
create policy "withdrawals select own or admin" on public.withdrawals
  for select using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));
create policy "withdrawals insert own" on public.withdrawals
  for insert with check (auth.uid() = user_id);
create policy "withdrawals admin update" on public.withdrawals
  for update using (public.has_role(auth.uid(), 'admin'));

-- transactions — read only for users; writes via service role
create policy "transactions select own or admin" on public.transactions
  for select using (auth.uid() = user_id or public.has_role(auth.uid(), 'admin'));

-- ============ SIGNUP TRIGGER ============
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone'
  );
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ============ SEED ASSETS ============
insert into public.assets (symbol, name, category, price_source, binance_symbol, base_price, volatility, payout_pct) values
  ('BTCUSD', 'Bitcoin', 'crypto', 'binance', 'BTCUSDT', 65000, 0.0008, 87),
  ('ETHUSD', 'Ethereum', 'crypto', 'binance', 'ETHUSDT', 3200, 0.001, 86),
  ('SOLUSD', 'Solana', 'crypto', 'binance', 'SOLUSDT', 150, 0.0015, 85),
  ('EURUSD', 'Euro / US Dollar', 'forex', 'synthetic', null, 1.085, 0.0003, 82),
  ('GBPUSD', 'British Pound / US Dollar', 'forex', 'synthetic', null, 1.265, 0.0004, 82),
  ('USDJPY', 'US Dollar / Japanese Yen', 'forex', 'synthetic', null, 152.30, 0.0003, 82),
  ('XAUUSD', 'Gold', 'commodity', 'synthetic', null, 2380, 0.0006, 84),
  ('AAPL',  'Apple Inc.', 'stock', 'synthetic', null, 195.00, 0.0008, 80);-- Extend trade_direction enum with Deriv-style contract directions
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
ALTER VIEW public.leaderboard_weekly SET (security_invoker = true);CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_ref text := upper(coalesce(new.raw_user_meta_data->>'ref_code',''));
  v_referrer uuid;
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'phone'
  );
  insert into public.user_roles (user_id, role) values (new.id, 'user');
  if v_ref <> '' then
    select id into v_referrer from public.profiles where referral_code = v_ref limit 1;
    if v_referrer is not null and v_referrer <> new.id then
      update public.profiles set referred_by = v_referrer where id = new.id;
      insert into public.referrals (referrer_id, referee_id) values (v_referrer, new.id)
        on conflict (referee_id) do nothing;
    end if;
  end if;
  return new;
end;
$function$;
-- ===== telegram_links: one Telegram account per user =====
create table public.telegram_links (
  user_id uuid primary key,
  telegram_user_id bigint not null unique,
  telegram_chat_id bigint not null,
  telegram_username text,
  default_account_type account_type not null default 'demo',
  created_at timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
create policy "tg_links select own or admin" on public.telegram_links
  for select using (auth.uid() = user_id or has_role(auth.uid(), 'admin'::app_role));
create policy "tg_links delete own" on public.telegram_links
  for delete using (auth.uid() = user_id);

-- ===== telegram_link_codes: 6-digit confirmation codes =====
create table public.telegram_link_codes (
  code text primary key,
  telegram_user_id bigint not null,
  telegram_chat_id bigint not null,
  telegram_username text,
  consumed_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
alter table public.telegram_link_codes enable row level security;
-- (no public select; users hit a server function that validates by code)

-- ===== bot polling state =====
create table public.telegram_bot_state (
  id int primary key check (id = 1),
  update_offset bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.telegram_bot_state (id, update_offset) values (1, 0);
alter table public.telegram_bot_state enable row level security;

-- ===== telegram_messages: incoming updates audit =====
create table public.telegram_messages (
  update_id bigint primary key,
  telegram_user_id bigint,
  chat_id bigint,
  text text,
  raw_update jsonb not null,
  created_at timestamptz not null default now()
);
create index idx_tg_messages_chat on public.telegram_messages(chat_id);
alter table public.telegram_messages enable row level security;
-- Add 'index' to the asset_category enum
alter type public.asset_category add value if not exists 'index';

-- Insert Deriv synthetic volatility indices
insert into public.assets (symbol, name, category, price_source, base_price, volatility, payout_pct) values
  ('R_10',   'Volatility 10 Index',      'index', 'synthetic', 9500, 0.0003, 95),
  ('R_25',   'Volatility 25 Index',      'index', 'synthetic', 9500, 0.0007, 94),
  ('R_50',   'Volatility 50 Index',      'index', 'synthetic', 9500, 0.0014, 93),
  ('R_75',   'Volatility 75 Index',      'index', 'synthetic', 9500, 0.0020, 92),
  ('R_100',  'Volatility 100 Index',     'index', 'synthetic', 9500, 0.0030, 90),
  ('1HZ10V', 'Volatility 10 (1s) Index', 'index', 'synthetic', 9500, 0.0003, 95)
on conflict (symbol) do update set
  name = excluded.name,
  category = excluded.category,
  base_price = excluded.base_price,
  volatility = excluded.volatility,
  payout_pct = excluded.payout_pct,
  active = true;
