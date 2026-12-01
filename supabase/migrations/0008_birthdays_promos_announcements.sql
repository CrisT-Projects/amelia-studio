-- =============================================================================
-- AMELIA Studio — Migration 0008:
-- 1. Allow clients to modify their own pending/confirmed appointments (status -> pending)
-- 2. Client birth_date on profiles (for birthday month discount code)
-- 3. Promotions / Vouchers table (public.promotions) + safe atomic redeem RPC
-- 4. Promotional Announcements history table (public.announcements)
-- 5. Promo code + discount tracking on appointments
-- =============================================================================

-- 1. Allow clients to update their own pending/confirmed appointment to pending (modified) or cancelled
alter policy "appointments_update_admin_or_client_cancel"
  on public.appointments
  with check (
    private.is_admin()
    or ((select auth.uid()) = client_id and status in ('pending', 'cancelled'))
  );

-- 2. Client birthday tracking on profiles
alter table public.profiles
  add column if not exists birth_date date,
  add column if not exists birthday_code_last_sent_year integer;

-- 3. Promotions & Vouchers
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null default '',
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value numeric(12, 2) not null check (discount_value > 0),
  is_birthday_promo boolean not null default false,
  is_active boolean not null default true,
  valid_from date,
  valid_until date,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_promotions_active_birthday
  on public.promotions (is_active, is_birthday_promo);

alter table public.promotions enable row level security;

grant select, insert, update, delete on public.promotions to authenticated;

create policy "promotions_select_active_or_admin"
  on public.promotions for select
  to authenticated
  using (is_active = true or private.is_admin());

create policy "promotions_insert_admin"
  on public.promotions for insert
  to authenticated
  with check (private.is_admin());

create policy "promotions_update_admin"
  on public.promotions for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

create policy "promotions_delete_admin"
  on public.promotions for delete
  to authenticated
  using (private.is_admin());

-- Atomic safe promotion usage increment for authenticated bookings
create or replace function public.redeem_promotion_use(p_promo_id uuid)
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

  update public.promotions
  set uses_count = uses_count + 1,
      updated_at = now()
  where id = p_promo_id
    and is_active = true
    and (max_uses is null or uses_count < max_uses);

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.redeem_promotion_use(uuid) from public;
grant execute on function public.redeem_promotion_use(uuid) to authenticated;

-- 4. Promotional Announcements Log
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  promo_id uuid references public.promotions(id) on delete set null,
  target_audience text not null default 'all_clients'
    check (target_audience in ('all_clients', 'birthday_month')),
  sent_count integer not null default 0 check (sent_count >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_announcements_created_at
  on public.announcements (created_at desc);

alter table public.announcements enable row level security;

grant select, insert, delete on public.announcements to authenticated;

create policy "announcements_select_admin"
  on public.announcements for select
  to authenticated
  using (private.is_admin());

create policy "announcements_insert_admin"
  on public.announcements for insert
  to authenticated
  with check (private.is_admin());

create policy "announcements_delete_admin"
  on public.announcements for delete
  to authenticated
  using (private.is_admin());

-- 5. Promo code + discount tracking on appointments
alter table public.appointments
  add column if not exists promo_code text,
  add column if not exists discount_amount numeric(12, 2) not null default 0
    check (discount_amount >= 0);
