-- Apply after supabase-schema.sql and the donor permissions migration.
-- Only a deliberate write to available sets the timestamp, not unrelated updates.
begin;
alter table public.donors add column if not exists availability_confirmed_at timestamptz;
revoke insert (availability_confirmed_at), update (availability_confirmed_at) on public.donors from public,anon,authenticated;

create or replace function public.stamp_donor_availability() returns trigger
language plpgsql set search_path='' as $$
begin
  new.availability_confirmed_at := case when new.available then now() else null end;
  return new;
end $$;
drop trigger if exists lifeline_stamp_availability on public.donors;
create trigger lifeline_stamp_availability before insert or update of available on public.donors
  for each row execute function public.stamp_donor_availability();

-- Expose only the age in whole days. No member identifier or precise timestamp is added.
create or replace view public.public_donors as
select id, display_name, blood_group, city,
       case when share_phone then phone else null end as phone,
       share_phone, available, note, created_at,
       round(latitude::numeric, 2)::double precision as latitude,
       round(longitude::numeric, 2)::double precision as longitude,
       reviewed_at is not null as reviewed, avatar_path, avatar_key,
       case when available and availability_confirmed_at is not null
         then floor(extract(epoch from (now()-availability_confirmed_at))/86400)::integer
       end as availability_days
from public.donors where moderation_hidden = false;
grant select on public.public_donors to anon,authenticated;
notify pgrst, 'reload schema';
commit;
