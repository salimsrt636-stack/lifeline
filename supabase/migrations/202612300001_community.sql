-- Apply after the peer and availability migrations. No messages are sent by installation.
begin;
create table if not exists public.care_progress (
 request_id uuid primary key references public.blood_requests on delete cascade,
 received integer not null default 0 check(received between 0 and 20),
 backup boolean not null default false
);
create table if not exists public.care_slots (
 id uuid primary key default gen_random_uuid(),
 member uuid not null references auth.users on delete cascade,
 starts timestamptz not null, ends timestamptz not null,
 kind text not null check(kind in ('available','reminder')),
 reminded boolean not null default false,
 unique(member,starts,kind), check(ends>starts and ends<=starts+interval '24 hours')
);
create table if not exists public.care_groups (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 title text not null check(length(trim(title)) between 2 and 60),
 code text not null unique default upper(left(replace(gen_random_uuid()::text,'-',''),12))
);
create table if not exists public.care_members (
 team uuid references public.care_groups on delete cascade,
 member uuid references auth.users on delete cascade,
 alerts boolean not null default false,
 primary key(team,member)
);
create index if not exists care_member_lookup on public.care_members(member);
alter table public.help_offers add column if not exists travelling boolean not null default false;
alter table public.help_offers add column if not exists withdrew boolean not null default false;
do $$ declare t text; begin
 foreach t in array array['care_progress','care_slots','care_groups','care_members'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;

-- Received units may come from the very same volunteers. Never add the two counts.
create or replace function public.care_paused(r public.blood_requests)
returns boolean language sql stable set search_path='' as $$
 select coalesce(p.received,0)>=r.units or
   (not coalesce(p.backup,false) and a.accepted>=r.units)
 from (select count(*) accepted
       from public.help_offers where request_id=r.id and decision='accepted') a
 left join public.care_progress p on p.request_id=r.id
$$;
create or replace function public.care_reset() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status<>new.status or old.blood_group<>new.blood_group or
   (old.needed_by<=now() and new.needed_by>now()) then
   delete from public.care_progress where request_id=new.id;
 elsif old.units<>new.units then
   update public.care_progress set received=least(received,new.units) where request_id=new.id;
 end if;
 return new;
end $$;
drop trigger if exists care_reset_trigger on public.blood_requests;
create trigger care_reset_trigger after update on public.blood_requests for each row execute function public.care_reset();

create or replace function public.care_offer_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.decision='accepted' and old.decision='pending' then
    update public.care_progress set backup=false where request_id=new.request_id;
 end if;
 return new;
end $$;
drop trigger if exists care_accept on public.help_offers;
create trigger care_accept after update of decision on public.help_offers for each row execute function public.care_offer_change();

-- All dispatch paths lock the request, exclude blocked accounts, share the
-- same unique delivery records and honour availability and hourly limits.
create or replace function public.care_dispatch(p_request uuid,team_id uuid default null) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.blood_requests; stage_no integer; added integer; replacement boolean; budget integer;
begin
 select * into r from public.blood_requests where id=p_request and emergency and status='open'
  and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
 if not found then return 0; end if;
 if public.care_paused(r) or exists(select from public.posting_pauses where user_id=r.user_id) then return 0; end if;
 replacement=exists(select from public.help_offers where request_id=r.id and withdrew)
   or exists(select from public.care_progress where request_id=r.id and backup);
 stage_no=case when replacement then 3 when r.created_at>now()-interval '5 minutes' then 1 when r.created_at>now()-interval '10 minutes' then 2 else 3 end;
 budget=case stage_no when 1 then 5 when 2 then 15 else 30 end;
 if team_id is null then
   budget=greatest(0,budget-(select count(*) from public.sos_deliveries where request_id=r.id));
   if replacement then budget=greatest(budget,5-(select count(*) from public.sos_deliveries
     where request_id=r.id and sent_at>now()-interval '5 minutes')); end if;
 else budget=30; end if;
 if budget=0 then return 0; end if;
 with candidates as (
   select d.user_id,lower(trim(split_part(d.city,',',1)))=lower(trim(split_part(r.city,',',1))) as local_area,
    case when d.latitude is not null and d.longitude is not null and p.lat is not null then
      6371*acos(greatest(-1.0,least(1.0,sin(radians(d.latitude))*sin(radians(p.lat::float8))+
      cos(radians(d.latitude))*cos(radians(p.lat::float8))*cos(radians(d.longitude-p.lon::float8))))) end km
   from public.donors d
   left join public.hospital_pins p on p.request_id=r.id
   where d.available and not d.moderation_hidden and d.user_id<>r.user_id and d.blood_group=r.blood_group
     and ((team_id is null and exists(select from public.sos_preferences s where s.user_id=d.user_id))
       or exists(select from public.care_members m where m.team=team_id and m.member=d.user_id and m.alerts))
     and not exists(select from public.peer_blocks where (blocker,blocked) in ((r.user_id,d.user_id),(d.user_id,r.user_id)))
     and not exists(select from public.help_offers where request_id=r.id and donor_id=d.user_id)
     and not exists(select from public.sos_deliveries where request_id=r.id and donor_id=d.user_id)
     and not exists(select from public.posting_pauses where user_id=d.user_id)
     and (select count(*) from public.sos_deliveries where donor_id=d.user_id and sent_at>now()-interval '1 hour')<5
     and (not exists(select from public.care_slots where member=d.user_id and kind='available' and ends>now())
       or exists(select from public.care_slots where member=d.user_id and kind='available' and now()>=starts and now()<ends))
 ), sent as (
   insert into public.sos_deliveries(request_id,donor_id,stage)
   select r.id,user_id,stage_no from candidates where team_id is not null or local_area or km<=case stage_no when 1 then 5 when 2 then 15 else 30 end
   order by km nulls last,user_id limit budget
   on conflict do nothing returning donor_id
 )
 insert into public.inbox(user_id,message,request_id)
 select donor_id,case when team_id is null then 'SOS · ' else 'Group SOS · ' end||r.blood_group||' requested in '||r.city,r.id from sent;
 get diagnostics added=row_count;
 return added;
end $$;

create or replace function public.advance_sos(p_request uuid) returns integer
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not exists(select from public.blood_requests where id=p_request and user_id=auth.uid()) then return 0; end if;
 return public.care_dispatch(p_request);
end $$;
create or replace function public.sos_progress() returns table(request_id uuid,notified bigint,stage integer,paused boolean)
language sql stable security definer set search_path='' as $$
 select r.id,(select count(*) from public.sos_deliveries d where d.request_id=r.id),
 case when exists(select from public.help_offers h where h.request_id=r.id and h.withdrew)
   or exists(select from public.care_progress p where p.request_id=r.id and p.backup) then 3
   when r.created_at>now()-interval '5 minutes' then 1 when r.created_at>now()-interval '10 minutes' then 2 else 3 end,
 public.care_paused(r)
 from public.blood_requests r where r.user_id=auth.uid() and r.status='open' and r.emergency
 and not r.moderation_hidden and coalesce(r.needed_by,r.created_at+interval '24 hours')>now()
$$;

create or replace function public.care_due(who uuid) returns void
language sql security definer set search_path='' as $$
 with due as (
 update public.care_slots set reminded=true where not reminded and starts<=now()
 and (who is null or member=who) returning member,kind,ends)
 insert into public.inbox(user_id,message)
 select member, case when kind='available' then 'Your planned SOS availability window has started. Check your donor status.'
 else 'Donation reminder · Check with a blood centre before planning your next donation.' end
 from due where kind='reminder' or ends>now()
$$;
create or replace function public.care_action(op text, item uuid default null, val text default null, extra text default null)
returns integer language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); r public.blood_requests; o public.help_offers; gid uuid; start_at timestamptz; n integer;
begin
 if me is null then raise exception 'Sign in first'; end if;
 if op in ('create','join','share','backup') and exists(select from public.posting_pauses where user_id=me)
   then raise exception 'Posting paused'; end if;
 if op in ('create','join') then
   if (select count(*) from public.care_members where member=me)>=20 then raise exception 'Group limit reached'; end if;
   if op='create' then
    insert into public.care_groups(owner_id,title) values(me,trim(val)) returning id into gid;
   else
    select id into gid from public.care_groups where code=upper(trim(val));
    if not found then raise exception 'Check your invitation code'; end if;
   end if;
   insert into public.care_members values(gid,me,false) on conflict do nothing;
   if not found then raise exception 'Already a member'; end if;
 elsif op='alerts' then
   update public.care_members set alerts=val='on' where member=me and team=item;
   if not found then raise exception 'Group unavailable'; end if;
 elsif op='leave' then
   if exists(select from public.care_groups where id=item and owner_id=me) then raise exception 'Owner must close the group'; end if;
   delete from public.care_members where member=me and team=item;
 elsif op='dissolve' then
   delete from public.care_groups where owner_id=me and id=item;
   if not found then raise exception 'Owner only'; end if;
 elsif op='rotate' then
   update public.care_groups set code=default where owner_id=me and id=item;
   if not found then raise exception 'Owner only'; end if;
 elsif op in ('available','reminder') then
   start_at=val::timestamptz;
   if start_at<=now() or not isfinite(start_at) then raise exception 'Choose a future time'; end if;
   if (select count(*) from public.care_slots where member=me and ends>now())>=60 then raise exception 'Calendar full'; end if;
   insert into public.care_slots(member,starts,ends,kind)
   values(me,start_at,case when op='available' then extra::timestamptz else start_at+interval '1 hour' end,op);
 elsif op='remove' then
   delete from public.care_slots where member=me and id=item;
 elsif op in ('travel','withdraw') then
   select * into r from public.blood_requests where id=(select request_id from public.help_offers where id=item and donor_id=me)
   and status='open' and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
   if not found then raise exception 'Request unavailable'; end if;
   select * into o from public.help_offers where id=item and donor_id=me and decision='accepted' for update;
   if not found or (o.donor_confirmed and o.recipient_confirmed) then raise exception 'Offer no longer active'; end if;
   if op='travel' then
     update public.help_offers set travelling=val='on' where id=item;
   else
     update public.help_offers set decision='closed',travelling=false,withdrew=true where id=item;
     insert into public.inbox(user_id,request_id,message) values(r.user_id,r.id,'A volunteer withdrew at '||r.hospital||'. Review outstanding needs.');
     return public.care_dispatch(r.id);
   end if;
 elsif op in ('received','backup','share') then
   select * into r from public.blood_requests where id=item and user_id=me and emergency and status='open'
   and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
   if not found then raise exception 'Active SOS required'; end if;
   if op='share' then
     gid=val::uuid;
     if not exists(select from public.care_members where team=gid and member=me) then raise exception 'Join this group first'; end if;
     return public.care_dispatch(item,gid);
   elsif op='received' then
     n=val::integer;
     if n is null or n<0 or n>r.units then raise exception 'Invalid units'; end if;
     insert into public.care_progress(request_id,received) values(item,n)
     on conflict(request_id) do update set received=n,backup=false;
   else
     insert into public.care_progress(request_id,backup) values(item,val='on')
     on conflict(request_id) do update set backup=excluded.backup;
     if val='on' then return public.care_dispatch(item); end if;
   end if;
 else raise exception 'Unknown action'; end if;
 return 0;
end $$;

create or replace function public.care_dashboard() returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid();
begin
 if me is null then raise exception 'Sign in first'; end if;
 perform public.care_due(me);
 return jsonb_build_object(
 'groups',(select jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'alerts',m.alerts,
    'code',case when g.owner_id=me then g.code end,'size',(select count(*) from public.care_members x where x.team=g.id)) order by g.title,g.id)
    from public.care_groups g join public.care_members m on m.team=g.id where m.member=me),
 'slots',(select jsonb_agg(jsonb_build_object('id',id,'starts',starts,'ends',ends,'kind',kind) order by starts)
    from public.care_slots where member=me and ends>now() and (kind='available' or not reminded)),
 'count',(select count(distinct request_id) from public.help_offers where donor_id=me and donor_confirmed and recipient_confirmed),
 'name',(select display_name from public.donors where user_id=me limit 1),
 'offers',(select jsonb_agg(jsonb_build_object('id',h.id,'travel',h.travelling,'location',r.hospital,'group',r.blood_group) order by h.id)
    from public.help_offers h join public.open_blood_requests r on r.id=h.request_id
    where h.donor_id=me and h.decision='accepted' and not (h.donor_confirmed and h.recipient_confirmed)),
 'sos',(select jsonb_agg(jsonb_build_object('id',r.id,'hospital',r.hospital,'group',r.blood_group,'units',r.units,
    'received',coalesce(p.received,0),'backup',coalesce(p.backup,false),'paused',s.paused,'notified',s.notified,
    'offers',a.offers,'accepted',a.accepted,'travel',a.travel,'confirmed',a.confirmed) order by r.created_at desc)
    from public.sos_progress() s join public.blood_requests r on r.id=s.request_id
    left join public.care_progress p on p.request_id=r.id
    cross join lateral (select count(*) offers,count(*) filter(where decision='accepted') accepted,
      count(*) filter(where decision='accepted' and travelling and not(donor_confirmed and recipient_confirmed)) travel,
      count(*) filter(where decision='accepted' and donor_confirmed and recipient_confirmed) confirmed
      from public.help_offers where request_id=r.id) a)
 );
end $$;
create or replace function public.care_tick() returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.care_due(null);
 delete from public.care_slots where ends<=now() and reminded;
 perform public.peer_maintenance();
end $$;
revoke all on function public.care_paused(public.blood_requests),public.care_reset(),public.care_offer_change(),
 public.care_dispatch(uuid,uuid),public.care_due(uuid),public.care_tick(),public.care_action(text,uuid,text,text),
 public.care_dashboard(),public.advance_sos(uuid),public.sos_progress() from public,anon,authenticated;
grant execute on function public.care_action(text,uuid,text,text),public.care_dashboard(),public.advance_sos(uuid),public.sos_progress() to authenticated;
notify pgrst,'reload schema';
commit;
