-- ============================================================
-- AMELIA Studio - Initial Database Schema, RLS, RPC & Storage
-- ============================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text not null default '',
  role text not null default 'client' check (role in ('admin', 'client')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_email_lower on public.profiles (lower(email));

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_role text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );

  v_role := case
    when lower(coalesce(new.email, '')) = 'yosisgamarra@gmail.com' then 'admin'
    else 'client'
  end;

  insert into public.profiles (id, email, full_name, role)
  values (new.id, coalesce(new.email, ''), v_name, v_role)
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when public.profiles.full_name = '' then excluded.full_name
          else public.profiles.full_name
        end,
        updated_at = now();

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    if current_user not in ('postgres', 'supabase_admin', 'service_role')
       and not private.is_admin() then
      raise exception 'No tienes permisos para modificar el rol.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_protect_profile_role
  before update on public.profiles
  for each row execute function private.protect_profile_role();

-- 2. SITE SETTINGS
create table if not exists public.site_settings (
  id integer primary key default 1 check (id = 1),
  brand_name text not null default 'AMELIA',
  brand_tagline text not null default 'Nail Studio & Manicuría de Autor',
  logo_url text not null default '/amelia-logo.jpg',
  theme_preset text not null default 'champagne'
    check (theme_preset in ('champagne', 'rose-velvet', 'sage-botanical', 'noir-luxe', 'espresso-cream')),
  custom_primary text,
  custom_accent text,
  custom_background text,
  currency_code text not null default 'COP',
  currency_locale text not null default 'es-CO',
  notification_email text not null default 'yosisgamarra@gmail.com',
  work_start_time time not null default '09:00:00',
  work_end_time time not null default '18:00:00',
  slot_interval_minutes integer not null default 30 check (slot_interval_minutes in (15, 30, 60)),
  updated_at timestamptz not null default now()
);

insert into public.site_settings (id)
values (1)
on conflict (id) do nothing;

-- 3. SERVICES CATALOG
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  category text not null default 'main' check (category in ('main', 'addon')),
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 480),
  price numeric(12, 2) not null default 0 check (price >= 0),
  allow_quantity boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_services_active_category on public.services (is_active, category, sort_order);

-- 4. BLOCKED DATES
create table if not exists public.blocked_dates (
  id uuid primary key default gen_random_uuid(),
  blocked_date date not null unique,
  reason text not null default 'Sin servicio',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_blocked_dates_created_by on public.blocked_dates (created_by);

-- 5. APPOINTMENTS
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  client_name text not null,
  client_email text not null,
  main_service_id uuid references public.services(id) on delete set null,
  main_service_name text not null,
  main_service_price numeric(12, 2) not null default 0 check (main_service_price >= 0),
  main_service_duration integer not null check (main_service_duration > 0),
  addons jsonb not null default '[]'::jsonb,
  appointment_date date not null,
  start_time time not null,
  end_time time not null,
  total_duration_minutes integer not null check (total_duration_minutes > 0),
  total_price numeric(12, 2) not null default 0 check (total_price >= 0),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_appointments_time_order check (end_time > start_time)
);

create index if not exists idx_appointments_date_status on public.appointments (appointment_date, status);
create index if not exists idx_appointments_client_date on public.appointments (client_id, appointment_date desc);
create index if not exists idx_appointments_main_service on public.appointments (main_service_id);

create or replace function private.validate_appointment_slot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();

  if new.status <> 'cancelled' then
    perform pg_advisory_xact_lock(hashtext('amelia_appt_date_' || new.appointment_date::text));

    if exists (
      select 1
      from public.blocked_dates
      where blocked_date = new.appointment_date
    ) then
      raise exception 'Esta fecha está bloqueada y no tiene servicio disponible.';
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

create trigger trg_validate_appointment_slot
  before insert or update on public.appointments
  for each row execute function private.validate_appointment_slot();

create or replace function public.get_busy_slots(p_date date)
returns table (start_time time, end_time time)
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
    from public.appointments a
    where a.appointment_date = p_date
      and a.status <> 'cancelled'
    order by a.start_time asc;
end;
$$;

revoke all on function public.get_busy_slots(date) from public;
revoke all on function public.get_busy_slots(date) from anon;
grant execute on function public.get_busy_slots(date) to authenticated;

alter table public.profiles enable row level security;
alter table public.site_settings enable row level security;
alter table public.services enable row level security;
alter table public.blocked_dates enable row level security;
alter table public.appointments enable row level security;

grant select on public.site_settings, public.services, public.blocked_dates to anon;
grant select, insert, update, delete on public.profiles, public.site_settings, public.services, public.blocked_dates, public.appointments to authenticated;

create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id or private.is_admin());

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id and role = 'client');

create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id or private.is_admin())
  with check ((select auth.uid()) = id or private.is_admin());

create policy "site_settings_select_public"
  on public.site_settings for select
  to anon, authenticated
  using (true);

create policy "site_settings_update_admin"
  on public.site_settings for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "services_select_active_or_admin"
  on public.services for select
  to anon, authenticated
  using (is_active = true or private.is_admin());

create policy "services_insert_admin"
  on public.services for insert
  to authenticated
  with check (private.is_admin());

create policy "services_update_admin"
  on public.services for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "services_delete_admin"
  on public.services for delete
  to authenticated
  using (private.is_admin());

create policy "blocked_dates_select_public"
  on public.blocked_dates for select
  to anon, authenticated
  using (true);

create policy "blocked_dates_insert_admin"
  on public.blocked_dates for insert
  to authenticated
  with check (private.is_admin());

create policy "blocked_dates_update_admin"
  on public.blocked_dates for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "blocked_dates_delete_admin"
  on public.blocked_dates for delete
  to authenticated
  using (private.is_admin());

create policy "appointments_select_own_or_admin"
  on public.appointments for select
  to authenticated
  using ((select auth.uid()) = client_id or private.is_admin());

create policy "appointments_insert_own_or_admin"
  on public.appointments for insert
  to authenticated
  with check (
    ((select auth.uid()) = client_id and status = 'pending')
    or private.is_admin()
  );

create policy "appointments_update_admin_or_client_cancel"
  on public.appointments for update
  to authenticated
  using (
    private.is_admin()
    or ((select auth.uid()) = client_id and status in ('pending', 'confirmed'))
  )
  with check (
    private.is_admin()
    or ((select auth.uid()) = client_id and status = 'cancelled')
  );

create policy "appointments_delete_admin"
  on public.appointments for delete
  to authenticated
  using (private.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'brand-assets',
  'brand-assets',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
on conflict (id) do nothing;

create policy "brand_assets_public_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'brand-assets');

create policy "brand_assets_admin_insert"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'brand-assets' and private.is_admin());

create policy "brand_assets_admin_update"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'brand-assets' and private.is_admin())
  with check (bucket_id = 'brand-assets' and private.is_admin());

create policy "brand_assets_admin_delete"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'brand-assets' and private.is_admin());

insert into public.services (name, description, category, duration_minutes, price, allow_quantity, sort_order)
values
  ('Manicura Semipermanente', 'Limpieza profunda de cutícula, limado y esmaltado semipermanente de larga duración.', 'main', 60, 45000, false, 1),
  ('Manicura Rusa + Nivelación', 'Manicura en seco con torno y refuerzo con base rubber o kapping para mayor resistencia.', 'main', 90, 65000, false, 2),
  ('Acrílico o Polygel Esculpido', 'Extensión personalizada con estructura elegante y acabado profesional.', 'main', 120, 95000, false, 3),
  ('Manicura Tradicional Spa', 'Cuidado completo, exfoliación suave, hidratación y esmaltado tradicional.', 'main', 45, 35000, false, 4),
  ('Pedicura Semipermanente Spa', 'Limpieza profunda, exfoliación e hidratación con esmaltado semipermanente.', 'main', 60, 55000, false, 5),
  ('Diseño Nail Art (por uña)', 'Diseño personalizado a mano alzada por cada uña adicional.', 'addon', 15, 6000, true, 10),
  ('Efecto Glazed / Chrome / Francés', 'Acabado espejo, perla o francés clásico en todas las uñas.', 'addon', 15, 12000, false, 11),
  ('Pedrería o Cristales (por uña)', 'Aplicación de cristales o accesorios delicados por uña.', 'addon', 10, 5000, true, 12),
  ('Retiro de Material Anterior', 'Retiro seguro y cuidadoso de semipermanente, gel o acrílico previo.', 'addon', 30, 15000, false, 13);
