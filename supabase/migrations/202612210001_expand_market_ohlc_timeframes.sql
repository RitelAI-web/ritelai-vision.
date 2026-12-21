alter table public.market_ohlc_bars
  drop constraint if exists market_ohlc_bars_timeframe_check;

alter table public.market_ohlc_bars
  add constraint market_ohlc_bars_timeframe_check
  check (timeframe = any (array[
    '1m','5m','15m','30m','1h','2h','4h','8h','12h','1d','1w'
  ]::text[]));
