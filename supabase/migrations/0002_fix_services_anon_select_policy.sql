alter policy "services_select_active_or_admin"
  on public.services
  to authenticated
  using (is_active = true or private.is_admin());

create policy "services_select_active_anon"
  on public.services for select
  to anon
  using (is_active = true);
