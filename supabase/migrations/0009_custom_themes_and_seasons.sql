-- =============================================================================
-- AMELIA Studio — Migration 0009:
-- 1. Saved custom color themes on site_settings (saved_custom_themes jsonb)
-- 2. Publishable seasonal themes & optional banner text for client views
-- =============================================================================

alter table public.site_settings
  add column if not exists saved_custom_themes jsonb not null default '[]'::jsonb,
  add column if not exists seasonal_theme text not null default 'none'
    check (seasonal_theme in ('none', 'christmas', 'valentine', 'spring', 'mothers_day', 'halloween', 'new_year')),
  add column if not exists seasonal_banner_text text not null default '';
