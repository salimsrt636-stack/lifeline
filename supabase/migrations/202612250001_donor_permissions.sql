-- Repair donor profile permissions on existing projects. Run after the baseline,
-- dashboard, response, and peer SQL scripts.
begin;

alter table public.donors enable row level security;

drop policy if exists donors_select_own on public.donors;
create policy donors_select_own on public.donors
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists donors_insert_own on public.donors;
create policy donors_insert_own on public.donors
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists donors_update_own on public.donors;
create policy donors_update_own on public.donors
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists donors_delete_own on public.donors;
create policy donors_delete_own on public.donors
  for delete to authenticated using (auth.uid() = user_id);

revoke select on public.donors from public, anon, authenticated;
revoke insert, update, delete on public.donors from public, anon, authenticated;
revoke insert (id, reviewed_at, moderation_hidden, created_at, updated_at, location_saved_at)
  on public.donors from public, anon, authenticated;
revoke update (id, reviewed_at, moderation_hidden, created_at, updated_at, location_saved_at)
  on public.donors from public, anon, authenticated;
grant select on public.donors to authenticated;
grant insert (user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude)
  on public.donors to authenticated;
grant update (user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude)
  on public.donors to authenticated;
grant delete on public.donors to authenticated;

notify pgrst, 'reload schema';
commit;
