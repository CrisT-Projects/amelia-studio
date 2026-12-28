-- =============================================================================
-- AMELIA Studio — Migration 0019:
-- Self-Service Encrypted SMTP Email Settings (Isolated for Production & Dev)
-- - Stores encrypted SMTP credentials in `private.smtp_settings` (Production)
--   and `private_dev.smtp_settings` (Development) — NEVER exposed to PostgREST
-- - Exposes admin-only metadata/upsert/clear RPCs + server-secret dispatch RPC
--   in both `public` and `dev` schemas
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Production private table & `public.*` RPCs
-- -----------------------------------------------------------------------------
create table if not exists private.smtp_settings (
  id integer primary key check (id = 1),
  smtp_user text not null default '',
  smtp_pass_encrypted text not null default '',
  smtp_host text not null default 'smtp.gmail.com',
  smtp_port integer not null default 465 check (smtp_port > 0 and smtp_port <= 65535),
  from_name text not null default 'AMELIA Studio',
  updated_at timestamptz not null default now()
);

revoke all on table private.smtp_settings from public, anon, authenticated;

create or replace function public.get_smtp_config_public_meta()
returns table (
  smtp_user text,
  smtp_host text,
  smtp_port integer,
  from_name text,
  has_password boolean,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo la administradora puede consultar la configuración de correo.';
  end if;

  return query
    select
      s.smtp_user,
      s.smtp_host,
      s.smtp_port,
      s.from_name,
      (coalesce(length(trim(s.smtp_pass_encrypted)), 0) > 0) as has_password,
      s.updated_at
    from private.smtp_settings s
    where s.id = 1;
end;
$$;

revoke all on function public.get_smtp_config_public_meta() from public;
grant execute on function public.get_smtp_config_public_meta() to authenticated;

create or replace function public.upsert_smtp_config(
  p_smtp_user text,
  p_smtp_pass_encrypted text default null,
  p_smtp_host text default 'smtp.gmail.com',
  p_smtp_port integer default 465,
  p_from_name text default 'AMELIA Studio'
)
returns table (
  smtp_user text,
  smtp_host text,
  smtp_port integer,
  from_name text,
  has_password boolean,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_pass text;
  v_final_pass text;
  v_clean_user text := lower(trim(coalesce(p_smtp_user, '')));
  v_clean_host text := coalesce(nullif(trim(p_smtp_host), ''), 'smtp.gmail.com');
  v_clean_port integer := coalesce(p_smtp_port, 465);
  v_clean_name text := coalesce(nullif(trim(p_from_name), ''), 'AMELIA Studio');
begin
  if not private.is_admin() then
    raise exception 'Solo la administradora puede modificar el correo de notificaciones.';
  end if;

  if v_clean_user = '' or position('@' in v_clean_user) < 2 then
    raise exception 'Ingresa un correo remitente válido.';
  end if;

  if v_clean_port < 1 or v_clean_port > 65535 then
    raise exception 'El puerto SMTP debe estar entre 1 y 65535.';
  end if;

  select s.smtp_pass_encrypted into v_existing_pass
  from private.smtp_settings s
  where s.id = 1;

  if p_smtp_pass_encrypted is not null and length(trim(p_smtp_pass_encrypted)) > 0 then
    v_final_pass := trim(p_smtp_pass_encrypted);
  else
    v_final_pass := coalesce(v_existing_pass, '');
  end if;

  if length(trim(v_final_pass)) = 0 then
    raise exception 'Ingresa la contraseña de aplicación para guardar esta cuenta de correo.';
  end if;

  insert into private.smtp_settings (
    id, smtp_user, smtp_pass_encrypted, smtp_host, smtp_port, from_name, updated_at
  )
  values (
    1, v_clean_user, v_final_pass, v_clean_host, v_clean_port, v_clean_name, now()
  )
  on conflict (id) do update set
    smtp_user = excluded.smtp_user,
    smtp_pass_encrypted = excluded.smtp_pass_encrypted,
    smtp_host = excluded.smtp_host,
    smtp_port = excluded.smtp_port,
    from_name = excluded.from_name,
    updated_at = now();

  return query
    select
      s.smtp_user,
      s.smtp_host,
      s.smtp_port,
      s.from_name,
      (coalesce(length(trim(s.smtp_pass_encrypted)), 0) > 0) as has_password,
      s.updated_at
    from private.smtp_settings s
    where s.id = 1;
end;
$$;

revoke all on function public.upsert_smtp_config(text, text, text, integer, text) from public;
grant execute on function public.upsert_smtp_config(text, text, text, integer, text) to authenticated;

create or replace function public.clear_smtp_config()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo la administradora puede restablecer la configuración de correo.';
  end if;

  delete from private.smtp_settings where id = 1;
end;
$$;

revoke all on function public.clear_smtp_config() from public;
grant execute on function public.clear_smtp_config() to authenticated;

create or replace function public.get_smtp_config_for_dispatch(
  p_secret text default null
)
returns table (
  smtp_user text,
  smtp_pass_encrypted text,
  smtp_host text,
  smtp_port integer,
  from_name text
)
language plpgsql
stable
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
    raise exception 'No autorizado para leer credenciales SMTP.';
  end if;

  return query
    select
      s.smtp_user,
      s.smtp_pass_encrypted,
      s.smtp_host,
      s.smtp_port,
      s.from_name
    from private.smtp_settings s
    where s.id = 1;
end;
$$;

revoke all on function public.get_smtp_config_for_dispatch(text) from public;
grant execute on function public.get_smtp_config_for_dispatch(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Development isolated private table (`private_dev.smtp_settings`) & `dev.*` RPCs
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'dev')
     and exists (select 1 from information_schema.schemata where schema_name = 'private_dev') then

    create table if not exists private_dev.smtp_settings (
      id integer primary key check (id = 1),
      smtp_user text not null default '',
      smtp_pass_encrypted text not null default '',
      smtp_host text not null default 'smtp.gmail.com',
      smtp_port integer not null default 465 check (smtp_port > 0 and smtp_port <= 65535),
      from_name text not null default 'AMELIA Studio',
      updated_at timestamptz not null default now()
    );

    revoke all on table private_dev.smtp_settings from public, anon, authenticated;

    create or replace function dev.get_smtp_config_public_meta()
    returns table (
      smtp_user text,
      smtp_host text,
      smtp_port integer,
      from_name text,
      has_password boolean,
      updated_at timestamptz
    )
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $fn$
    begin
      if not private_dev.is_admin() then
        raise exception 'Solo la administradora puede consultar la configuración de correo.';
      end if;

      return query
        select
          s.smtp_user,
          s.smtp_host,
          s.smtp_port,
          s.from_name,
          (coalesce(length(trim(s.smtp_pass_encrypted)), 0) > 0) as has_password,
          s.updated_at
        from private_dev.smtp_settings s
        where s.id = 1;
    end;
    $fn$;

    revoke all on function dev.get_smtp_config_public_meta() from public;
    grant execute on function dev.get_smtp_config_public_meta() to authenticated;

    create or replace function dev.upsert_smtp_config(
      p_smtp_user text,
      p_smtp_pass_encrypted text default null,
      p_smtp_host text default 'smtp.gmail.com',
      p_smtp_port integer default 465,
      p_from_name text default 'AMELIA Studio'
    )
    returns table (
      smtp_user text,
      smtp_host text,
      smtp_port integer,
      from_name text,
      has_password boolean,
      updated_at timestamptz
    )
    language plpgsql
    security definer
    set search_path = ''
    as $fn$
    declare
      v_existing_pass text;
      v_final_pass text;
      v_clean_user text := lower(trim(coalesce(p_smtp_user, '')));
      v_clean_host text := coalesce(nullif(trim(p_smtp_host), ''), 'smtp.gmail.com');
      v_clean_port integer := coalesce(p_smtp_port, 465);
      v_clean_name text := coalesce(nullif(trim(p_from_name), ''), 'AMELIA Studio');
    begin
      if not private_dev.is_admin() then
        raise exception 'Solo la administradora puede modificar el correo de notificaciones.';
      end if;

      if v_clean_user = '' or position('@' in v_clean_user) < 2 then
        raise exception 'Ingresa un correo remitente válido.';
      end if;

      if v_clean_port < 1 or v_clean_port > 65535 then
        raise exception 'El puerto SMTP debe estar entre 1 y 65535.';
      end if;

      select s.smtp_pass_encrypted into v_existing_pass
      from private_dev.smtp_settings s
      where s.id = 1;

      if p_smtp_pass_encrypted is not null and length(trim(p_smtp_pass_encrypted)) > 0 then
        v_final_pass := trim(p_smtp_pass_encrypted);
      else
        v_final_pass := coalesce(v_existing_pass, '');
      end if;

      if length(trim(v_final_pass)) = 0 then
        raise exception 'Ingresa la contraseña de aplicación para guardar esta cuenta de correo.';
      end if;

      insert into private_dev.smtp_settings (
        id, smtp_user, smtp_pass_encrypted, smtp_host, smtp_port, from_name, updated_at
      )
      values (
        1, v_clean_user, v_final_pass, v_clean_host, v_clean_port, v_clean_name, now()
      )
      on conflict (id) do update set
        smtp_user = excluded.smtp_user,
        smtp_pass_encrypted = excluded.smtp_pass_encrypted,
        smtp_host = excluded.smtp_host,
        smtp_port = excluded.smtp_port,
        from_name = excluded.from_name,
        updated_at = now();

      return query
        select
          s.smtp_user,
          s.smtp_host,
          s.smtp_port,
          s.from_name,
          (coalesce(length(trim(s.smtp_pass_encrypted)), 0) > 0) as has_password,
          s.updated_at
        from private_dev.smtp_settings s
        where s.id = 1;
    end;
    $fn$;

    revoke all on function dev.upsert_smtp_config(text, text, text, integer, text) from public;
    grant execute on function dev.upsert_smtp_config(text, text, text, integer, text) to authenticated;

    create or replace function dev.clear_smtp_config()
    returns void
    language plpgsql
    security definer
    set search_path = ''
    as $fn$
    begin
      if not private_dev.is_admin() then
        raise exception 'Solo la administradora puede restablecer la configuración de correo.';
      end if;

      delete from private_dev.smtp_settings where id = 1;
    end;
    $fn$;

    revoke all on function dev.clear_smtp_config() from public;
    grant execute on function dev.clear_smtp_config() to authenticated;

    create or replace function dev.get_smtp_config_for_dispatch(
      p_secret text default null
    )
    returns table (
      smtp_user text,
      smtp_pass_encrypted text,
      smtp_host text,
      smtp_port integer,
      from_name text
    )
    language plpgsql
    stable
    security definer
    set search_path = ''
    as $fn$
    declare
      v_expected_secret text;
    begin
      select value into v_expected_secret
      from private.internal_secrets
      where key = 'reminder_rpc_secret';

      if not (
        private_dev.is_admin()
        or (
          p_secret is not null
          and v_expected_secret is not null
          and p_secret = v_expected_secret
        )
      ) then
        raise exception 'No autorizado para leer credenciales SMTP.';
      end if;

      return query
        select
          s.smtp_user,
          s.smtp_pass_encrypted,
          s.smtp_host,
          s.smtp_port,
          s.from_name
        from private_dev.smtp_settings s
        where s.id = 1;
    end;
    $fn$;

    revoke all on function dev.get_smtp_config_for_dispatch(text) from public;
    grant execute on function dev.get_smtp_config_for_dispatch(text) to anon, authenticated;
  end if;
end $$;
