-- ============================================================
-- AMELIA Studio - Migration 0010:
-- Native Web Push subscriptions for Admin & Clients (PWA)
-- ============================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'client')),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

create index if not exists idx_push_subscriptions_role
  on public.push_subscriptions (role);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own
  on public.push_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own
  on public.push_subscriptions
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_update_own on public.push_subscriptions;
create policy push_subscriptions_update_own
  on public.push_subscriptions
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own
  on public.push_subscriptions
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- Server-only RPC to fetch target push subscriptions for dispatching notifications.
-- Authorized via private.internal_secrets ('reminder_rpc_secret') or admin session.
create or replace function public.get_push_subscriptions_for_dispatch(
  p_secret text default null,
  p_target_role text default null,
  p_user_id uuid default null,
  p_user_email text default null,
  p_birthday_month integer default null
)
returns table (
  id uuid,
  user_id uuid,
  role text,
  endpoint text,
  p256dh text,
  auth text
)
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
    private.is_admin()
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
    from public.push_subscriptions ps
    left join public.profiles pr on pr.id = ps.user_id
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

revoke all on function public.get_push_subscriptions_for_dispatch(text, text, uuid, text, integer) from public;
grant execute on function public.get_push_subscriptions_for_dispatch(text, text, uuid, text, integer) to anon, authenticated;

-- Server-only RPC to clean up expired/revoked endpoints (404 / 410 from push services).
create or replace function public.delete_stale_push_subscriptions(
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
    private.is_admin()
    or (p_secret is not null and v_expected_secret is not null and p_secret = v_expected_secret)
  ) then
    raise exception 'No autorizado para limpiar suscripciones push.';
  end if;

  if p_endpoints is null or array_length(p_endpoints, 1) is null then
    return 0;
  end if;

  delete from public.push_subscriptions
  where endpoint = any(p_endpoints);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.delete_stale_push_subscriptions(text, text[]) from public;
grant execute on function public.delete_stale_push_subscriptions(text, text[]) to anon, authenticated;
