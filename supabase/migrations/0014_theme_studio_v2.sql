-- =============================================================================
-- AMELIA Studio - Migration 0014:
-- Modular Theme Studio v2 (`theme_studio_config` JSONB)
-- 100% additive & nullable: Production (`main`) is completely unaffected.
-- =============================================================================

alter table public.site_settings
  add column if not exists theme_studio_config jsonb default null;

alter table public.public_site_settings
  add column if not exists theme_studio_config jsonb default null;

-- Update mirror sync trigger so public visitors receive `theme_studio_config`
create or replace function private.sync_public_site_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.public_site_settings (
    id, brand_name, brand_tagline, logo_url, theme_preset,
    custom_primary, custom_accent, custom_background, custom_surface, custom_foreground,
    font_pairing, border_radius, currency_code, currency_locale,
    work_start_time, work_end_time, slot_interval_minutes, working_days,
    reminder_enabled, reminder_hours_before, studio_timezone,
    min_booking_notice_hours, max_booking_advance_days, service_sort_mode,
    saved_custom_themes, seasonal_theme, seasonal_banner_text,
    seasonal_intensity, seasonal_start_date, seasonal_end_date,
    seasonal_banner_enabled, seasonal_banner_bg, seasonal_banner_text_color,
    theme_studio_config,
    updated_at
  )
  values (
    new.id, new.brand_name, new.brand_tagline, new.logo_url, new.theme_preset,
    new.custom_primary, new.custom_accent, new.custom_background, new.custom_surface, new.custom_foreground,
    new.font_pairing, new.border_radius, new.currency_code, new.currency_locale,
    new.work_start_time, new.work_end_time, new.slot_interval_minutes, new.working_days,
    new.reminder_enabled, new.reminder_hours_before, new.studio_timezone,
    new.min_booking_notice_hours, new.max_booking_advance_days, new.service_sort_mode,
    new.saved_custom_themes, new.seasonal_theme, new.seasonal_banner_text,
    new.seasonal_intensity, new.seasonal_start_date, new.seasonal_end_date,
    new.seasonal_banner_enabled, new.seasonal_banner_bg, new.seasonal_banner_text_color,
    new.theme_studio_config,
    new.updated_at
  )
  on conflict (id) do update set
    brand_name = excluded.brand_name,
    brand_tagline = excluded.brand_tagline,
    logo_url = excluded.logo_url,
    theme_preset = excluded.theme_preset,
    custom_primary = excluded.custom_primary,
    custom_accent = excluded.custom_accent,
    custom_background = excluded.custom_background,
    custom_surface = excluded.custom_surface,
    custom_foreground = excluded.custom_foreground,
    font_pairing = excluded.font_pairing,
    border_radius = excluded.border_radius,
    currency_code = excluded.currency_code,
    currency_locale = excluded.currency_locale,
    work_start_time = excluded.work_start_time,
    work_end_time = excluded.work_end_time,
    slot_interval_minutes = excluded.slot_interval_minutes,
    working_days = excluded.working_days,
    reminder_enabled = excluded.reminder_enabled,
    reminder_hours_before = excluded.reminder_hours_before,
    studio_timezone = excluded.studio_timezone,
    min_booking_notice_hours = excluded.min_booking_notice_hours,
    max_booking_advance_days = excluded.max_booking_advance_days,
    service_sort_mode = excluded.service_sort_mode,
    saved_custom_themes = excluded.saved_custom_themes,
    seasonal_theme = excluded.seasonal_theme,
    seasonal_banner_text = excluded.seasonal_banner_text,
    seasonal_intensity = excluded.seasonal_intensity,
    seasonal_start_date = excluded.seasonal_start_date,
    seasonal_end_date = excluded.seasonal_end_date,
    seasonal_banner_enabled = excluded.seasonal_banner_enabled,
    seasonal_banner_bg = excluded.seasonal_banner_bg,
    seasonal_banner_text_color = excluded.seasonal_banner_text_color,
    theme_studio_config = excluded.theme_studio_config,
    updated_at = excluded.updated_at;
  return new;
end;
$$;

-- Sync existing row (no-op if null)
update public.public_site_settings p
set theme_studio_config = s.theme_studio_config
from public.site_settings s
where p.id = s.id;
