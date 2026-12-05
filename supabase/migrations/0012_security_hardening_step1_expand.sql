-- =============================================================================
-- AMELIA Studio - Migration 0012 (Security Hardening Step 1 - Zero-Downtime Expand):
-- 1. Safe mirrored public table `public.public_site_settings` (excludes notification_email)
-- 2. Safe mirrored public table `public.public_blocked_dates` (masks private reasons)
-- 3. Server-gated RPC `public.get_studio_notification_email(p_secret)`
-- 4. Harden `private.protect_profile_role()` against email & birthday tampering
-- 5. Harden `private.validate_appointment_slot()` against direct PostgREST price/notice/promo bypass
-- =============================================================================

-- 1. PUBLIC SITE SETTINGS (sanitized mirror, zero private admin email)
create table if not exists public.public_site_settings (
  id integer primary key check (id = 1),
  brand_name text not null,
  brand_tagline text not null,
  logo_url text not null,
  theme_preset text not null,
  custom_primary text,
  custom_accent text,
  custom_background text,
  custom_surface text,
  custom_foreground text,
  font_pairing text not null default 'editorial',
  border_radius text not null default 'soft',
  currency_code text not null,
  currency_locale text not null,
  work_start_time time not null,
  work_end_time time not null,
  slot_interval_minutes integer not null,
  working_days integer[] not null,
  reminder_enabled boolean not null,
  reminder_hours_before integer not null,
  studio_timezone text not null,
  min_booking_notice_hours integer not null,
  max_booking_advance_days integer not null,
  service_sort_mode text not null,
  saved_custom_themes jsonb not null default '[]'::jsonb,
  seasonal_theme text not null default 'none',
  seasonal_banner_text text not null default '',
  seasonal_intensity text not null default 'subtle',
  seasonal_start_date date,
  seasonal_end_date date,
  seasonal_banner_enabled boolean not null default true,
  seasonal_banner_bg text,
  seasonal_banner_text_color text,
  updated_at timestamptz not null default now()
);

alter table public.public_site_settings enable row level security;

revoke all on table public.public_site_settings from public, anon, authenticated;
grant select on table public.public_site_settings to anon, authenticated;

drop policy if exists "public_site_settings_select_all" on public.public_site_settings;
create policy "public_site_settings_select_all"
  on public.public_site_settings for select
  to anon, authenticated
  using (true);

create or replace function private.sync_public_site_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.public_site_settings (
    id, brand_name, brand_tagline, logo_url, theme_preset,
    custom_primary, custom_accent, custom_background, custom_surface, custom_foreground,
    font_pairing, border_radius, currency_code, currency_locale,
    work_start_time, work_end_time, slot_interval_minutes, working_days,
    reminder_enabled, reminder_hours_before, studio_timezone,
    min_booking_notice_hours, max_booking_advance_days, service_sort_mode,
    saved_custom_themes, seasonal_theme, seasonal_banner_text,
    seasonal_intensity, seasonal_start_date, seasonal_end_date,
    seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color,
    updated_at
  )
  values (
    new.id, new.brand_name, new.brand_tagline, new.logo_url, new.theme_preset,
    new.custom_primary, new.custom_accent, new.custom_background, new.custom_surface, new.custom_foreground,
    new.font_pairing, new.border_radius, new.currency_code, new.currency_locale,
    new.work_start_time, new.work_end_time, new.slot_interval_minutes, new.working_days,
    new.reminder_enabled, new.reminder_hours_before, new.studio_timezone,
    new.min_booking_notice_hours, new.max_booking_advance_days, new.service_sort_mode,
    new.saved_custom_themes, new.seasonal_theme, new.seasonal_banner_text,
    new.seasonal_intensity, new.seasonal_start_date, new.seasonal_end_date,
    new.seasonal_banner_enabled, new.seasonal_banner_bg, new.seasonal_banner_text_color,
    new.updated_at
  )
  on conflict (id) do update set
    brand_name = excluded.brand_name,
    brand_tagline = excluded.brand_tagline,
    logo_url = excluded.logo_url,
    theme_preset = excluded.theme_preset,
    custom_primary = excluded.custom_primary,
    custom_accent = excluded.custom_accent,
    custom_background = excluded.custom_background,
    custom_surface = excluded.custom_surface,
    custom_foreground = excluded.custom_foreground,
    font_pairing = excluded.font_pairing,
    border_radius = excluded.border_radius,
    currency_code = excluded.currency_code,
    currency_locale = excluded.currency_locale,
    work_start_time = excluded.work_start_time,
    work_end_time = excluded.work_end_time,
    slot_interval_minutes = excluded.slot_interval_minutes,
    working_days = excluded.working_days,
    reminder_enabled = excluded.reminder_enabled,
    reminder_hours_before = excluded.reminder_hours_before,
    studio_timezone = excluded.studio_timezone,
    min_booking_notice_hours = excluded.min_booking_notice_hours,
    max_booking_advance_days = excluded.max_booking_advance_days,
    service_sort_mode = excluded.service_sort_mode,
    saved_custom_themes = excluded.saved_custom_themes,
    seasonal_theme = excluded.seasonal_theme,
    seasonal_banner_text = excluded.seasonal_banner_text,
    seasonal_intensity = excluded.seasonal_intensity,
    seasonal_start_date = excluded.seasonal_start_date,
    seasonal_end_date = excluded.seasonal_end_date,
    seasonal_banner_enabled = excluded.seasonal_banner_enabled,
    seasonal_banner_bg = excluded.seasonal_banner_bg,
    seasonal_banner_text_color = excluded.seasonal_banner_text_color,
    updated_at = excluded.updated_at;
  return new;
end;
$$;

drop trigger if exists trg_sync_public_site_settings on public.site_settings;
create trigger trg_sync_public_site_settings
  after insert or update on public.site_settings
  for each row execute function private.sync_public_site_settings();

-- Backfill public_site_settings from existing row (zero data modified on site_settings)
insert into public.public_site_settings (
  id, brand_name, brand_tagline, logo_url, theme_preset,
  custom_primary, custom_accent, custom_background, custom_surface, custom_foreground,
  font_pairing, border_radius, currency_code, currency_locale,
  work_start_time, work_end_time, slot_interval_minutes, working_days,
  reminder_enabled, reminder_hours_before, studio_timezone,
  min_booking_notice_hours, max_booking_advance_days, service_sort_mode,
  saved_custom_themes, seasonal_theme, seasonal_banner_text,
  seasonal_intensity, seasonal_start_date, seasonal_end_date,
  seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color,
  updated_at
)
select
  id, brand_name, brand_tagline, logo_url, theme_preset,
  custom_primary, custom_accent, custom_background, custom_surface, custom_foreground,
  font_pairing, border_radius, currency_code, currency_locale,
  work_start_time, work_end_time, slot_interval_minutes, working_days,
  reminder_enabled, reminder_hours_before, studio_timezone,
  min_booking_notice_hours, max_booking_advance_days, service_sort_mode,
  saved_custom_themes, seasonal_theme, seasonal_banner_text,
  seasonal_intensity, seasonal_start_date, seasonal_end_date,
  seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color,
  updated_at
from public.site_settings
on conflict (id) do update set
  brand_name = excluded.brand_name,
  brand_tagline = excluded.brand_tagline,
  logo_url = excluded.logo_url,
  theme_preset = excluded.theme_preset,
  custom_primary = excluded.custom_primary,
  custom_accent = excluded.custom_accent,
  custom_background = excluded.custom_background,
  custom_surface = excluded.custom_surface,
  custom_foreground = excluded.custom_foreground,
  font_pairing = excluded.font_pairing,
  border_radius = excluded.border_radius,
  currency_code = excluded.currency_code,
  currency_locale = excluded.currency_locale,
  work_start_time = excluded.work_start_time,
  work_end_time = excluded.work_end_time,
  slot_interval_minutes = excluded.slot_interval_minutes,
  working_days = excluded.working_days,
  reminder_enabled = excluded.reminder_enabled,
  reminder_hours_before = excluded.reminder_hours_before,
  studio_timezone = excluded.studio_timezone,
  min_booking_notice_hours = excluded.min_booking_notice_hours,
  max_booking_advance_days = excluded.max_booking_advance_days,
  service_sort_mode = excluded.service_sort_mode,
  saved_custom_themes = excluded.saved_custom_themes,
  seasonal_theme = excluded.seasonal_theme,
  seasonal_banner_text = excluded.seasonal_banner_text,
  seasonal_intensity = excluded.seasonal_intensity,
  seasonal_start_date = excluded.seasonal_start_date,
  seasonal_end_date = excluded.seasonal_end_date,
  seasonal_banner_enabled = excluded.seasonal_banner_enabled,
  seasonal_banner_bg = excluded.seasonal_banner_bg,
  seasonal_banner_text_color = excluded.seasonal_banner_text_color,
  updated_at = excluded.updated_at;

-- 2. PUBLIC BLOCKED DATES (sanitized mirror — masks private reasons at DB layer)
create table if not exists public.public_blocked_dates (
  id uuid primary key,
  blocked_date date not null,
  start_time time,
  end_time time,
  reason text not null default '',
  show_reason_to_client boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_public_blocked_dates_date
  on public.public_blocked_dates (blocked_date);

alter table public.public_blocked_dates enable row level security;

revoke all on table public.public_blocked_dates from public, anon, authenticated;
grant select on table public.public_blocked_dates to anon, authenticated;

drop policy if exists "public_blocked_dates_select_all" on public.public_blocked_dates;
create policy "public_blocked_dates_select_all"
  on public.public_blocked_dates for select
  to anon, authenticated
  using (true);

create or replace function private.sync_public_blocked_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.public_blocked_dates where id = old.id;
    return old;
  end if;

  insert into public.public_blocked_dates (
    id, blocked_date, start_time, end_time, reason, show_reason_to_client, created_at
  )
  values (
    new.id,
    new.blocked_date,
    new.start_time,
    new.end_time,
    case when new.show_reason_to_client then new.reason else '' end,
    new.show_reason_to_client,
    new.created_at
  )
  on conflict (id) do update set
    blocked_date = excluded.blocked_date,
    start_time = excluded.start_time,
    end_time = excluded.end_time,
    reason = excluded.reason,
    show_reason_to_client = excluded.show_reason_to_client;

  return new;
end;
$$;

drop trigger if exists trg_sync_public_blocked_dates on public.blocked_dates;
create trigger trg_sync_public_blocked_dates
  after insert or update or delete on public.blocked_dates
  for each row execute function private.sync_public_blocked_dates();

-- Backfill public_blocked_dates safely
insert into public.public_blocked_dates (
  id, blocked_date, start_time, end_time, reason, show_reason_to_client, created_at
)
select
  id,
  blocked_date,
  start_time,
  end_time,
  case when show_reason_to_client then reason else '' end,
  show_reason_to_client,
  created_at
from public.blocked_dates
on conflict (id) do update set
  blocked_date = excluded.blocked_date,
  start_time = excluded.start_time,
  end_time = excluded.end_time,
  reason = excluded.reason,
  show_reason_to_client = excluded.show_reason_to_client;

-- Enable Supabase Realtime on public_blocked_dates so client views update live
do $$
begin
  alter publication supabase_realtime add table public.public_blocked_dates;
exception when duplicate_object then
  null;
end $$;

-- 3. SERVER-ONLY RPC FOR STUDIO NOTIFICATION EMAIL (secret or admin gated)
create or replace function public.get_studio_notification_email(p_secret text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
  v_email text;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado.';
  end if;

  select notification_email into v_email
  from public.site_settings
  where id = 1;

  return v_email;
end;
$$;

revoke all on function public.get_studio_notification_email(text) from public;
grant execute on function public.get_studio_notification_email(text) to anon, authenticated;

-- 4. HARDEN PROFILE TRIGGER (prevent non-admin role/email/birthday tampering)
create or replace function private.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not private.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'No tienes permisos para modificar el rol.';
    end if;

    if new.email is distinct from old.email then
      raise exception 'No tienes permisos para modificar el correo directamente.';
    end if;

    if old.birth_date is not null and new.birth_date is distinct from old.birth_date then
      raise exception 'Tu fecha de cumpleaños ya fue registrada. Contáctanos si necesitas corregirla.';
    end if;

    if new.birthday_code_last_sent_year is distinct from old.birthday_code_last_sent_year then
      if new.birthday_code_last_sent_year is null
         or (old.birthday_code_last_sent_year is not null
             and new.birthday_code_last_sent_year <= old.birthday_code_last_sent_year) then
        raise exception 'No tienes permisos para reiniciar el registro de bono de cumpleaños.';
      end if;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- 5. HARDEN APPOINTMENT TRIGGER (prevent PostgREST price/notice/promo tampering + atomic promo redeem)
create or replace function private.validate_appointment_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_working_days integer[];
  v_min_notice integer;
  v_max_days integer;
  v_tz text;
  v_dow integer;
  v_is_privileged boolean;
  v_service_price numeric(12, 2);
  v_promo record;
  v_max_allowed_discount numeric(12, 2);
  v_today_local date;
begin
  new.updated_at := now();
  v_is_privileged :=
    current_user in ('postgres', 'supabase_admin', 'service_role')
    or private.is_admin();

  if tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status = 'completed' then
      raise exception 'No se puede completar una cita que aún está pendiente por confirmar.';
    end if;

    if old.status = 'cancelled' and new.status in ('confirmed', 'completed') then
      raise exception 'Una cita cancelada no puede confirmarse ni completarse. Usa la opción Reagendar.';
    end if;

    if not v_is_privileged then
      if new.client_id is distinct from old.client_id
         or new.client_email is distinct from old.client_email then
        raise exception 'No tienes permisos para cambiar el titular de la cita.';
      end if;

      if new.status = 'cancelled' then
        if new.total_price is distinct from old.total_price
           or new.main_service_price is distinct from old.main_service_price
           or new.appointment_date is distinct from old.appointment_date
           or new.start_time is distinct from old.start_time
           or new.end_time is distinct from old.end_time
           or new.promo_code is distinct from old.promo_code
           or new.discount_amount is distinct from old.discount_amount then
          raise exception 'No puedes alterar los datos de la cita al cancelarla.';
        end if;
      end if;
    end if;
  end if;

  if new.status <> 'cancelled' then
    perform pg_advisory_xact_lock(hashtext('amelia_appt_date_' || new.appointment_date::text));

    select
      working_days,
      coalesce(min_booking_notice_hours, 2),
      coalesce(max_booking_advance_days, 30),
      coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota')
    into v_working_days, v_min_notice, v_max_days, v_tz
    from public.site_settings
    where id = 1;

    v_dow := extract(dow from new.appointment_date)::integer;

    if v_working_days is not null and not (v_dow = any(v_working_days)) then
      raise exception 'El estudio no tiene atención este día de la semana.';
    end if;

    if not v_is_privileged then
      v_today_local := (now() at time zone v_tz)::date;

      if ((new.appointment_date + new.start_time) at time zone v_tz)
         < (now() + make_interval(hours => greatest(0, v_min_notice))) then
        raise exception 'Las citas deben agendarse con al menos % horas de antelación.', v_min_notice;
      end if;

      if new.appointment_date > (v_today_local + greatest(1, v_max_days)) then
        raise exception 'Solo se permite agendar hasta con % días de anticipación.', v_max_days;
      end if;

      -- Validate main service exists & is active, preventing arbitrary 0-price tampering
      if new.main_service_id is null then
        raise exception 'Debes seleccionar un servicio válido.';
      end if;

      select price into v_service_price
      from public.services
      where id = new.main_service_id
        and is_active = true;

      if v_service_price is null then
        raise exception 'El servicio seleccionado ya no está disponible.';
      end if;

      -- Validate discount & promo code strictly
      if new.promo_code is null or trim(new.promo_code) = '' then
        if coalesce(new.discount_amount, 0) > 0 then
          raise exception 'No se puede aplicar descuento sin un código de bono válido.';
        end if;
      else
        select * into v_promo
        from public.promotions
        where upper(code) = upper(trim(new.promo_code))
          and is_active = true;

        if not found then
          raise exception 'El código de bono no es válido o ya no está activo.';
        end if;

        if v_promo.valid_from is not null and v_today_local < v_promo.valid_from then
          raise exception 'Este código aún no está vigente.';
        end if;

        if v_promo.valid_until is not null and v_today_local > v_promo.valid_until then
          raise exception 'Este código de bono ya venció.';
        end if;

        if v_promo.discount_type = 'percentage' then
          v_max_allowed_discount := round((new.main_service_price + coalesce(new.total_price + new.discount_amount - new.main_service_price, 0)) * (v_promo.discount_value / 100.0), 2);
        else
          v_max_allowed_discount := v_promo.discount_value;
        end if;

        if coalesce(new.discount_amount, 0) > v_max_allowed_discount + 1 then
          raise exception 'El descuento aplicado excede el valor permitido por el bono.';
        end if;

        -- Atomically consume promo use when newly applied
        if tg_op = 'INSERT' or upper(coalesce(old.promo_code, '')) <> upper(trim(new.promo_code)) then
          update public.promotions
          set uses_count = uses_count + 1,
              updated_at = now()
          where id = v_promo.id
            and is_active = true
            and (max_uses is null or uses_count < max_uses);

          if not found then
            raise exception 'Este código ya alcanzó el límite máximo de usos.';
          end if;
        end if;
      end if;

      if new.total_price < greatest(0, v_service_price - coalesce(new.discount_amount, 0)) then
        raise exception 'El valor total de la reserva no coincide con el catálogo vigente.';
      end if;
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
