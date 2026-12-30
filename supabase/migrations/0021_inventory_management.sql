-- =============================================================================
-- AMELIA Studio — Migration 0021:
-- Inventory & Supplies Management ("Gestión de Insumos")
-- - Creates `inventory_items` and `inventory_movements` in BOTH `public` (Prod)
--   and `dev` (Dev) schemas with strict admin-only RLS
-- - Supports both exact unit tracking and high-volume/liquid visual level tracking
--   (e.g., monomer in ml with sealed reserve containers + open container % level)
-- - Tracks entry date, exit date, expiration date, unit cost, photo, and
--   low-stock reminders
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Production (`public`) tables & RLS
-- -----------------------------------------------------------------------------
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'General',
  photo_url text,
  tracking_mode text not null default 'unit'
    check (tracking_mode in ('unit', 'volume')),
  unit text not null default 'unidades',
  quantity numeric(12, 2) not null default 0 check (quantity >= 0),
  container_capacity numeric(12, 2) check (container_capacity is null or container_capacity > 0),
  sealed_containers integer not null default 0 check (sealed_containers >= 0),
  open_container_percent integer not null default 100
    check (open_container_percent >= 0 and open_container_percent <= 100),
  unit_cost numeric(12, 2) not null default 0 check (unit_cost >= 0),
  entry_date date,
  exit_date date,
  expiration_date date,
  low_stock_threshold numeric(12, 2) not null default 0 check (low_stock_threshold >= 0),
  low_stock_percent_threshold integer not null default 50
    check (low_stock_percent_threshold >= 0 and low_stock_percent_threshold <= 100),
  reminder_enabled boolean not null default true,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inventory_items_name
  on public.inventory_items (name);
create index if not exists idx_inventory_items_expiration
  on public.inventory_items (expiration_date)
  where expiration_date is not null;

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id) on delete cascade,
  movement_type text not null check (movement_type in ('entry', 'exit', 'level_update')),
  quantity_delta numeric(12, 2) not null,
  resulting_quantity numeric(12, 2) not null check (resulting_quantity >= 0),
  unit_cost numeric(12, 2) check (unit_cost is null or unit_cost >= 0),
  movement_date date not null default current_date,
  notes text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_inventory_movements_item_date
  on public.inventory_movements (item_id, movement_date desc, created_at desc);
create index if not exists idx_inventory_movements_created_at
  on public.inventory_movements (created_at desc);

alter table public.inventory_items enable row level security;
alter table public.inventory_movements enable row level security;

revoke all on public.inventory_items from public, anon, authenticated;
revoke all on public.inventory_movements from public, anon, authenticated;
grant select, insert, update, delete on public.inventory_items to authenticated;
grant select, insert, update, delete on public.inventory_movements to authenticated;

drop policy if exists "inventory_items_admin_all" on public.inventory_items;
create policy "inventory_items_admin_all"
  on public.inventory_items for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "inventory_movements_admin_all" on public.inventory_movements;
create policy "inventory_movements_admin_all"
  on public.inventory_movements for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

-- -----------------------------------------------------------------------------
-- 2. Development (`dev`) isolated tables & RLS
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'dev')
     and exists (select 1 from information_schema.schemata where schema_name = 'private_dev') then

    create table if not exists dev.inventory_items (like public.inventory_items including all);
    create table if not exists dev.inventory_movements (like public.inventory_movements including all);

    -- Add cascade FK inside dev schema if not already present
    if not exists (
      select 1
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'dev'
        and t.relname = 'inventory_movements'
        and c.conname = 'dev_inventory_movements_item_id_fkey'
    ) then
      alter table dev.inventory_movements
        add constraint dev_inventory_movements_item_id_fkey
        foreign key (item_id) references dev.inventory_items(id) on delete cascade;
    end if;

    alter table dev.inventory_items enable row level security;
    alter table dev.inventory_movements enable row level security;

    revoke all on dev.inventory_items from public, anon, authenticated;
    revoke all on dev.inventory_movements from public, anon, authenticated;
    grant select, insert, update, delete on dev.inventory_items to authenticated;
    grant select, insert, update, delete on dev.inventory_movements to authenticated;

    drop policy if exists "dev_inventory_items_admin_all" on dev.inventory_items;
    create policy "dev_inventory_items_admin_all"
      on dev.inventory_items for all
      to authenticated
      using (private_dev.is_admin())
      with check (private_dev.is_admin());

    drop policy if exists "dev_inventory_movements_admin_all" on dev.inventory_movements;
    create policy "dev_inventory_movements_admin_all"
      on dev.inventory_movements for all
      to authenticated
      using (private_dev.is_admin())
      with check (private_dev.is_admin());
  end if;
end $$;
