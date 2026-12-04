-- ============================================================
-- AMELIA Studio - Migration 0011:
-- Advanced Branding Studio:
--  - 5-color custom system (background, surface, primary, accent, foreground)
--  - Typography pairings & UI border radius shape
--  - Seasonal effect intensity, automatic start/end schedule,
--    and dedicated announcement ribbon colors & visibility toggle
-- ============================================================

alter table public.site_settings
  add column if not exists custom_surface text,
  add column if not exists custom_foreground text,
  add column if not exists font_pairing text not null default 'editorial',
  add column if not exists border_radius text not null default 'soft',
  add column if not exists seasonal_intensity text not null default 'subtle',
  add column if not exists seasonal_start_date date,
  add column if not exists seasonal_end_date date,
  add column if not exists seasonal_banner_enabled boolean not null default true,
  add column if not exists seasonal_banner_bg text,
  add column if not exists seasonal_banner_text_color text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'site_settings_font_pairing_check'
  ) then
    alter table public.site_settings
      add constraint site_settings_font_pairing_check
      check (font_pairing in ('editorial', 'minimal', 'modern_chic', 'soft_luxe'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'site_settings_border_radius_check'
  ) then
    alter table public.site_settings
      add constraint site_settings_border_radius_check
      check (border_radius in ('sharp', 'soft', 'pill'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'site_settings_seasonal_intensity_check'
  ) then
    alter table public.site_settings
      add constraint site_settings_seasonal_intensity_check
      check (seasonal_intensity in ('subtle', 'medium', 'festive'));
  end if;
end $$;
