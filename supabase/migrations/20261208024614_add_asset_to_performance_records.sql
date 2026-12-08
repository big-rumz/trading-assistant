alter table public.performance_signal_records add column if not exists asset text;
create index if not exists performance_signal_records_asset_lookup_idx
  on public.performance_signal_records (market_type, asset, timeframe, decision, created_at desc);