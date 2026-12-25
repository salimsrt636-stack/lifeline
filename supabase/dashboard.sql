-- Apply once after supabase-schema.sql. Safe to rerun.
begin;
-- Repair older installs where the private contacts table predates requester names.
alter table public.request_contacts
  add column if not exists patient_name text not null default '';
alter table public.request_contacts
  alter column phone drop not null;

create table if not exists public.posting_pauses (
  user_id uuid primary key references auth.users on delete cascade
);
alter table public.posting_pauses enable row level security;
revoke all on public.posting_pauses from public,anon,authenticated;
grant select on public.posting_pauses to authenticated;
drop policy if exists own_pause on public.posting_pauses;
create policy own_pause on public.posting_pauses for select to authenticated using (user_id=auth.uid());
drop policy if exists allow_new_requests on public.blood_requests;
create policy allow_new_requests on public.blood_requests as restrictive for insert to authenticated
  with check (not exists(select 1 from public.posting_pauses where user_id=auth.uid()));
drop policy if exists allow_new_listings on public.donors;
create policy allow_new_listings on public.donors as restrictive for insert to authenticated
  with check (not exists(select 1 from public.posting_pauses where user_id=auth.uid()));
create table if not exists public.help_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.blood_requests on delete cascade,
  donor_id uuid not null references auth.users on delete cascade,
  decision text not null default 'pending' check (decision in ('pending','accepted','rejected','closed')),
  created_at timestamptz not null default now()
);
create unique index if not exists one_current_offer on public.help_offers(request_id, donor_id) where decision <> 'closed';
create index if not exists donor_offers on public.help_offers(donor_id,created_at);
create table if not exists public.inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  message text not null,
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists inbox_owner on public.inbox(user_id,created_at desc);
create table if not exists public.donation_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  donated_on date not null check (isfinite(donated_on) and donated_on <= (now() at time zone 'UTC')::date + 1),
  facility text not null check (length(trim(facility)) between 1 and 120),
  unique(user_id,donated_on,facility)
);
alter table public.help_offers enable row level security;
alter table public.inbox enable row level security;
alter table public.donation_log enable row level security;
revoke all on public.inbox,public.help_offers,public.donation_log from public,anon,authenticated;
grant select,insert on public.activity_history to authenticated;
grant select,delete on public.donation_log to authenticated;
grant insert(donated_on,facility) on public.donation_log to authenticated;
grant select,update(seen) on public.inbox to authenticated;
drop policy if exists personal_log on public.donation_log;
create policy personal_log on public.donation_log to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists personal_inbox on public.inbox;
create policy personal_inbox on public.inbox to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- Save a listing, its private contact and history in one transaction.
-- The caller's existing column grants and row policies still apply.
create or replace function public.save_blood_request(
  p_id uuid, p_name text, p_blood text, p_hospital text, p_city text,
  p_units integer, p_hours integer, p_emergency boolean, p_details text,
  p_phone text, p_share boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := auth.uid();
  saved uuid;
  deadline timestamptz := now() + make_interval(hours => p_hours);
  phone_value text := nullif(trim(p_phone),'');
begin
  if me is null then raise exception 'Sign in first'; end if;
  if coalesce(length(trim(p_name)),0) not between 1 and 100
    or coalesce(length(trim(p_hospital)),0) not between 1 and 180
    or coalesce(length(trim(p_city)),0) not between 1 and 100
    or length(p_details)>500 or coalesce(p_hours,0) not between 1 and 24 then
    raise exception 'Check the name, location, details and urgency.';
  end if;
  if (p_share and phone_value is null) or length(phone_value)>25
    or phone_value !~ '^[+]?[0-9 ().-]+$'
    or length(regexp_replace(phone_value,'[^0-9]','','g')) not between 7 and 15 then
    raise exception 'Enter a valid phone number before sharing it.';
  end if;
  if p_id is null then
    insert into public.blood_requests(user_id,blood_group,hospital,city,units,needed_by,emergency,details)
      values(me,p_blood,trim(p_hospital),trim(p_city),p_units,deadline,p_emergency or p_hours<=2,nullif(trim(p_details),''))
      returning id into saved;
  else
    update public.blood_requests
      set blood_group=p_blood,hospital=trim(p_hospital),city=trim(p_city),units=p_units,
          needed_by=deadline,emergency=p_emergency or p_hours<=2,details=nullif(trim(p_details),'')
      where id=p_id and user_id=me and status='open'
        and coalesce(needed_by,created_at+interval '24 hours')>now()
      returning id into saved;
    if not found then raise exception 'This request is no longer open for editing.'; end if;
  end if;
  insert into public.request_contacts(request_id,user_id,patient_name,phone,share_phone)
    values(saved,me,trim(p_name),phone_value,p_share)
    on conflict(request_id) do update set patient_name=excluded.patient_name,
      phone=excluded.phone,share_phone=excluded.share_phone,updated_at=now();
  insert into public.activity_history(user_id,record_type,title,details)
    values(me,'request',case when p_id is null then 'Blood request published' else 'Blood request updated' end,
      p_blood||' needed at '||trim(p_hospital));
  return saved;
end $$;
revoke all on function public.save_blood_request(uuid,text,text,text,text,integer,integer,boolean,text,text,boolean) from public,anon;
grant execute on function public.save_blood_request(uuid,text,text,text,text,integer,integer,boolean,text,text,boolean) to authenticated;

-- Keep email dispatch separate from the offer itself.
create or replace function public.offer_help(p_request uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r public.blood_requests; me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first'; end if;
  if exists(select 1 from public.posting_pauses where user_id=me) then raise exception 'Posting paused by moderator'; end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  select * into r from public.blood_requests where id=p_request for update;
  if not found or r.user_id=me or r.moderation_hidden or r.status<>'open'
     or coalesce(r.needed_by,r.created_at + interval '24 hours') <= now()
    then raise exception 'Request unavailable or belongs to you'; end if;
  if (select count(*) from public.help_offers where donor_id=me and created_at>now()-interval '1 hour')>=5
    then raise exception 'Five offers per hour allowed'; end if;
  insert into public.help_offers(request_id,donor_id) values(p_request,me) on conflict do nothing;
  if not found then return false; end if;
  insert into public.inbox(user_id,message) values(r.user_id,'New offer for '||r.blood_group||' at '||r.hospital);
  return true;
end $$;

create or replace function public.decide_offer(p_offer uuid,p_decision text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.blood_requests; recipient uuid;
begin
  if p_decision is null or p_decision not in ('accepted','rejected') then raise exception 'Invalid decision'; end if;
  select * into r from public.blood_requests where user_id=auth.uid()
    and id=(select request_id from public.help_offers where id=p_offer) for update;
  if not found or r.status<>'open' or r.moderation_hidden or coalesce(r.needed_by,r.created_at+interval '24 hours')<=now()
    then raise exception 'Request unavailable'; end if;
  update public.help_offers set decision=p_decision where id=p_offer and decision='pending' returning donor_id into recipient;
  if not found then raise exception 'Offer already handled'; end if;
  insert into public.inbox(user_id,message) values(recipient,'Offer '||p_decision||' for '||r.blood_group||' at '||r.hospital);
end $$;

create or replace function public.close_request_offers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status<>old.status or (new.moderation_hidden and not old.moderation_hidden)
     or (old.needed_by<=now() and new.needed_by>now()) then
    insert into public.inbox(user_id,message)
      select donor_id,'Request at '||old.hospital||' '||
        case when new.moderation_hidden or new.status='open' then 'closed' else new.status end
      from public.help_offers where request_id=new.id and decision in ('pending','accepted');
    update public.help_offers set decision='closed' where request_id=new.id and decision<>'closed';
  end if;
  return new;
end $$;
drop trigger if exists end_offers on public.blood_requests;
create trigger end_offers after update on public.blood_requests for each row execute function public.close_request_offers();

-- Requester contact is visible to an offer's donor only after the requester accepts it.
drop function if exists public.my_offers();
create function public.my_offers()
returns table(id uuid,request_id uuid,incoming boolean,decision text,listing text,request_state text,donor_name text,created_at timestamptz,requester_phone text)
language sql stable security definer set search_path = '' as $$
  select o.id,r.id,r.user_id=auth.uid(),o.decision,
    case when r.moderation_hidden then 'Unavailable request' else r.blood_group||' · '||r.hospital||', '||r.city end,
    case when r.moderation_hidden or o.decision='closed' and r.status='open' then 'closed'
         when r.status='open' and coalesce(r.needed_by,r.created_at+interval '24 hours')<=now() then 'expired' else r.status end,
    coalesce(d.display_name,'Volunteer'),o.created_at,
    case when o.donor_id=auth.uid() and o.decision='accepted' and r.status='open'
      and not r.moderation_hidden and coalesce(r.needed_by,r.created_at+interval '24 hours')>now()
      then nullif(trim(c.phone),'') else null end
  from public.help_offers o join public.blood_requests r on r.id=o.request_id
  left join public.donors d on d.user_id=o.donor_id and not d.moderation_hidden
  left join public.request_contacts c on c.request_id=r.id and c.user_id=r.user_id
  where auth.uid() in (r.user_id,o.donor_id) order by o.created_at desc
$$;

-- Moderator-only aggregate counts and reversible listing visibility controls.
create or replace function public.community_admin(p_kind text default null,p_id uuid default null,p_hidden boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->'app_metadata'->>'role') is distinct from 'moderator'
    then raise exception 'Moderator access required'; end if;
  if p_kind='account' then
    if p_id=auth.uid() then raise exception 'Cannot change your own access'; end if;
    if p_hidden then
      insert into public.posting_pauses values(p_id) on conflict do nothing;
    else
      delete from public.posting_pauses where user_id=p_id;
    end if;
    insert into public.inbox(user_id,message) values(p_id,case when p_hidden then
      'A moderator paused new listings, requests and offers on your account.' else 'Your posting access was restored.' end);
  elsif p_kind='donor' then
    update public.donors set moderation_hidden=p_hidden where id=p_id;
  elsif p_kind='request' then
    update public.blood_requests set moderation_hidden=p_hidden where id=p_id;
  elsif p_kind is not null then raise exception 'Invalid listing type';
  end if;
  return jsonb_build_object(
    'accounts',(select count(*) from public.profiles),
    'available',(select count(*) from public.public_donors where available),
    'requests',(select count(*) from public.open_blood_requests),
    'fulfilled',(select count(*) from public.blood_requests where status='fulfilled'),
    'listings',(select coalesce(jsonb_agg(t order by t.created_at desc),'[]'::jsonb) from (
      select p.id,'account' as kind,'Account '||left(p.id::text,8) as label,s.user_id is not null as hidden,p.created_at
        from public.profiles p left join public.posting_pauses s on s.user_id=p.id
      union all
      select id,'donor',display_name||' · '||city||' · '||left(user_id::text,8),moderation_hidden,created_at from public.donors
      union all
      select id,'request',hospital||' · '||city||' · '||status||' · '||left(user_id::text,8),moderation_hidden,created_at from public.blood_requests
    ) t)
  );
end $$;
revoke all on function public.close_request_offers(),public.offer_help(uuid),public.decide_offer(uuid,text),
  public.my_offers(),public.community_admin(text,uuid,boolean) from public,anon;
grant execute on function public.offer_help(uuid),public.decide_offer(uuid,text),
  public.my_offers(),public.community_admin(text,uuid,boolean) to authenticated;
commit;
notify pgrst, 'reload schema';
