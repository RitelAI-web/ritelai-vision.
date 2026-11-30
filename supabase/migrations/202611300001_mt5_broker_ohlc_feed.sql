-- RitelAI: private broker-originated OHLC candle store
create table if not exists public.mt5_market_ohlc_bars (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.mt5_devices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  timeframe text not null check (timeframe in ('M1','M5','M15','M30','H1','H4','D1','W1')),
  open_time timestamptz not null,
  open double precision not null check (open > 0),
  high double precision not null check (high > 0),
  low double precision not null check (low > 0),
  close double precision not null check (close > 0),
  tick_volume bigint,
  source text not null default 'MT5_BROKER',
  received_at timestamptz not null default now(),
  constraint mt5_market_ohlc_valid_range check (high >= greatest(open,close,low) and low <= least(open,close,high)),
  constraint mt5_market_ohlc_unique unique(device_id,symbol,timeframe,open_time)
);
create index if not exists mt5_market_ohlc_lookup_idx
on public.mt5_market_ohlc_bars(user_id,symbol,timeframe,open_time desc);
alter table public.mt5_market_ohlc_bars enable row level security;
revoke all on public.mt5_market_ohlc_bars from anon, authenticated;
grant all on public.mt5_market_ohlc_bars to service_role;
