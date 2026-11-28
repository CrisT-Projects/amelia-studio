-- ============================================================
-- AMELIA Studio - Migration 0004:
-- 1. Min/max booking advance notice on site_settings
-- 2. Strict appointment status transition guards in trigger
-- 3. Page visit analytics table (public.page_visits) with RLS
-- ============================================================

alter table public.site_settings
  add column if not exists min_booking_notice_hours integer not null default 2
    check (min_booking_notice_hours >= 0 and min_booking_notice_hours <= 720),
  add column if not exists max_booking_advance_days integer not null default 30
    check (max_booking_advance_days >= 1 and max_booking_advance_days <= 365);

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

  if tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status = 'completed' then
      raise exception 'No se puede completar una cita que aún está pendiente por confirmar.';
    end if;

    if old.status = 'cancelled' and new.status in ('confirmed', 'completed') then
      raise exception 'Una cita cancelada no puede confirmarse ni completarse. Usa la opción Reagendar.';
    end if;
  end if;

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

create table if not exists public.page_visits (
  id uuid primary key default gen_random_uuid(),
  path text not null check (length(path) >= 1 and length(path) <= 120),
  visitor_id text not null check (length(visitor_id) >= 4 and length(visitor_id) <= 80),
  device_type text not null default 'desktop' check (device_type in ('mobile', 'tablet', 'desktop')),
  referrer text not null default '' check (length(referrer) <= 200),
  user_id uuid references public.profiles(id) on delete set null,
  visited_at timestamptz not null default now()
);

create index if not exists idx_page_visits_visited_at on public.page_visits (visited_at desc);
create index if not exists idx_page_visits_path_visited on public.page_visits (path, visited_at desc);
create index if not exists idx_page_visits_visitor on public.page_visits (visitor_id, visited_at desc);
create index if not exists idx_page_visits_user_id on public.page_visits (user_id);

alter table public.page_visits enable row level security;

grant insert on public.page_visits to anon, authenticated;
grant select, delete on public.page_visits to authenticated;

create policy "page_visits_insert_public"
  on public.page_visits for insert
  to anon, authenticated
  with check (
    path like '/%'
    and length(path) <= 120
    and length(visitor_id) >= 4
    and length(visitor_id) <= 80
  );

create policy "page_visits_select_admin"
  on public.page_visits for select
  to authenticated
  using (private.is_admin());

create policy "page_visits_delete_admin"
  on public.page_visits for delete
  to authenticated
  using (private.is_admin());
