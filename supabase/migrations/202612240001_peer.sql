-- Lifeline peer coordination. Apply after response.sql.
begin;
drop policy if exists requests_read_open on public.blood_requests;
create policy requests_read_open on public.blood_requests for select to anon,authenticated
 using (user_id=auth.uid() or (status='open' and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now()));
alter table public.inbox add column if not exists request_id uuid references public.blood_requests on delete cascade;
alter table public.inbox add column if not exists offer_id uuid references public.help_offers on delete cascade;
alter table public.help_offers add column if not exists donor_confirmed boolean not null default false;
alter table public.help_offers add column if not exists recipient_confirmed boolean not null default false;
alter table public.help_offers add column if not exists accepted_at timestamptz;
create table if not exists public.peer_invites(
 request_id uuid references public.blood_requests on delete cascade,
 donor_id uuid references public.donors on delete cascade,
 created_at timestamptz default now(), primary key(request_id,donor_id));
create table if not exists public.peer_messages(
 id uuid primary key default gen_random_uuid(),offer_id uuid not null references public.help_offers on delete cascade,
 sender uuid not null references auth.users on delete cascade,body text not null check(length(trim(body)) between 1 and 1000),
 sent_at timestamptz not null default now(),read_at timestamptz);
create index if not exists peer_thread on public.peer_messages(offer_id,sent_at desc);
create table if not exists public.peer_blocks(
 blocker uuid references auth.users on delete cascade,blocked uuid references auth.users on delete cascade,
 primary key(blocker,blocked));
create table if not exists public.sos_preferences(
 user_id uuid primary key references auth.users on delete cascade);
create table if not exists public.sos_deliveries(
 request_id uuid references public.blood_requests on delete cascade,
 donor_id uuid references auth.users on delete cascade,stage integer not null, sent_at timestamptz default now(),
 primary key(request_id,donor_id));
create table if not exists public.push_devices(
 endpoint text primary key,user_id uuid not null references auth.users on delete cascade,subscription jsonb not null);
do $$ declare t text; begin
 foreach t in array array['peer_invites','peer_messages','peer_blocks','sos_preferences','sos_deliveries','push_devices'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
 and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='inbox') then
   alter publication supabase_realtime add table public.inbox;
 end if;
end $$;
grant select,insert,delete on public.sos_preferences to authenticated;
drop policy if exists my_sos on public.sos_preferences;
create policy my_sos on public.sos_preferences to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,delete on public.push_devices to service_role;
grant select on public.inbox,public.help_offers to service_role;

create or replace function public.email_targets(p_request uuid) returns table(id uuid,email text)
language sql stable security definer set search_path='' as $$
 select d.user_id,u.email::text from public.blood_requests r join public.donors d on d.blood_group=r.blood_group
 join auth.users u on u.id=d.user_id
 where r.id=p_request and r.status='open' and not r.moderation_hidden
 and coalesce(r.needed_by,r.created_at+interval '24 hours')>now()
 and d.user_id<>r.user_id and d.available and not d.moderation_hidden and d.receive_request_emails
 and u.email is not null and u.email_confirmed_at is not null
 and lower(regexp_replace(trim(split_part(d.city,',',1)),'[[:space:]]+',' ','g'))=
     lower(regexp_replace(trim(split_part(r.city,',',1)),'[[:space:]]+',' ','g'))
 and not exists(select from public.peer_blocks where (blocker,blocked) in ((r.user_id,d.user_id),(d.user_id,r.user_id)))
 order by d.id
$$;
revoke all on function public.email_targets(uuid) from public,anon,authenticated;
grant execute on function public.email_targets(uuid) to service_role;

create or replace function public.invite_donor(p_request uuid,p_donor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); r public.blood_requests; dest uuid;
begin
 if me is null or exists(select from public.posting_pauses where user_id=me) then raise exception 'Posting unavailable'; end if;
 perform pg_advisory_xact_lock(hashtext(me::text));
 select * into r from public.blood_requests where id=p_request and user_id=me and status='open' and not moderation_hidden
 and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
 if not found then raise exception 'Choose your own open request'; end if;
 select user_id into dest from public.donors where id=p_donor and available and not moderation_hidden and user_id<>me;
 if dest is null or exists(select from public.peer_blocks where (blocker,blocked) in ((me,dest),(dest,me))) then raise exception 'Donor unavailable'; end if;
 if exists(select from public.help_offers where request_id=r.id and donor_id=dest and decision<>'closed') then raise exception 'An offer has already been handled or received'; end if;
 if (select count(*) from public.peer_invites i join public.blood_requests b on b.id=i.request_id
     where b.user_id=me and i.created_at>now()-interval '1 hour')>=10 then raise exception 'Invitation limit reached'; end if;
 insert into public.peer_invites(request_id,donor_id) values(r.id,p_donor) on conflict do nothing;
 if not found then raise exception 'Already invited for this request'; end if;
 insert into public.inbox(user_id,message,request_id) values(dest,'A recipient invited you to review a '||r.blood_group||' request in '||r.city,r.id);
 insert into public.activity_history(user_id,record_type,title,details) values(me,'contact','Donor invited',r.hospital);
end $$;

create or replace function public.check_peer_offer() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 select user_id into recipient from public.blood_requests where id=new.request_id;
 if new.decision in ('pending','accepted') and exists(select from public.peer_blocks where (blocker,blocked)
    in ((recipient,new.donor_id),(new.donor_id,recipient))) then raise exception 'Contact unavailable'; end if;
 if new.decision='accepted' and old.decision='pending' then new.accepted_at=now(); end if;
 if new.decision='closed' then
   delete from public.peer_messages where offer_id=new.id;
   delete from public.journey_points where offer_id=new.id;
 end if;
 return new;
end $$;
drop trigger if exists peer_offer_guard on public.help_offers;
create trigger peer_offer_guard before insert or update on public.help_offers for each row execute function public.check_peer_offer();

create or replace function public.peer_chat(p_offer uuid,p_action text default 'read',p_body text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); peer uuid; req public.blood_requests; o public.help_offers; messages jsonb;
begin
 select * into req from public.blood_requests where id=(select request_id from public.help_offers where id=p_offer) for update;
 select * into o from public.help_offers where id=p_offer for update;
 if me is null or not found or me not in (o.donor_id,req.user_id) then raise exception 'Conversation unavailable'; end if;
 peer=case when me=o.donor_id then req.user_id else o.donor_id end;
 if p_action='block' then
   insert into public.peer_blocks values(me,peer) on conflict do nothing;
   update public.help_offers h set decision='closed' from public.blood_requests r
     where h.request_id=r.id and (r.user_id,h.donor_id) in ((me,peer),(peer,me)) and h.decision in ('accepted','pending');
   return '{}'::jsonb;
 end if;
 if o.decision<>'accepted' or req.moderation_hidden or req.status<>'open' or
    coalesce(req.needed_by,req.created_at+interval '24 hours')<=now() then raise exception 'Conversation closed'; end if;
 if p_action='send' then
   if exists(select from public.posting_pauses where user_id=me) then raise exception 'Posting paused'; end if;
   if (select count(*) from public.peer_messages where offer_id=o.id and sender=me and sent_at>now()-interval '1 minute')>=20 then raise exception 'Please wait before sending another message'; end if;
   insert into public.peer_messages(offer_id,sender,body) values(o.id,me,trim(p_body));
   insert into public.inbox(user_id,message,offer_id) values(peer,'New private message for your accepted offer',o.id);
 elsif p_action='confirm' then
   update public.help_offers set donor_confirmed=donor_confirmed or donor_id=me,
     recipient_confirmed=recipient_confirmed or req.user_id=me where id=p_offer returning * into o;
   insert into public.inbox(user_id,message,offer_id) values(peer,'Your peer confirmed the donation. Review your conversation.',o.id);
 elsif p_action='report' then
   insert into public.content_reports(reporter_id,target_type,target_id,reason,details)
   values(me,case when me=o.donor_id then 'request' else 'donor' end,
     case when me=o.donor_id then req.id::text else coalesce((select id::text from public.donors where user_id=peer),o.id::text) end,
     'unsafe','Private conversation '||o.id||' · '||left(coalesce(p_body,''),400)) on conflict do nothing;
 elsif p_action<>'read' then raise exception 'Invalid action'; end if;
 update public.peer_messages set read_at=now() where offer_id=o.id and sender=peer and read_at is null;
 update public.inbox set seen=true where user_id=me and offer_id=o.id and not seen;
 select coalesce(jsonb_agg(t order by t.sent_at),'[]'::jsonb) into messages from
   (select id,sender=me as mine,body,sent_at,read_at from public.peer_messages where offer_id=o.id
     and sent_at>now()-interval '24 hours' order by sent_at desc limit 100)t;
 return jsonb_build_object('messages',messages,'mine',case when me=o.donor_id then o.donor_confirmed else o.recipient_confirmed end,
 'both',o.donor_confirmed and o.recipient_confirmed);
end $$;
create or replace function public.peer_summary() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('confirmed',(select count(*) from public.help_offers o join public.blood_requests r on o.request_id=r.id
 where auth.uid() in (r.user_id,o.donor_id) and o.donor_confirmed and o.recipient_confirmed),
 'available',(select count(*) from public.public_donors where available))
$$;
-- Opted-in donors only. No patient details in alerts and no automatic expansion after acceptance.
create or replace function public.advance_sos(p_request uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.blood_requests; stage_no integer; added integer;
begin
 select * into r from public.blood_requests where id=p_request and emergency and status='open'
  and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
 if not found or (auth.uid() is distinct from r.user_id and auth.uid() is not null) then return 0; end if;
 if exists(select from public.help_offers where request_id=r.id and decision='accepted')
    or exists(select from public.posting_pauses where user_id=r.user_id) then return 0; end if;
 stage_no=case when r.created_at>now()-interval '5 minutes' then 1 when r.created_at>now()-interval '10 minutes' then 2 else 3 end;
 with candidates as (
   select d.user_id,lower(trim(split_part(d.city,',',1)))=lower(trim(split_part(r.city,',',1))) as local_area,
    case when d.latitude is not null and d.longitude is not null and p.lat is not null then
      6371*acos(greatest(-1.0,least(1.0,sin(radians(d.latitude))*sin(radians(p.lat::float8))+
      cos(radians(d.latitude))*cos(radians(p.lat::float8))*cos(radians(d.longitude-p.lon::float8))))) end km
   from public.donors d join public.sos_preferences s on s.user_id=d.user_id
   left join public.hospital_pins p on p.request_id=r.id
   where d.available and not d.moderation_hidden and d.user_id<>r.user_id and d.blood_group=r.blood_group
     and not exists(select from public.peer_blocks where (blocker,blocked) in ((r.user_id,d.user_id),(d.user_id,r.user_id)))
     and not exists(select from public.help_offers where request_id=r.id and donor_id=d.user_id)
     and (select count(*) from public.sos_deliveries where donor_id=d.user_id and sent_at>now()-interval '1 hour')<5
 ), sent as (
   insert into public.sos_deliveries(request_id,donor_id,stage)
   select r.id,user_id,stage_no from candidates where local_area or km<=case stage_no when 1 then 5 when 2 then 15 else 30 end
   order by km nulls last,user_id limit (case stage_no when 1 then 5 when 2 then 15 else 30 end)
   on conflict do nothing returning donor_id
 )
 insert into public.inbox(user_id,message,request_id)
 select donor_id,'SOS · '||r.blood_group||' requested in '||r.city,r.id from sent;
 get diagnostics added=row_count;
 return added;
end $$;
create index if not exists delivery_time on public.sos_deliveries(donor_id,sent_at);
create or replace function public.peer_maintenance() returns void language plpgsql security definer set search_path='' as $$
declare rid uuid;
begin
 delete from public.journey_points where sent_at<=now()-interval '2 minutes';
 delete from public.peer_messages m where m.sent_at<=now()-interval '24 hours' or not exists(
   select from public.help_offers o join public.open_blood_requests r on r.id=o.request_id where o.id=m.offer_id and o.decision='accepted');
 for rid in select id from public.open_blood_requests where emergency loop
   perform public.advance_sos(rid);
 end loop;
end $$;
revoke all on function public.peer_maintenance(),public.check_peer_offer() from public,anon,authenticated;
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
   perform cron.schedule('lifeline-peer-minute','* * * * *','select public.peer_maintenance()');
 end if;
end $$;
create or replace function public.sos_progress() returns table(request_id uuid,notified bigint,stage integer,paused boolean)
language sql stable security definer set search_path='' as $$
 select r.id,(select count(*) from public.sos_deliveries d where d.request_id=r.id),
 case when r.created_at>now()-interval '5 minutes' then 1 when r.created_at>now()-interval '10 minutes' then 2 else 3 end,
 exists(select from public.help_offers h where h.request_id=r.id and h.decision='accepted')
 from public.blood_requests r where r.user_id=auth.uid() and r.status='open' and r.emergency
 and not r.moderation_hidden and coalesce(r.needed_by,r.created_at+interval '24 hours')>now()
$$;
create or replace function public.manage_device(p_device jsonb,p_enable boolean) returns void
language plpgsql security definer set search_path='' as $$
declare dest text:=p_device->>'endpoint';
begin
 if auth.uid() is null or dest is null then raise exception 'Sign in and choose this device'; end if;
 if p_enable then
   insert into public.push_devices values(dest,auth.uid(),p_device) on conflict(endpoint) do update
   set user_id=excluded.user_id, subscription=excluded.subscription;
 else delete from public.push_devices where endpoint=dest and user_id=auth.uid(); end if;
end $$;
revoke all on function public.invite_donor(uuid,uuid),public.peer_chat(uuid,text,text),public.advance_sos(uuid),public.sos_progress(),public.peer_summary(),public.manage_device(jsonb,boolean) from public,anon;
grant execute on function public.invite_donor(uuid,uuid),public.peer_chat(uuid,text,text),public.advance_sos(uuid),public.sos_progress(),public.peer_summary(),public.manage_device(jsonb,boolean) to authenticated;
commit;
