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
  ('AAPL',  'Apple Inc.', 'stock', 'synthetic', null, 195.00, 0.0008, 80);