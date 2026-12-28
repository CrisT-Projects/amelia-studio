-- =============================================================================
-- AMELIA Studio — Migration 0017:
-- Scheduled Promotional / Legal Announcements ("Programar envío de avisos")
-- - Adds status, scheduled_for, sent_at, and announcement_kind to public.announcements
-- - Adds admin UPDATE RLS policy on public.announcements
-- - Adds atomic SECURITY DEFINER RPCs for Vercel Schedules cron dispatch
--   (same REMINDER_RPC_SECRET pattern as claim_due_reminders)
-- =============================================================================

alter table public.announcements
  add column if not exists status text not null default 'sent'
    check (status in ('sent', 'scheduled', 'cancelled')),
  add column if not exists scheduled_for timestamptz,
  add column if not exists sent_at timestamptz,
  add column if not exists announcement_kind text not null default 'promo'
    check (announcement_kind in ('promo', 'legal'));

-- Backfill sent_at for existing historical announcements
update public.announcements
set sent_at = created_at
where status = 'sent'
  and sent_at is null;

create index if not exists idx_announcements_scheduled_due
  on public.announcements (status, scheduled_for)
  where status = 'scheduled';

grant update on public.announcements to authenticated;

drop policy if exists "announcements_update_admin" on public.announcements;
create policy "announcements_update_admin"
  on public.announcements for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- -----------------------------------------------------------------------------
-- Atomic RPC: claim due scheduled announcements (idempotent across cron ticks)
-- -----------------------------------------------------------------------------
create or replace function public.claim_due_scheduled_announcements(
  p_secret text default null
)
returns setof public.announcements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private.is_admin()
    or (
      p_secret is not null
      and v_expected_secret is not null
      and p_secret = v_expected_secret
    )
  ) then
    raise exception 'No autorizado para ejecutar avisos programados.';
  end if;

  return query
    update public.announcements a
    set status = 'sent',
        sent_at = now()
    where a.status = 'scheduled'
      and a.scheduled_for is not null
      and a.scheduled_for <= now()
    returning a.*;
end;
$$;

revoke all on function public.claim_due_scheduled_announcements(text) from public;
grant execute on function public.claim_due_scheduled_announcements(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Server-gated RPC: fetch announcement recipients for cron dispatch
-- -----------------------------------------------------------------------------
create or replace function public.get_scheduled_announcement_recipients(
  p_secret text default null,
  p_target_audience text default 'all_clients'
)
returns table (
  id uuid,
  email text,
  full_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
  v_tz text;
  v_current_month integer;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private.is_admin()
    or (
      p_secret is not null
      and v_expected_secret is not null
      and p_secret = v_expected_secret
    )
  ) then
    raise exception 'No autorizado para consultar destinatarias.';
  end if;

  select coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota')
  into v_tz
  from public.site_settings
  where id = 1;

  v_current_month := extract(month from (now() at time zone coalesce(v_tz, 'America/Bogota')))::integer;

  return query
    select p.id, p.email, p.full_name
    from public.profiles p
    where p.role = 'client'
      and coalesce(trim(p.email), '') <> ''
      and (
        p_target_audience <> 'birthday_month'
        or (p.birth_date is not null and extract(month from p.birth_date)::integer = v_current_month)
      );
end;
$$;

revoke all on function public.get_scheduled_announcement_recipients(text, text) from public;
grant execute on function public.get_scheduled_announcement_recipients(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Server-gated RPC: update sent_count after cron dispatch
-- -----------------------------------------------------------------------------
create or replace function public.update_scheduled_announcement_count(
  p_secret text default null,
  p_announcement_id uuid default null,
  p_sent_count integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private.is_admin()
    or (
      p_secret is not null
      and v_expected_secret is not null
      and p_secret = v_expected_secret
    )
  ) then
    raise exception 'No autorizado para actualizar conteo de avisos.';
  end if;

  if p_announcement_id is null then
    return;
  end if;

  update public.announcements
  set sent_count = greatest(0, coalesce(p_sent_count, 0))
  where id = p_announcement_id;
end;
$$;

revoke all on function public.update_scheduled_announcement_count(text, uuid, integer) from public;
grant execute on function public.update_scheduled_announcement_count(text, uuid, integer) to anon, authenticated;
