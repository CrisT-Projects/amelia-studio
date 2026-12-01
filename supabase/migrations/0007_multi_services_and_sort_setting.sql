-- =============================================================================
-- AMELIA Studio — Multi-service bookings + Admin-controlled default sort order
-- =============================================================================

alter table public.site_settings
  add column if not exists service_sort_mode text not null default 'price_desc'
    check (service_sort_mode in ('price_desc', 'price_asc', 'relevance'));

alter table public.appointments
  add column if not exists selected_services jsonb not null default '[]'::jsonb;
