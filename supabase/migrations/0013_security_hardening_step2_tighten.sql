-- =============================================================================
-- AMELIA Studio - Migration 0013 (Security Hardening Step 2 - Post-Deploy Tighten):
-- Run ONLY AFTER the updated Next.js app is live and READY in Vercel!
-- 1. Restrict direct SELECT on `public.site_settings` and `public.blocked_dates` to admins only
-- 2. Revoke direct execution of `public.redeem_promotion_use` from anon & authenticated
-- =============================================================================

-- 1. Restrict public.blocked_dates (private reasons) strictly to admins
revoke select on public.blocked_dates from anon;

drop policy if exists "blocked_dates_select_public" on public.blocked_dates;
drop policy if exists "blocked_dates_select_admin" on public.blocked_dates;
create policy "blocked_dates_select_admin"
  on public.blocked_dates for select
  to authenticated
  using (private.is_admin());

-- 2. Restrict public.site_settings (admin notification_email) strictly to admins
revoke select on public.site_settings from anon;

drop policy if exists "site_settings_select_public" on public.site_settings;
drop policy if exists "site_settings_select_admin" on public.site_settings;
create policy "site_settings_select_admin"
  on public.site_settings for select
  to authenticated
  using (private.is_admin());

-- 3. Revoke direct client access to redeem_promotion_use (now atomic inside appointments trigger)
revoke all on function public.redeem_promotion_use(uuid) from public, anon, authenticated;
