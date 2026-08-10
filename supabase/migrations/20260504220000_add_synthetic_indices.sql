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
