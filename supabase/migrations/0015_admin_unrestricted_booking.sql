-- =============================================================================
-- AMELIA Studio - Migration 0015:
-- Allow administrators (`v_is_privileged`) to schedule and edit appointments
-- at ANY date and ANY time without restrictions (including non-working days,
-- full-day or partial blocked dates, and overlapping times), while preserving
-- 100% strict validation & security for non-admin clients.
-- =============================================================================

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
      coalesce(nullif(trim(studio_timezone), ''), 'America/Bogota')
    into v_working_days, v_min_notice, v_max_days, v_tz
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
