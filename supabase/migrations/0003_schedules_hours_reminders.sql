-- ============================================================
-- AMELIA Studio - Migration 0003:
-- 1. Working days & customizable reminder settings on site_settings
-- 2. Partial-hour blocks on blocked_dates (start_time / end_time)
-- 3. Reminder tracking & atomic claim_due_reminders RPC
-- ============================================================

alter table public.site_settings
  add column if not exists working_days integer[] not null default array[1, 2, 3, 4, 5, 6],
  add column if not exists reminder_enabled boolean not null default true,
  add column if not exists reminder_hours_before integer not null default 24
    check (reminder_hours_before >= 1 and reminder_hours_before <= 168),
  add column if not exists studio_timezone text not null default 'America/Bogota';

alter table public.blocked_dates
  add column if not exists start_time time,
  add column if not exists end_time time;

alter table public.blocked_dates
  drop constraint if exists blocked_dates_blocked_date_key;

alter table public.blocked_dates
  add constraint chk_blocked_dates_time_range
    check (
      (start_time is null and end_time is null)
      or (start_time is not null and end_time is not null and end_time > start_time)
    );

create unique index if not exists idx_blocked_dates_full_day_unique
  on public.blocked_dates (blocked_date)
  where start_time is null and end_time is null;

create index if not exists idx_blocked_dates_date_time
  on public.blocked_dates (blocked_date, start_time, end_time);

alter table public.appointments
  add column if not exists reminder_sent_at timestamptz;

create index if not exists idx_appointments_reminder_pending
  on public.appointments (appointment_date, status)
  where reminder_sent_at is null;

create or replace function private.validate_appointment_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_working_days integer[];
  v_dow integer;
begin
  new.updated_at := now();

  if new.status <> 'cancelled' then
    perform pg_advisory_xact_lock(hashtext('amelia_appt_date_' || new.appointment_date::text));

    select working_days into v_working_days
    from public.site_settings
    where id = 1;

    v_dow := extract(dow from new.appointment_date)::integer;

    if v_working_days is not null and not (v_dow = any(v_working_days)) then
      raise exception 'El estudio no tiene atención este día de la semana.';
    end if;

    if exists (
      select 1
      from public.blocked_dates
      where blocked_date = new.appointment_date
        and start_time is null
        and end_time is null
    ) then
      raise exception 'Esta fecha está bloqueada y no tiene servicio disponible.';
    end if;

    if exists (
      select 1
      from public.blocked_dates
      where blocked_date = new.appointment_date
        and start_time is not null
        and end_time is not null
        and start_time < new.end_time
        and end_time > new.start_time
    ) then
      raise exception 'El horario seleccionado se encuentra bloqueado y no tiene servicio disponible.';
    end if;

    if exists (
      select 1
      from public.appointments
      where appointment_date = new.appointment_date
        and status <> 'cancelled'
        and id is distinct from new.id
        and start_time < new.end_time
        and end_time > new.start_time
    ) then
      raise exception 'El horario seleccionado ya no está disponible. Elige otro bloque.';
    end if;
  end if;

  return new;
end;
$$;

create table if not exists private.internal_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

revoke all on table private.internal_secrets from public;
revoke all on table private.internal_secrets from anon;
revoke all on table private.internal_secrets from authenticated;

create or replace function public.claim_due_reminders(p_secret text default null)
returns setof public.appointments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
  v_enabled boolean;
  v_hours integer;
  v_tz text;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para ejecutar recordatorios.';
  end if;

  select reminder_enabled, reminder_hours_before, studio_timezone
  into v_enabled, v_hours, v_tz
  from public.site_settings
  where id = 1;

  if coalesce(v_enabled, false) = false then
    return;
  end if;

  v_hours := coalesce(v_hours, 24);
  v_tz := coalesce(nullif(trim(v_tz), ''), 'America/Bogota');

  return query
    update public.appointments a
    set reminder_sent_at = now(),
        updated_at = now()
    where a.status in ('pending', 'confirmed')
      and a.reminder_sent_at is null
      and ((a.appointment_date + a.start_time) at time zone v_tz) > now()
      and ((a.appointment_date + a.start_time) at time zone v_tz) <= (now() + make_interval(hours => v_hours))
    returning a.*;
end;
$$;

revoke all on function public.claim_due_reminders(text) from public;
grant execute on function public.claim_due_reminders(text) to anon, authenticated;
