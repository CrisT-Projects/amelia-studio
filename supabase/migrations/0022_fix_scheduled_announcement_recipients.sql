-- =============================================================================
-- AMELIA Studio — Migration 0022:
-- Fix ambiguous column reference "id" inside get_scheduled_announcement_recipients
-- in both public (Production) and dev (Development) schemas.
-- Previously, `where id = 1` collided with the RETURNS TABLE(id uuid, ...) output
-- variable, raising Postgres error 42702 at runtime during scheduled dispatch.
-- =============================================================================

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
  select s.value into v_expected_secret
  from private.internal_secrets s
  where s.key = 'reminder_rpc_secret';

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

  select coalesce(nullif(trim(st.studio_timezone), ''), 'America/Bogota')
  into v_tz
  from public.site_settings st
  where st.id = 1;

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
  select s.value into v_expected_secret
  from private.internal_secrets s
  where s.key = 'reminder_rpc_secret';

  if not (
    private_dev.is_admin()
    or (
      p_secret is not null
      and v_expected_secret is not null
      and p_secret = v_expected_secret
    )
  ) then
    raise exception 'No autorizado para consultar destinatarias.';
  end if;

  select coalesce(nullif(trim(st.studio_timezone), ''), 'America/Bogota')
  into v_tz
  from dev.site_settings st
  where st.id = 1;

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

-- Allow general informative announcements ('info') separate from privacy/legal notices ('legal')
alter table public.announcements
  drop constraint if exists announcements_announcement_kind_check;
alter table public.announcements
  add constraint announcements_announcement_kind_check
  check (announcement_kind in ('promo', 'info', 'legal'));

alter table dev.announcements
  drop constraint if exists announcements_announcement_kind_check;
alter table dev.announcements
  add constraint announcements_announcement_kind_check
  check (announcement_kind in ('promo', 'info', 'legal'));
