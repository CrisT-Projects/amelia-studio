-- =============================================================================
-- AMELIA Studio — Optional public visibility for blocked date reasons
-- =============================================================================

alter table public.blocked_dates
  add column if not exists show_reason_to_client boolean not null default false;
