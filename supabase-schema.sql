-- Lifeline database schema for Supabase
-- Run in Supabase Dashboard -> SQL Editor -> New query.
-- This schema separates private personal profile data from public donor cards.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  city text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.donors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null default 'Lifeline donor',
  avatar_path text,
  avatar_key text not null default 'person-1' check (avatar_key in ('person-1','person-2','person-3','person-4','person-5','person-6')),
  blood_group text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  city text not null,
  phone text,
  share_phone boolean not null default false,
  receive_request_emails boolean not null default false,
  available boolean not null default true,
  note text,
  latitude double precision,
  longitude double precision,
  reviewed_at timestamptz,
  moderation_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.donors
  add column if not exists receive_request_emails boolean not null default false;
alter table public.donors add column if not exists availability_confirmed_at timestamptz;
create or replace function public.stamp_donor_availability() returns trigger
language plpgsql set search_path='' as $$
begin
  new.availability_confirmed_at := case when new.available then now() else null end;
  return new;
end $$;
drop trigger if exists lifeline_stamp_availability on public.donors;
create trigger lifeline_stamp_availability before insert or update of available on public.donors
  for each row execute function public.stamp_donor_availability();
alter table public.donors
  add column if not exists reviewed_at timestamptz;
alter table public.donors
  add column if not exists moderation_hidden boolean not null default false;
alter table public.donors
  add column if not exists avatar_path text;
alter table public.donors
  add column if not exists avatar_key text not null default 'person-1'
    check (avatar_key in ('person-1','person-2','person-3','person-4','person-5','person-6'));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('donor-avatars', 'donor-avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "donor_avatars_insert_own" on storage.objects;
create policy "donor_avatars_insert_own" on storage.objects
for insert to authenticated
with check (bucket_id = 'donor-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "donor_avatars_select_own" on storage.objects;
create policy "donor_avatars_select_own" on storage.objects
for select to authenticated
using (bucket_id = 'donor-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "donor_avatars_delete_own" on storage.objects;
create policy "donor_avatars_delete_own" on storage.objects
for delete to authenticated
using (bucket_id = 'donor-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  patient_name text not null default 'Private requester',
  blood_group text not null check (blood_group in ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
  hospital text not null,
  city text not null,
  units integer not null default 1 check (units between 1 and 20),
  needed_by timestamptz,
  emergency boolean not null default false,
  reviewed_at timestamptz,
  moderation_hidden boolean not null default false,
  phone text,
  details text,
  status text not null default 'open' check (status in ('open','fulfilled','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.blood_requests
  add column if not exists emergency boolean not null default false;
alter table public.blood_requests
  add column if not exists reviewed_at timestamptz;
alter table public.blood_requests
  add column if not exists moderation_hidden boolean not null default false;
alter table public.blood_requests
  alter column patient_name set default 'Private requester';
alter table public.blood_requests
  alter column patient_name drop not null;

create table if not exists public.request_contacts (
  request_id uuid primary key references public.blood_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  patient_name text not null default '',
  phone text,
  share_phone boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.request_contacts add column if not exists patient_name text not null default '';
alter table public.request_contacts alter column phone drop not null;

-- Move legacy requester names and phone numbers into the owner-only contact table.
insert into public.request_contacts as existing_contact (request_id, user_id, patient_name, phone, share_phone)
select id, user_id, coalesce(patient_name, ''), nullif(phone, ''), false
from public.blood_requests
on conflict (request_id) do update
set patient_name = coalesce(nullif(existing_contact.patient_name, ''), excluded.patient_name),
    phone = coalesce(existing_contact.phone, excluded.phone);

delete from public.request_contacts contact
using public.blood_requests request
where contact.request_id = request.id and contact.user_id <> request.user_id;

create unique index if not exists blood_requests_id_user_id_uidx
  on public.blood_requests (id, user_id);
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'request_contacts_request_owner_fkey'
      and conrelid = 'public.request_contacts'::regclass
  ) then
    alter table public.request_contacts
      add constraint request_contacts_request_owner_fkey
      foreign key (request_id, user_id)
      references public.blood_requests (id, user_id)
      on delete cascade;
  end if;
end;
$$;

-- The base-column is retained for compatibility, but no longer contains personally identifying values.
update public.blood_requests set patient_name = 'Private requester'
where patient_name <> 'Private requester';
update public.blood_requests set phone = null where phone is not null;

create table if not exists public.notification_dispatches (
  request_id uuid primary key references public.blood_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  status text not null default 'sending' check (status in ('sending','sent','partial','failed','no_recipients')),
  recipient_count integer not null default 0
);

alter table public.notification_dispatches
  add column if not exists user_id uuid references auth.users(id) on delete cascade;

update public.notification_dispatches dispatch
set user_id = request.user_id
from public.blood_requests request
where dispatch.request_id = request.id and dispatch.user_id is null;

create table if not exists public.activity_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  record_type text not null check (record_type in ('donation','request','contact','response','account')),
  title text not null,
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('donor','request')),
  target_id text not null,
  reason text not null check (reason in ('misleading','spam','unsafe','other')),
  details text check (details is null or length(details) <= 500),
  status text not null default 'pending' check (status in ('pending','reviewed','dismissed','actioned')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

create table if not exists public.request_responses (
  request_id uuid not null references public.blood_requests(id) on delete cascade,
  responder_id uuid not null references auth.users(id) on delete cascade,
  requester_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now(),
  status text not null default 'sending' check (status in ('sending','sent','failed')),
  primary key (request_id, responder_id)
);

create index if not exists donors_blood_city_idx on public.donors (blood_group, city);
create index if not exists requests_status_created_idx on public.blood_requests (status, created_at desc);
create index if not exists history_user_created_idx on public.activity_history (user_id, created_at desc);
create index if not exists content_reports_created_idx on public.content_reports (created_at desc);
create index if not exists request_responses_responder_idx on public.request_responses (responder_id, attempted_at desc);

alter table public.profiles enable row level security;
alter table public.donors enable row level security;
alter table public.blood_requests enable row level security;
alter table public.request_contacts enable row level security;
alter table public.activity_history enable row level security;
alter table public.content_reports enable row level security;
alter table public.request_responses enable row level security;

-- Profiles: only the signed-in owner can read/write personal details.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Donor cards are public through a view that masks private phone numbers and opt-in settings.
drop policy if exists "donors_public_read" on public.donors;
drop policy if exists "donors_select_own" on public.donors;
create policy "donors_select_own" on public.donors for select to authenticated using (auth.uid() = user_id);
drop policy if exists "donors_insert_own" on public.donors;
create policy "donors_insert_own" on public.donors for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "donors_update_own" on public.donors;
create policy "donors_update_own" on public.donors for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "donors_delete_own" on public.donors;
create policy "donors_delete_own" on public.donors for delete to authenticated using (auth.uid() = user_id);
-- Owners may edit profile content, but cannot grant themselves a moderator review badge.
revoke insert, update on public.donors from public, anon, authenticated;
grant insert (user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude)
  on public.donors to authenticated;
grant update (user_id, display_name, avatar_path, avatar_key, blood_group, city, phone, share_phone, receive_request_emails, available, note, latitude, longitude)
  on public.donors to authenticated;

-- Open requests can be seen by the community. Only the owner can create/update/delete their requests.
drop policy if exists "requests_read_open" on public.blood_requests;
create policy "requests_read_open" on public.blood_requests for select to anon, authenticated using (status = 'open' or auth.uid() = user_id);
drop policy if exists "requests_insert_own" on public.blood_requests;
create policy "requests_insert_own" on public.blood_requests for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "requests_update_own" on public.blood_requests;
create policy "requests_update_own" on public.blood_requests for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "requests_delete_own" on public.blood_requests;
create policy "requests_delete_own" on public.blood_requests for delete to authenticated using (auth.uid() = user_id);
-- Request owners may edit request content, but only moderators can set reviewed_at.
revoke insert, update on public.blood_requests from public, anon, authenticated;
grant insert (user_id, blood_group, hospital, city, units, needed_by, emergency, details, status)
  on public.blood_requests to authenticated;
grant update (user_id, blood_group, hospital, city, units, needed_by, emergency, details, status)
  on public.blood_requests to authenticated;

-- Reports are private to their reporter; moderators can review them in the Supabase dashboard.
drop policy if exists "content_reports_insert_own" on public.content_reports;
create policy "content_reports_insert_own" on public.content_reports for insert to authenticated
  with check (auth.uid() = reporter_id);
drop policy if exists "content_reports_select_own" on public.content_reports;
create policy "content_reports_select_own" on public.content_reports for select to authenticated
  using (auth.uid() = reporter_id);
revoke all on public.content_reports from anon, authenticated;
grant insert, select on public.content_reports to authenticated;
revoke all on public.request_responses from anon, authenticated;
grant all on public.request_responses to service_role;

drop policy if exists "request_contacts_select_own" on public.request_contacts;
create policy "request_contacts_select_own" on public.request_contacts for select to authenticated using (auth.uid() = user_id);
drop policy if exists "request_contacts_insert_own" on public.request_contacts;
create policy "request_contacts_insert_own" on public.request_contacts for insert to authenticated
  with check (
    auth.uid() = user_id and exists (
      select 1 from public.blood_requests request
      where request.id = request_id and request.user_id = auth.uid()
    )
  );
drop policy if exists "request_contacts_update_own" on public.request_contacts;
create policy "request_contacts_update_own" on public.request_contacts for update to authenticated
  using (
    auth.uid() = user_id and exists (
      select 1 from public.blood_requests request
      where request.id = request_id and request.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id and exists (
      select 1 from public.blood_requests request
      where request.id = request_id and request.user_id = auth.uid()
    )
  );
drop policy if exists "request_contacts_delete_own" on public.request_contacts;
create policy "request_contacts_delete_own" on public.request_contacts for delete to authenticated
  using (
    auth.uid() = user_id and exists (
      select 1 from public.blood_requests request
      where request.id = request_id and request.user_id = auth.uid()
    )
  );

-- Replace donor names copied from private account names with a neutral public label.
update public.donors donor
set display_name = 'Community donor'
from public.profiles profile
where donor.user_id = profile.id
  and donor.display_name = profile.full_name;

-- Public listings expose no patient/requester name or private contact details.
create or replace view public.public_donors as
select id, display_name, blood_group, city,
       case when share_phone then phone else null end as phone,
       share_phone, available, note,
       created_at,
       round(latitude::numeric, 2)::double precision as latitude,
       round(longitude::numeric, 2)::double precision as longitude,
       reviewed_at is not null as reviewed,
       avatar_path, avatar_key,
       case when available and availability_confirmed_at is not null
         then floor(extract(epoch from (now()-availability_confirmed_at))/86400)::integer
       end as availability_days
from public.donors
where moderation_hidden = false;

create or replace view public.open_blood_requests as
select id, 'Community member'::text as patient_name, blood_group, hospital, city, units,
       coalesce(needed_by, created_at + interval '24 hours') as needed_by,
       emergency, details, status, created_at,
       reviewed_at is not null as reviewed
from public.blood_requests
where status = 'open' and moderation_hidden = false
  and coalesce(needed_by, created_at + interval '24 hours') > now();

revoke select on public.donors from anon, authenticated;
grant select on public.donors to authenticated;
grant select on public.public_donors to anon, authenticated;
revoke select on public.blood_requests from anon, authenticated;
revoke select (patient_name) on public.blood_requests from public, anon, authenticated;
revoke insert (patient_name), update (patient_name) on public.blood_requests from public, anon, authenticated;
grant select (id, user_id, blood_group, hospital, city, units, needed_by, emergency, details, status, reviewed_at, created_at, updated_at)
  on public.blood_requests to authenticated;
grant select on public.open_blood_requests to anon, authenticated;
revoke all on public.request_contacts from anon, authenticated;
grant select, insert, update, delete on public.request_contacts to authenticated;
revoke all on public.notification_dispatches from anon, authenticated;
grant all on public.notification_dispatches to service_role;

create or replace function public.get_pending_reports()
returns table (
  id uuid,
  target_type text,
  target_id text,
  reason text,
  details text,
  status text,
  created_at timestamptz,
  target_name text,
  target_location text,
  target_blood_group text
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'moderator' then
    raise exception 'Moderator access required' using errcode = '42501';
  end if;

  return query
    select report.id, report.target_type, report.target_id, report.reason, report.details,
           report.status, report.created_at,
           coalesce(donor.display_name, 'Community member'),
           coalesce(donor.city, request.city),
           coalesce(donor.blood_group, request.blood_group)
    from public.content_reports report
    left join public.donors donor
      on report.target_type = 'donor' and donor.id::text = report.target_id
    left join public.blood_requests request
      on report.target_type = 'request' and request.id::text = report.target_id
    where report.status = 'pending'
    order by report.created_at asc;
end;
$$;

create or replace function public.moderate_content_report(p_report_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target public.content_reports%rowtype;
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'moderator' then
    raise exception 'Moderator access required' using errcode = '42501';
  end if;
  if p_status not in ('reviewed', 'dismissed', 'actioned') then
    raise exception 'Invalid report status' using errcode = '22023';
  end if;

  select * into target from public.content_reports where id = p_report_id;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;

  update public.content_reports set status = p_status where id = p_report_id;
  if p_status = 'actioned' and target.target_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    if target.target_type = 'donor' then
      update public.donors set reviewed_at = now(), moderation_hidden = true where id::text = target.target_id;
    elsif target.target_type = 'request' then
      update public.blood_requests set reviewed_at = now(), moderation_hidden = true where id::text = target.target_id;
    end if;
  end if;
end;
$$;

revoke all on function public.get_pending_reports() from public, anon;
revoke all on function public.moderate_content_report(uuid, text) from public, anon;
grant execute on function public.get_pending_reports() to authenticated;
grant execute on function public.moderate_content_report(uuid, text) to authenticated;

-- A user can read and create only their own history.
drop policy if exists "history_read_own" on public.activity_history;
create policy "history_read_own" on public.activity_history for select to authenticated using (auth.uid() = user_id);
drop policy if exists "history_insert_own" on public.activity_history;
create policy "history_insert_own" on public.activity_history for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "history_delete_own" on public.activity_history;
create policy "history_delete_own" on public.activity_history for delete to authenticated using (auth.uid() = user_id);

-- Auto-create a private personal profile when a user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Note: this website's current "donor profile saved" and request actions write history
-- directly from the client. Keep RLS enabled. Do not add a service-role key to app.js.
