-- =============================================================================
-- AMELIA Studio — Migration 0020:
-- Safe Admin Client Deletion (Isolated for Production `public` & Dev `dev`)
-- - Grants DELETE on profiles (restricted to role = 'client' via RLS)
-- - Creates atomic SECURITY DEFINER RPC `admin_delete_client(p_client_id, p_is_manual)`
--   in both `public` and `dev` schemas so DEV deletions never affect Production
--   and admin accounts can never be deleted
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Production (`public`) policy & RPC
-- -----------------------------------------------------------------------------
grant delete on public.profiles to authenticated;

drop policy if exists "profiles_delete_admin" on public.profiles;
create policy "profiles_delete_admin"
  on public.profiles for delete
  to authenticated
  using (private.is_admin() and role = 'client');

create or replace function public.admin_delete_client(
  p_client_id uuid,
  p_is_manual boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_deleted integer := 0;
begin
  if not private.is_admin() then
    raise exception 'Solo la administradora puede eliminar clientas.';
  end if;

  if p_client_id is null then
    return false;
  end if;

  if coalesce(p_is_manual, false) then
    delete from public.manual_clients
    where id = p_client_id;

    get diagnostics v_deleted = row_count;
    return v_deleted > 0;
  end if;

  -- Guard: only allow deleting client accounts (never admin accounts)
  select lower(trim(coalesce(email, '')))
  into v_email
  from public.profiles
  where id = p_client_id
    and role = 'client';

  if not found then
    raise exception 'No se encontró la clienta o no se puede eliminar una cuenta administradora.';
  end if;

  -- Clean up dependent rows explicitly
  delete from public.push_subscriptions where user_id = p_client_id;
  delete from public.loyalty_redemptions where client_id = p_client_id;
  delete from public.appointments where client_id = p_client_id;

  if v_email <> '' then
    delete from public.manual_clients where lower(trim(email)) = v_email;
  end if;

  delete from public.profiles
  where id = p_client_id
    and role = 'client';

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.admin_delete_client(uuid, boolean) from public;
grant execute on function public.admin_delete_client(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Development (`dev`) isolated policy & RPC
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'dev')
     and exists (select 1 from information_schema.schemata where schema_name = 'private_dev') then

    grant delete on dev.profiles to authenticated;

    drop policy if exists "dev_profiles_delete_admin" on dev.profiles;
    create policy "dev_profiles_delete_admin"
      on dev.profiles for delete
      to authenticated
      using (private_dev.is_admin() and role = 'client');

    create or replace function dev.admin_delete_client(
      p_client_id uuid,
      p_is_manual boolean default false
    )
    returns boolean
    language plpgsql
    security definer
    set search_path = ''
    as $fn$
    declare
      v_email text;
      v_deleted integer := 0;
    begin
      if not private_dev.is_admin() then
        raise exception 'Solo la administradora puede eliminar clientas.';
      end if;

      if p_client_id is null then
        return false;
      end if;

      if coalesce(p_is_manual, false) then
        delete from dev.manual_clients
        where id = p_client_id;

        get diagnostics v_deleted = row_count;
        return v_deleted > 0;
      end if;

      select lower(trim(coalesce(email, '')))
      into v_email
      from dev.profiles
      where id = p_client_id
        and role = 'client';

      if not found then
        raise exception 'No se encontró la clienta o no se puede eliminar una cuenta administradora.';
      end if;

      delete from dev.push_subscriptions where user_id = p_client_id;
      delete from dev.loyalty_redemptions where client_id = p_client_id;
      delete from dev.appointments where client_id = p_client_id;

      if v_email <> '' then
        delete from dev.manual_clients where lower(trim(email)) = v_email;
      end if;

      delete from dev.profiles
      where id = p_client_id
        and role = 'client';

      get diagnostics v_deleted = row_count;
      return v_deleted > 0;
    end;
    $fn$;

    revoke all on function dev.admin_delete_client(uuid, boolean) from public;
    grant execute on function dev.admin_delete_client(uuid, boolean) to authenticated;
  end if;
end $$;
