-- Keep signal records available for 24 hours, then permanently remove them.
-- The existing signal_outcomes foreign key uses ON DELETE CASCADE.

-- Requires the Supabase pg_cron extension to be enabled in Database > Extensions.

alter table public.signals
  add column if not exists expires_at timestamptz;

update public.signals
set expires_at = created_at + interval '24 hours'
where expires_at is null;

alter table public.signals
  alter column expires_at set default (now() + interval '24 hours'),
  alter column expires_at set not null;

create index if not exists signals_expires_at_idx
  on public.signals (expires_at);

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid from cron.job
    where jobname = 'purge-expired-trading-signals'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'purge-expired-trading-signals',
  '*/5 * * * *',
  $job$delete from public.signals where expires_at <= now();$job$
);

-- Permit authenticated users to delete only their own signals from the extension.
drop policy if exists signals_delete_own on public.signals;
create policy signals_delete_own
on public.signals
for delete
to authenticated
using ((select auth.uid()) = user_id);
