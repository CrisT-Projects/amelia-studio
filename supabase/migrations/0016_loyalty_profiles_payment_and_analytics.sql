-- =============================================================================
-- AMELIA Studio - Migration 0016:
-- 1. Loyalty Program (`loyalty_config` JSONB) & Payment Key (`payment_key`,
--    `payment_key_label`, `payment_instructions`) on `site_settings` and
--    `public_site_settings` (100% additive; Production `main` unaffected).
-- 2. Stamp tracking columns on `profiles` (`manual_stamp_adjustment`,
--    `loyalty_rewards_redeemed`) + `loyalty_redemptions` audit table.
-- 3. `manual_clients` table for admin-added clients + automatic account merge
--    in `private.handle_new_user()` when they register later.
-- 4. Updated `private.protect_profile_role()` & `private.validate_appointment_slot()`
--    supporting CLUB-CUMPLE & CLUB-SELLOS personal rewards safely.
-- =============================================================================

-- 1. SITE SETTINGS & PUBLIC MIRROR COLUMNS
alter table public.site_settings
  add column if not exists payment_key text not null default '',
  add column if not exists payment_key_label text not null default 'Llave de pago',
  add column if not exists payment_instructions text not null default '',
  add column if not exists loyalty_config jsonb default null;

alter table public.public_site_settings
  add column if not exists payment_key text not null default '',
  add column if not exists payment_key_label text not null default 'Llave de pago',
  add column if not exists payment_instructions text not null default '',
  add column if not exists loyalty_config jsonb default null;

-- Keep mirror sync trigger updated (includes theme_studio_config + payment + loyalty)
alter table public.site_settings
  add column if not exists theme_studio_config jsonb default null;
alter table public.public_site_settings
  add column if not exists theme_studio_config jsonb default null;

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

update public.public_site_settings p
set
  theme_studio_config = s.theme_studio_config,
  payment_key = s.payment_key,
  payment_key_label = s.payment_key_label,
  payment_instructions = s.payment_instructions,
  loyalty_config = s.loyalty_config
from public.site_settings s
where p.id = s.id;

-- 2. PROFILES LOYALTY COLUMNS + MANUAL CLIENTS TABLE
alter table public.profiles
  add column if not exists manual_stamp_adjustment integer not null default 0,
  add column if not exists loyalty_rewards_redeemed integer not null default 0;

create table if not exists public.manual_clients (
  id uuid primary key default gen_random_uuid(),
  email text not null default '',
  full_name text not null,
  phone text not null default '',
  birth_date date,
  manual_stamp_adjustment integer not null default 0,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_manual_clients_email_lower
  on public.manual_clients (lower(email))
  where email <> '';

alter table public.manual_clients enable row level security;

drop policy if exists "manual_clients_admin_all" on public.manual_clients;
create policy "manual_clients_admin_all"
  on public.manual_clients for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- Auto-merge manual client record if they later sign up with the same email
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_role text;
  v_email text;
  v_manual record;
begin
  v_email := lower(trim(coalesce(new.email, '')));
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(v_email, '@', 1)
  );

  v_role := case
    when v_email in ('yosisgamarra@gmail.com', 'rosatarazona9612@gmail.com') then 'admin'
    else 'client'
  end;

  select * into v_manual
  from public.manual_clients
  where email <> '' and lower(trim(email)) = v_email
  limit 1;

  insert into public.profiles (
    id, email, full_name, phone, birth_date, manual_stamp_adjustment, role
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(v_manual.full_name), ''), v_name),
    coalesce(v_manual.phone, ''),
    v_manual.birth_date,
    coalesce(v_manual.manual_stamp_adjustment, 0),
    v_role
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when public.profiles.full_name = '' then excluded.full_name
          else public.profiles.full_name
        end,
        updated_at = now();

  if v_manual.id is not null then
    update public.appointments
    set client_id = new.id
    where lower(trim(client_email)) = v_email;

    delete from public.manual_clients where id = v_manual.id;
  end if;

  return new;
end;
$$;

-- 3. LOYALTY REDEMPTIONS AUDIT TABLE
create table if not exists public.loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  reward_type text not null check (reward_type in ('birthday_tier', 'stamp_reward')),
  appointment_id uuid references public.appointments(id) on delete set null,
  cycle_key text not null default '',
  discount_amount numeric(12, 2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_loyalty_redemptions_client
  on public.loyalty_redemptions (client_id, reward_type, created_at desc);

alter table public.loyalty_redemptions enable row level security;

drop policy if exists "loyalty_redemptions_select_own_or_admin" on public.loyalty_redemptions;
create policy "loyalty_redemptions_select_own_or_admin"
  on public.loyalty_redemptions for select
  to authenticated
  using (client_id = (select auth.uid()) or private.is_admin());

drop policy if exists "loyalty_redemptions_insert_own_or_admin" on public.loyalty_redemptions;
create policy "loyalty_redemptions_insert_own_or_admin"
  on public.loyalty_redemptions for insert
  to authenticated
  with check (client_id = (select auth.uid()) or private.is_admin());

-- 4. PROTECT PROFILE LOYALTY COLUMNS FROM NON-ADMIN TAMPERING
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

-- 5. APPOINTMENT TRIGGER: ADMIN UNRESTRICTED + CLUB-CUMPLE / CLUB-SELLOS VALIDATION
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
    or private.is_admin();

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
    perform pg_advisory_xact_lock(hashtext('amelia_appt_date_' || new.appointment_date::text));

    select
      working_days,
      coalesce(min_booking_notice_hours, 2),
      coalesce(max_booking_advance_days, 30),
      coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota'),
      loyalty_config
    into v_working_days, v_min_notice, v_max_days, v_tz, v_loyalty
    from public.site_settings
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
    from public.services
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
      select * into v_profile from public.profiles where id = new.client_id;
      if v_profile.birth_date is null
         or extract(month from v_profile.birth_date)::integer <> extract(month from v_today_local)::integer then
        raise exception 'El beneficio de cumpleaños solo aplica durante tu mes de cumpleaños.';
      end if;
      if coalesce((v_loyalty ->> 'birthdayEnabled')::boolean, true) = false then
        raise exception 'El programa de cumpleaños no está activo en este momento.';
      end if;
    elsif v_code = 'CLUB-SELLOS' then
      select * into v_profile from public.profiles where id = new.client_id;
      if coalesce((v_loyalty ->> 'stampsEnabled')::boolean, true) = false then
        raise exception 'La tarjeta de sellos no está activa en este momento.';
      end if;
      v_window_days := greatest(15, coalesce((v_loyalty ->> 'stampsWindowDays')::integer, 180));
      v_stamps_req := greatest(2, coalesce((v_loyalty ->> 'stampsRequired')::integer, 6));

      select count(*) into v_completed_count
      from public.appointments
      where client_id = new.client_id
        and status = 'completed'
        and appointment_date >= (v_today_local - v_window_days);

      if (v_completed_count + coalesce(v_profile.manual_stamp_adjustment, 0) - (coalesce(v_profile.loyalty_rewards_redeemed, 0) * v_stamps_req)) < v_stamps_req then
        raise exception 'Aún no completas los sellos necesarios para canjear este premio.';
      end if;

      if tg_op = 'INSERT' then
        update public.profiles
        set loyalty_rewards_redeemed = loyalty_rewards_redeemed + 1,
            updated_at = now()
        where id = new.client_id;
      end if;
    else
      select * into v_promo
      from public.promotions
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
