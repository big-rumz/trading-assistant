-- Initial application schema. REAL and OTC data are explicitly separated.
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.user_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 market_type text not null default 'REAL' check (market_type in ('REAL','OTC')),
 timeframe text not null default 'M1' check (timeframe in ('S5','S15','S30','M1','M3','M5','M15')),
 expiry_time text not null default '1m' check (expiry_time in ('30s','1m','2m','3m','5m')),
 active_indicators text[] not null default array['RSI','Bollinger Bands','MACD','SMA/EMA']::text[],
 min_payout numeric(5,2) not null default 80 check (min_payout between 0 and 100),
 sensitivity text not null default 'CONSERVATIVE' check (sensitivity in ('CONSERVATIVE','BALANCED','AGGRESSIVE')),
 worker_preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(worker_preferences) = 'object'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.analysis_sessions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 market_type text not null check (market_type in ('REAL','OTC')),
 timeframe text not null check (timeframe in ('S5','S15','S30','M1','M3','M5','M15')),
 expiry_time text not null check (expiry_time in ('30s','1m','2m','3m','5m')),
 status text not null default 'PENDING' check (status in ('PENDING','COMPLETED','FAILED')),
 screenshot_path text,
 detected_payout numeric(5,2) check (detected_payout is null or detected_payout between 0 and 100),
 request_metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(request_metadata) = 'object'),
 error_code text, created_at timestamptz not null default now(), completed_at timestamptz
);
create table if not exists public.signals (
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references public.analysis_sessions(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 market_type text not null check (market_type in ('REAL','OTC')),
 decision text not null check (decision in ('CALL','PUT','WAIT')),
 confidence numeric(5,2) not null check (confidence between 0 and 100),
 recommended_expiry text not null check (recommended_expiry in ('30s','1m','2m','3m','5m')),
 detected_payout numeric(5,2) check (detected_payout is null or detected_payout between 0 and 100),
 reason text not null, analysis_details jsonb not null default '{}'::jsonb check (jsonb_typeof(analysis_details) = 'object'),
 model_provider text, model_name text, created_at timestamptz not null default now()
);
create table if not exists public.signal_outcomes (
 id uuid primary key default gen_random_uuid(),
 signal_id uuid not null unique references public.signals(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 outcome text not null check (outcome in ('WIN','LOSS','DRAW','EXPIRED','INCONCLUSIVE')),
 entry_price numeric, exit_price numeric, pnl numeric,
 evaluated_at timestamptz not null default now(),
 evaluation_source text not null default 'MANUAL' check (evaluation_source in ('MANUAL','AUTOMATED','IMPORTED')),
 notes text
);
create table if not exists public.strategy_configs (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 market_type text not null check (market_type in ('REAL','OTC')),
 strategy_name text not null, config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
 is_enabled boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique (user_id, market_type, strategy_name)
);
create table if not exists public.analysis_events (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid references public.analysis_sessions(id) on delete set null,
 event_type text not null, details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
 created_at timestamptz not null default now()
);
create index if not exists analysis_sessions_user_created_idx on public.analysis_sessions(user_id,created_at desc);
create index if not exists analysis_sessions_market_idx on public.analysis_sessions(user_id,market_type,created_at desc);
create index if not exists signals_user_created_idx on public.signals(user_id,created_at desc);
create index if not exists signals_market_idx on public.signals(user_id,market_type,created_at desc);
create index if not exists outcomes_user_idx on public.signal_outcomes(user_id,evaluated_at desc);
create index if not exists strategies_market_idx on public.strategy_configs(user_id,market_type);
create index if not exists events_user_idx on public.analysis_events(user_id,created_at desc);

alter table public.profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.analysis_sessions enable row level security;
alter table public.signals enable row level security;
alter table public.signal_outcomes enable row level security;
alter table public.strategy_configs enable row level security;
alter table public.analysis_events enable row level security;

create policy profiles_select_own on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy profiles_insert_own on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy settings_select_own on public.user_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy settings_insert_own on public.user_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy settings_update_own on public.user_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy settings_delete_own on public.user_settings for delete to authenticated using ((select auth.uid()) = user_id);
create policy sessions_select_own on public.analysis_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy signals_select_own on public.signals for select to authenticated using ((select auth.uid()) = user_id);
create policy outcomes_select_own on public.signal_outcomes for select to authenticated using ((select auth.uid()) = user_id);
create policy strategies_select_own on public.strategy_configs for select to authenticated using ((select auth.uid()) = user_id);
create policy strategies_insert_own on public.strategy_configs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy strategies_update_own on public.strategy_configs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy strategies_delete_own on public.strategy_configs for delete to authenticated using ((select auth.uid()) = user_id);
create policy events_select_own on public.analysis_events for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.profiles,public.user_settings,public.analysis_sessions,public.signals,public.signal_outcomes,public.strategy_configs,public.analysis_events from anon;
grant select,insert,update on public.profiles to authenticated;
grant select,insert,update,delete on public.user_settings to authenticated;
grant select on public.analysis_sessions,public.signals,public.signal_outcomes,public.analysis_events to authenticated;
grant select,insert,update,delete on public.strategy_configs to authenticated;
grant all on public.profiles,public.user_settings,public.analysis_sessions,public.signals,public.signal_outcomes,public.strategy_configs,public.analysis_events to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chart-screenshots','chart-screenshots',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy chart_screenshots_select_own on storage.objects for select to authenticated using(bucket_id='chart-screenshots' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy chart_screenshots_insert_own on storage.objects for insert to authenticated with check(bucket_id='chart-screenshots' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy chart_screenshots_update_own on storage.objects for update to authenticated using(bucket_id='chart-screenshots' and (storage.foldername(name))[1]=(select auth.uid())::text) with check(bucket_id='chart-screenshots' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy chart_screenshots_delete_own on storage.objects for delete to authenticated using(bucket_id='chart-screenshots' and (storage.foldername(name))[1]=(select auth.uid())::text);
