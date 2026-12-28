-- =============================================================================
-- AMELIA Studio — Migration 0018:
-- Complete Database Isolation for Development (`dev` schema) vs Production (`public` schema)
-- - Creates isolated schemas `dev` and `private_dev` inside the same Supabase project
-- - Mirrors all 13 tables, triggers, RLS policies, and RPC functions cleanly into `dev.*`
-- - Seeds `dev.*` ONCE from current `public.*` data if empty; thereafter changes in DEV
--   NEVER affect Production and changes in Production NEVER affect DEV
-- - Also sets loyalty trigger fallback default to FALSE on both `public` and `dev`
-- =============================================================================

create schema if not exists dev;
create schema if not exists private_dev;

grant usage on schema dev to anon, authenticated, service_role;
revoke all on schema private_dev from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Create all 13 isolated tables in `dev` matching `public`
-- -----------------------------------------------------------------------------
create table if not exists dev.profiles (like public.profiles including all);
create table if not exists dev.services (like public.services including all);
create table if not exists dev.site_settings (like public.site_settings including all);
create table if not exists dev.public_site_settings (like public.public_site_settings including all);
create table if not exists dev.blocked_dates (like public.blocked_dates including all);
create table if not exists dev.public_blocked_dates (like public.public_blocked_dates including all);
create table if not exists dev.promotions (like public.promotions including all);
create table if not exists dev.announcements (like public.announcements including all);
create table if not exists dev.appointments (like public.appointments including all);
create table if not exists dev.page_visits (like public.page_visits including all);
create table if not exists dev.push_subscriptions (like public.push_subscriptions including all);
create table if not exists dev.manual_clients (like public.manual_clients including all);
create table if not exists dev.loyalty_redemptions (like public.loyalty_redemptions including all);

-- -----------------------------------------------------------------------------
-- 2. One-time initial snapshot seed into `dev.*` (ONLY if each table is empty)
-- -----------------------------------------------------------------------------
do $$
declare
  v_tables text[] := array[
    'profiles',
    'services',
    'site_settings',
    'public_site_settings',
    'blocked_dates',
    'public_blocked_dates',
    'promotions',
    'announcements',
    'appointments',
    'page_visits',
    'push_subscriptions',
    'manual_clients',
    'loyalty_redemptions'
  ];
  v_t text;
  v_count bigint;
begin
  foreach v_t in array v_tables loop
    execute format('select count(*) from dev.%I', v_t) into v_count;
    if v_count = 0 then
      execute format(
        'insert into dev.%I select * from public.%I on conflict do nothing',
        v_t,
        v_t
      );
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Helper & Trigger Functions in `private_dev` (referencing ONLY `dev.*`)
-- -----------------------------------------------------------------------------
create or replace function private_dev.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from dev.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

create or replace function private_dev.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin', 'service_role')
     and not private_dev.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'No tienes permisos para modificar el rol.';
    end if;

    if new.email is distinct from old.email then
      raise exception 'No tienes permisos para modificar el correo directamente.';
    end if;

    if old.birth_date is not null and new.birth_date is distinct from old.birth_date then
      raise exception 'Tu fecha de cumpleaños ya fue registrada. Contáctanos si necesitas corregirla.';
    end if;

    if new.manual_stamp_adjustment is distinct from old.manual_stamp_adjustment then
      raise exception 'Solo la administradora puede ajustar los sellos de fidelidad.';
    end if;

    if new.loyalty_rewards_redeemed is distinct from old.loyalty_rewards_redeemed then
      raise exception 'Los canjes de fidelidad se registran automáticamente al reservar.';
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

create or replace function private_dev.sync_public_site_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into dev.public_site_settings (
    id, brand_name, brand_tagline, logo_url, theme_preset,
    custom_primary, custom_accent, custom_background, custom_surface, custom_foreground,
    font_pairing, border_radius, currency_code, currency_locale,
    work_start_time, work_end_time, slot_interval_minutes, working_days,
    reminder_enabled, reminder_hours_before, studio_timezone,
    min_booking_notice_hours, max_booking_advance_days, service_sort_mode,
    saved_custom_themes, seasonal_theme, seasonal_banner_text,
    seasonal_intensity, seasonal_start_date, seasonal_end_date,
    seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color,
    theme_studio_config,
    payment_key, payment_key_label, payment_instructions, loyalty_config,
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
    new.theme_studio_config,
    new.payment_key, new.payment_key_label, new.payment_instructions, new.loyalty_config,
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
    theme_studio_config = excluded.theme_studio_config,
    payment_key = excluded.payment_key,
    payment_key_label = excluded.payment_key_label,
    payment_instructions = excluded.payment_instructions,
    loyalty_config = excluded.loyalty_config,
    updated_at = excluded.updated_at;
  return new;
end;
$$;

create or replace function private_dev.sync_public_blocked_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from dev.public_blocked_dates where id = old.id;
    return old;
  end if;

  insert into dev.public_blocked_dates (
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

create or replace function private_dev.validate_appointment_slot()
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
  v_loyalty jsonb;
  v_dow integer;
  v_is_privileged boolean;
  v_service_price numeric(12, 2);
  v_promo record;
  v_max_allowed_discount numeric(12, 2);
  v_today_local date;
  v_profile record;
  v_code text;
  v_completed_count integer;
  v_window_days integer;
  v_stamps_req integer;
begin
  new.updated_at := now();
  v_is_privileged :=
    current_user in ('postgres', 'supabase_admin', 'service_role')
    or private_dev.is_admin();

  if tg_op = 'UPDATE' then
    if not v_is_privileged then
      if old.status = 'pending' and new.status = 'completed' then
        raise exception 'No se puede completar una cita que aún está pendiente por confirmar.';
      end if;

      if old.status = 'cancelled' and new.status in ('confirmed', 'completed') then
        raise exception 'Una cita cancelada no puede confirmarse ni completarse. Usa la opción Reagendar.';
      end if;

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

  if new.status <> 'cancelled' and not v_is_privileged then
    perform pg_advisory_xact_lock(hashtext('amelia_dev_appt_date_' || new.appointment_date::text));

    select
      working_days,
      coalesce(min_booking_notice_hours, 2),
      coalesce(max_booking_advance_days, 30),
      coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota'),
      loyalty_config
    into v_working_days, v_min_notice, v_max_days, v_tz, v_loyalty
    from dev.site_settings
    where id = 1;

    v_dow := extract(dow from new.appointment_date)::integer;

    if v_working_days is not null and not (v_dow = any(v_working_days)) then
      raise exception 'El estudio no tiene atención este día de la semana.';
    end if;

    v_today_local := (now() at time zone v_tz)::date;

    if ((new.appointment_date + new.start_time) at time zone v_tz)
       < (now() + make_interval(hours => greatest(0, v_min_notice))) then
      raise exception 'Las citas deben agendarse con al menos % horas de antelación.', v_min_notice;
    end if;

    if new.appointment_date > (v_today_local + greatest(1, v_max_days)) then
      raise exception 'Solo se permite agendar hasta con % días de anticipación.', v_max_days;
    end if;

    if new.main_service_id is null then
      raise exception 'Debes seleccionar un servicio válido.';
    end if;

    select price into v_service_price
    from dev.services
    where id = new.main_service_id
      and is_active = true;

    if v_service_price is null then
      raise exception 'El servicio seleccionado ya no está disponible.';
    end if;

    v_code := upper(trim(coalesce(new.promo_code, '')));

    if v_code = '' then
      if coalesce(new.discount_amount, 0) > 0 then
        raise exception 'No se puede aplicar descuento sin un código de bono válido.';
      end if;
    elsif v_code = 'CLUB-CUMPLE' then
      select * into v_profile from dev.profiles where id = new.client_id;
      if v_profile.birth_date is null
         or extract(month from v_profile.birth_date)::integer <> extract(month from v_today_local)::integer then
        raise exception 'El beneficio de cumpleaños solo aplica durante tu mes de cumpleaños.';
      end if;
      if coalesce((v_loyalty ->> 'birthdayEnabled')::boolean, false) = false then
        raise exception 'El programa de cumpleaños no está activo en este momento.';
      end if;
    elsif v_code = 'CLUB-SELLOS' then
      select * into v_profile from dev.profiles where id = new.client_id;
      if coalesce((v_loyalty ->> 'stampsEnabled')::boolean, false) = false then
        raise exception 'La tarjeta de sellos no está activa en este momento.';
      end if;
      v_window_days := greatest(15, coalesce((v_loyalty ->> 'stampsWindowDays')::integer, 180));
      v_stamps_req := greatest(2, coalesce((v_loyalty ->> 'stampsRequired')::integer, 6));

      select count(*) into v_completed_count
      from dev.appointments
      where client_id = new.client_id
        and status = 'completed'
        and appointment_date >= (v_today_local - v_window_days);

      if (v_completed_count + coalesce(v_profile.manual_stamp_adjustment, 0) - (coalesce(v_profile.loyalty_rewards_redeemed, 0) * v_stamps_req)) < v_stamps_req then
        raise exception 'Aún no completas los sellos necesarios para canjear este premio.';
      end if;

      if tg_op = 'INSERT' then
        update dev.profiles
        set loyalty_rewards_redeemed = loyalty_rewards_redeemed + 1,
            updated_at = now()
        where id = new.client_id;
      end if;
    else
      select * into v_promo
      from dev.promotions
      where upper(code) = v_code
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

      if tg_op = 'INSERT' or upper(coalesce(old.promo_code, '')) <> v_code then
        update dev.promotions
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

    if exists (
      select 1
      from dev.blocked_dates
      where blocked_date = new.appointment_date
        and start_time is null
        and end_time is null
    ) then
      raise exception 'Esta fecha está bloqueada y no tiene servicio disponible.';
    end if;

    if exists (
      select 1
      from dev.blocked_dates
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
      from dev.appointments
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

-- Attach triggers on `dev.*` tables
drop trigger if exists trg_dev_protect_profile_role on dev.profiles;
create trigger trg_dev_protect_profile_role
  before update on dev.profiles
  for each row execute function private_dev.protect_profile_role();

drop trigger if exists trg_dev_sync_public_site_settings on dev.site_settings;
create trigger trg_dev_sync_public_site_settings
  after insert or update on dev.site_settings
  for each row execute function private_dev.sync_public_site_settings();

drop trigger if exists trg_dev_sync_public_blocked_dates on dev.blocked_dates;
create trigger trg_dev_sync_public_blocked_dates
  after insert or update or delete on dev.blocked_dates
  for each row execute function private_dev.sync_public_blocked_dates();

drop trigger if exists trg_dev_validate_appointment_slot on dev.appointments;
create trigger trg_dev_validate_appointment_slot
  before insert or update on dev.appointments
  for each row execute function private_dev.validate_appointment_slot();

-- -----------------------------------------------------------------------------
-- 4. Table Grants & Row Level Security Policies on `dev.*`
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on all tables in schema dev to authenticated;
grant select on dev.public_site_settings, dev.public_blocked_dates, dev.services to anon;
grant insert on dev.page_visits to anon;

alter table dev.profiles enable row level security;
alter table dev.services enable row level security;
alter table dev.site_settings enable row level security;
alter table dev.public_site_settings enable row level security;
alter table dev.blocked_dates enable row level security;
alter table dev.public_blocked_dates enable row level security;
alter table dev.promotions enable row level security;
alter table dev.announcements enable row level security;
alter table dev.appointments enable row level security;
alter table dev.page_visits enable row level security;
alter table dev.push_subscriptions enable row level security;
alter table dev.manual_clients enable row level security;
alter table dev.loyalty_redemptions enable row level security;

-- profiles
drop policy if exists "dev_profiles_insert_own" on dev.profiles;
create policy "dev_profiles_insert_own" on dev.profiles for insert to authenticated
  with check (((select auth.uid()) = id) and (role = 'client'));
drop policy if exists "dev_profiles_select_own_or_admin" on dev.profiles;
create policy "dev_profiles_select_own_or_admin" on dev.profiles for select to authenticated
  using (((select auth.uid()) = id) or private_dev.is_admin());
drop policy if exists "dev_profiles_update_own_or_admin" on dev.profiles;
create policy "dev_profiles_update_own_or_admin" on dev.profiles for update to authenticated
  using (((select auth.uid()) = id) or private_dev.is_admin())
  with check (((select auth.uid()) = id) or private_dev.is_admin());

-- services
drop policy if exists "dev_services_select_active_anon" on dev.services;
create policy "dev_services_select_active_anon" on dev.services for select to anon using (is_active = true);
drop policy if exists "dev_services_select_active_or_admin" on dev.services;
create policy "dev_services_select_active_or_admin" on dev.services for select to authenticated
  using (is_active = true or private_dev.is_admin());
drop policy if exists "dev_services_insert_admin" on dev.services;
create policy "dev_services_insert_admin" on dev.services for insert to authenticated with check (private_dev.is_admin());
drop policy if exists "dev_services_update_admin" on dev.services;
create policy "dev_services_update_admin" on dev.services for update to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_services_delete_admin" on dev.services;
create policy "dev_services_delete_admin" on dev.services for delete to authenticated using (private_dev.is_admin());

-- site_settings & public_site_settings
drop policy if exists "dev_site_settings_select_admin" on dev.site_settings;
create policy "dev_site_settings_select_admin" on dev.site_settings for select to authenticated using (private_dev.is_admin());
drop policy if exists "dev_site_settings_update_admin" on dev.site_settings;
create policy "dev_site_settings_update_admin" on dev.site_settings for update to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_public_site_settings_select_all" on dev.public_site_settings;
create policy "dev_public_site_settings_select_all" on dev.public_site_settings for select to anon, authenticated using (true);

-- blocked_dates & public_blocked_dates
drop policy if exists "dev_blocked_dates_select_admin" on dev.blocked_dates;
create policy "dev_blocked_dates_select_admin" on dev.blocked_dates for select to authenticated using (private_dev.is_admin());
drop policy if exists "dev_blocked_dates_insert_admin" on dev.blocked_dates;
create policy "dev_blocked_dates_insert_admin" on dev.blocked_dates for insert to authenticated with check (private_dev.is_admin());
drop policy if exists "dev_blocked_dates_update_admin" on dev.blocked_dates;
create policy "dev_blocked_dates_update_admin" on dev.blocked_dates for update to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_blocked_dates_delete_admin" on dev.blocked_dates;
create policy "dev_blocked_dates_delete_admin" on dev.blocked_dates for delete to authenticated using (private_dev.is_admin());
drop policy if exists "dev_public_blocked_dates_select_all" on dev.public_blocked_dates;
create policy "dev_public_blocked_dates_select_all" on dev.public_blocked_dates for select to anon, authenticated using (true);

-- appointments
drop policy if exists "dev_appointments_select_own_or_admin" on dev.appointments;
create policy "dev_appointments_select_own_or_admin" on dev.appointments for select to authenticated
  using (((select auth.uid()) = client_id) or private_dev.is_admin());
drop policy if exists "dev_appointments_insert_own_or_admin" on dev.appointments;
create policy "dev_appointments_insert_own_or_admin" on dev.appointments for insert to authenticated
  with check ((((select auth.uid()) = client_id) and status = 'pending') or private_dev.is_admin());
drop policy if exists "dev_appointments_update_admin_or_client" on dev.appointments;
create policy "dev_appointments_update_admin_or_client" on dev.appointments for update to authenticated
  using (private_dev.is_admin() or (((select auth.uid()) = client_id) and status in ('pending', 'confirmed')))
  with check (private_dev.is_admin() or (((select auth.uid()) = client_id) and status in ('pending', 'cancelled')));
drop policy if exists "dev_appointments_delete_admin" on dev.appointments;
create policy "dev_appointments_delete_admin" on dev.appointments for delete to authenticated using (private_dev.is_admin());

-- promotions
drop policy if exists "dev_promotions_select_active_or_admin" on dev.promotions;
create policy "dev_promotions_select_active_or_admin" on dev.promotions for select to authenticated
  using (is_active = true or private_dev.is_admin());
drop policy if exists "dev_promotions_insert_admin" on dev.promotions;
create policy "dev_promotions_insert_admin" on dev.promotions for insert to authenticated with check (private_dev.is_admin());
drop policy if exists "dev_promotions_update_admin" on dev.promotions;
create policy "dev_promotions_update_admin" on dev.promotions for update to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_promotions_delete_admin" on dev.promotions;
create policy "dev_promotions_delete_admin" on dev.promotions for delete to authenticated using (private_dev.is_admin());

-- announcements
drop policy if exists "dev_announcements_select_admin" on dev.announcements;
create policy "dev_announcements_select_admin" on dev.announcements for select to authenticated using (private_dev.is_admin());
drop policy if exists "dev_announcements_insert_admin" on dev.announcements;
create policy "dev_announcements_insert_admin" on dev.announcements for insert to authenticated with check (private_dev.is_admin());
drop policy if exists "dev_announcements_update_admin" on dev.announcements;
create policy "dev_announcements_update_admin" on dev.announcements for update to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_announcements_delete_admin" on dev.announcements;
create policy "dev_announcements_delete_admin" on dev.announcements for delete to authenticated using (private_dev.is_admin());

-- page_visits
drop policy if exists "dev_page_visits_insert_public" on dev.page_visits;
create policy "dev_page_visits_insert_public" on dev.page_visits for insert to anon, authenticated
  with check ((path like '/%') and (length(path) <= 120) and (length(visitor_id) >= 4) and (length(visitor_id) <= 80));
drop policy if exists "dev_page_visits_select_admin" on dev.page_visits;
create policy "dev_page_visits_select_admin" on dev.page_visits for select to authenticated using (private_dev.is_admin());
drop policy if exists "dev_page_visits_delete_admin" on dev.page_visits;
create policy "dev_page_visits_delete_admin" on dev.page_visits for delete to authenticated using (private_dev.is_admin());

-- push_subscriptions
drop policy if exists "dev_push_subscriptions_select_own" on dev.push_subscriptions;
create policy "dev_push_subscriptions_select_own" on dev.push_subscriptions for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "dev_push_subscriptions_insert_own" on dev.push_subscriptions;
create policy "dev_push_subscriptions_insert_own" on dev.push_subscriptions for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "dev_push_subscriptions_update_own" on dev.push_subscriptions;
create policy "dev_push_subscriptions_update_own" on dev.push_subscriptions for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "dev_push_subscriptions_delete_own" on dev.push_subscriptions;
create policy "dev_push_subscriptions_delete_own" on dev.push_subscriptions for delete to authenticated using ((select auth.uid()) = user_id);

-- manual_clients & loyalty_redemptions
drop policy if exists "dev_manual_clients_admin_all" on dev.manual_clients;
create policy "dev_manual_clients_admin_all" on dev.manual_clients for all to authenticated
  using (private_dev.is_admin()) with check (private_dev.is_admin());
drop policy if exists "dev_loyalty_redemptions_select_own_or_admin" on dev.loyalty_redemptions;
create policy "dev_loyalty_redemptions_select_own_or_admin" on dev.loyalty_redemptions for select to authenticated
  using (client_id = (select auth.uid()) or private_dev.is_admin());
drop policy if exists "dev_loyalty_redemptions_insert_own_or_admin" on dev.loyalty_redemptions;
create policy "dev_loyalty_redemptions_insert_own_or_admin" on dev.loyalty_redemptions for insert to authenticated
  with check (client_id = (select auth.uid()) or private_dev.is_admin());

-- -----------------------------------------------------------------------------
-- 5. RPC Functions in `dev.*` (100% isolated from `public.*`)
-- -----------------------------------------------------------------------------
create or replace function dev.check_email_registered(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from dev.profiles
    where lower(email) = lower(trim(coalesce(p_email, '')))
  );
$$;
revoke all on function dev.check_email_registered(text) from public;
grant execute on function dev.check_email_registered(text) to anon, authenticated;

create or replace function dev.get_busy_slots(p_date date)
returns table(start_time time without time zone, end_time time without time zone)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Debes iniciar sesión para consultar disponibilidad.';
  end if;

  return query
    select a.start_time, a.end_time
    from dev.appointments a
    where a.appointment_date = p_date
      and a.status <> 'cancelled'
    order by a.start_time asc;
end;
$$;
revoke all on function dev.get_busy_slots(date) from public;
grant execute on function dev.get_busy_slots(date) to authenticated;

create or replace function dev.redeem_promotion_use(p_promo_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if (select auth.uid()) is null then
    return false;
  end if;

  update dev.promotions
  set uses_count = uses_count + 1,
      updated_at = now()
  where id = p_promo_id
    and is_active = true
    and (max_uses is null or uses_count < max_uses);

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;
revoke all on function dev.redeem_promotion_use(uuid) from public;
grant execute on function dev.redeem_promotion_use(uuid) to authenticated;

create or replace function dev.get_studio_notification_email(p_secret text default null)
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado.';
  end if;

  select notification_email into v_email
  from dev.site_settings
  where id = 1;

  return v_email;
end;
$$;
revoke all on function dev.get_studio_notification_email(text) from public;
grant execute on function dev.get_studio_notification_email(text) to anon, authenticated;

create or replace function dev.claim_due_reminders(p_secret text default null)
returns setof dev.appointments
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para ejecutar recordatorios.';
  end if;

  select reminder_enabled, reminder_hours_before, studio_timezone
  into v_enabled, v_hours, v_tz
  from dev.site_settings
  where id = 1;

  if coalesce(v_enabled, false) = false then
    return;
  end if;

  v_hours := coalesce(v_hours, 24);
  v_tz := coalesce(nullif(trim(v_tz), ''), 'America/Bogota');

  return query
    update dev.appointments a
    set reminder_sent_at = now(),
        updated_at = now()
    where a.status in ('pending', 'confirmed')
      and a.reminder_sent_at is null
      and ((a.appointment_date + a.start_time) at time zone v_tz) > now()
      and ((a.appointment_date + a.start_time) at time zone v_tz) <= (now() + make_interval(hours => v_hours))
    returning a.*;
end;
$$;
revoke all on function dev.claim_due_reminders(text) from public;
grant execute on function dev.claim_due_reminders(text) to anon, authenticated;

create or replace function dev.get_push_subscriptions_for_dispatch(
  p_secret text default null,
  p_target_role text default null,
  p_user_id uuid default null,
  p_user_email text default null,
  p_birthday_month integer default null
)
returns table(id uuid, user_id uuid, role text, endpoint text, p256dh text, auth text)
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para consultar suscripciones push.';
  end if;

  return query
    select
      ps.id,
      ps.user_id,
      ps.role,
      ps.endpoint,
      ps.p256dh,
      ps.auth
    from dev.push_subscriptions ps
    left join dev.profiles pr on pr.id = ps.user_id
    where (p_target_role is null or ps.role = p_target_role)
      and (p_user_id is null or ps.user_id = p_user_id)
      and (
        p_user_email is null
        or lower(coalesce(pr.email, '')) = lower(trim(p_user_email))
      )
      and (
        p_birthday_month is null
        or (
          pr.birth_date is not null
          and extract(month from pr.birth_date)::integer = p_birthday_month
        )
      );
end;
$$;
revoke all on function dev.get_push_subscriptions_for_dispatch(text, text, uuid, text, integer) from public;
grant execute on function dev.get_push_subscriptions_for_dispatch(text, text, uuid, text, integer) to anon, authenticated;

create or replace function dev.delete_stale_push_subscriptions(
  p_secret text default null,
  p_endpoints text[] default array[]::text[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expected_secret text;
  v_deleted integer := 0;
begin
  select value into v_expected_secret
  from private.internal_secrets
  where key = 'reminder_rpc_secret';

  if not (
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para limpiar suscripciones push.';
  end if;

  if p_endpoints is null or array_length(p_endpoints, 1) is null then
    return 0;
  end if;

  delete from dev.push_subscriptions
  where endpoint = any(p_endpoints);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
revoke all on function dev.delete_stale_push_subscriptions(text, text[]) from public;
grant execute on function dev.delete_stale_push_subscriptions(text, text[]) to anon, authenticated;

create or replace function dev.claim_due_scheduled_announcements(
  p_secret text default null
)
returns setof dev.announcements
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para ejecutar avisos programados.';
  end if;

  return query
    update dev.announcements a
    set status = 'sent',
        sent_at = now()
    where a.status = 'scheduled'
      and a.scheduled_for is not null
      and a.scheduled_for <= now()
    returning a.*;
end;
$$;
revoke all on function dev.claim_due_scheduled_announcements(text) from public;
grant execute on function dev.claim_due_scheduled_announcements(text) to anon, authenticated;

create or replace function dev.get_scheduled_announcement_recipients(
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para consultar destinatarias.';
  end if;

  select coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota')
  into v_tz
  from dev.site_settings
  where id = 1;

  v_current_month := extract(month from (now() at time zone coalesce(v_tz, 'America/Bogota')))::integer;

  return query
    select p.id, p.email, p.full_name
    from dev.profiles p
    where p.role = 'client'
      and coalesce(trim(p.email), '') <> ''
      and (
        p_target_audience <> 'birthday_month'
        or (p.birth_date is not null and extract(month from p.birth_date)::integer = v_current_month)
      );
end;
$$;
revoke all on function dev.get_scheduled_announcement_recipients(text, text) from public;
grant execute on function dev.get_scheduled_announcement_recipients(text, text) to anon, authenticated;

create or replace function dev.update_scheduled_announcement_count(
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
    private_dev.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para actualizar conteo de avisos.';
  end if;

  if p_announcement_id is null then
    return;
  end if;

  update dev.announcements
  set sent_count = greatest(0, coalesce(p_sent_count, 0))
  where id = p_announcement_id;
end;
$$;
revoke all on function dev.update_scheduled_announcement_count(text, uuid, integer) from public;
grant execute on function dev.update_scheduled_announcement_count(text, uuid, integer) to anon, authenticated;

-- Attempt to expose `dev` schema to PostgREST automatically (also add `dev` in Dashboard -> Settings -> Data API -> Exposed schemas)
do $$
begin
  execute 'alter role authenticator set pgrst.db_schemas = ''public, graphql_public, dev''';
  perform pg_notify('pgrst', 'reload config');
exception when insufficient_privilege then
  null;
end $$;
