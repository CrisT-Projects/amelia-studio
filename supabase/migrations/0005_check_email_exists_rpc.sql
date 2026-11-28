-- =============================================================================
-- AMELIA Studio — Minimal email existence check for Magic Link UX
-- Returns ONLY a boolean (no PII exposed) so returning users skip typing name.
-- =============================================================================

create or replace function public.check_email_registered(p_email text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where lower(email) = lower(trim(coalesce(p_email, '')))
  );
$$;

revoke all on function public.check_email_registered(text) from public;
grant execute on function public.check_email_registered(text) to anon, authenticated;
