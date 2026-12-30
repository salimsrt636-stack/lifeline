-- Install after the community dashboard migration.
begin;
create table if not exists public.donor_journal (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users on delete cascade,
 recorded date not null, haemoglobin numeric(5,2) check(haemoglobin>0),
 systolic integer check(systolic between 1 and 999), diastolic integer check(diastolic between 1 and 999),
 weight numeric(6,2) check(weight>0), donated date, kind text check(length(kind)<=40),
 notes text check(length(notes)<=600),
 check ((systolic is null)=(diastolic is null)),
 check (donated is null or donated<=recorded),
 check (coalesce(haemoglobin,weight,systolic) is not null or donated is not null or length(trim(coalesce(notes,'')))>0)
);
create index if not exists journal_by_member on public.donor_journal(owner_id,recorded desc);
create table if not exists public.donor_thanks (
 offer_id uuid primary key references public.help_offers on delete cascade,
 body text not null check(length(trim(body)) between 1 and 300),
 sent_at timestamptz not null default now(), hidden boolean not null default false
);
-- A family link is private to two consenting accounts. No shared roster.
create table if not exists public.family_links (
 id uuid primary key default gen_random_uuid(),
 inviter uuid not null references auth.users on delete cascade,
 guest uuid references auth.users on delete cascade,
 code text unique default upper(left(replace(gen_random_uuid()::text,'-',''),16)),
 expires timestamptz not null default now()+interval '24 hours',
 inviter_name text not null check(length(trim(inviter_name)) between 1 and 40),
 guest_name text check(length(trim(guest_name)) between 1 and 40),
 inviter_alerts boolean not null default false, guest_alerts boolean not null default false,
 inviter_phone text, guest_phone text,
 check(inviter<>guest)
);
create unique index if not exists family_pair on public.family_links(least(inviter,guest),greatest(inviter,guest)) where guest is not null;
create table if not exists public.family_alerts (
 request_id uuid references public.blood_requests on delete cascade,
 contact uuid references auth.users on delete cascade,
 sent_at timestamptz not null default now(),primary key(request_id,contact)
);
do $$ declare t text; begin
 foreach t in array array['donor_journal','donor_thanks','family_links','family_alerts'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
drop policy if exists diary_owner on public.donor_journal;
create policy diary_owner on public.donor_journal to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
grant select,delete on public.donor_journal to authenticated;
grant insert(recorded,haemoglobin,systolic,diastolic,weight,donated,kind,notes),
 update(recorded,haemoglobin,systolic,diastolic,weight,donated,kind,notes) on public.donor_journal to authenticated;

create or replace function public.donor_tools() returns jsonb
language sql stable security definer set search_path='' as $$
 with mine as (select auth.uid() me), confirmed as (
  select h.id,h.request_id,h.donor_id,r.user_id recipient,r.hospital,d.display_name,
   not exists(select from public.peer_blocks where (blocker,blocked) in
     ((h.donor_id,r.user_id),(r.user_id,h.donor_id))) as allowed
  from public.help_offers h join public.blood_requests r on r.id=h.request_id
  left join public.donors d on d.user_id=h.donor_id and not d.moderation_hidden
  where h.donor_confirmed and h.recipient_confirmed and auth.uid() in (h.donor_id,r.user_id)
 )
 select jsonb_build_object(
 'card',(select jsonb_build_object('id',id,'name',display_name,'city',city,'group',blood_group,'phone',share_phone)
   from public.donors where user_id=me and not moderation_hidden limit 1),
 'count',(select count(distinct request_id) from confirmed where donor_id=me),
 'people',(select count(distinct recipient) from confirmed where donor_id=me),
 'reminders',(select jsonb_agg(jsonb_build_object('id',id,'time',starts) order by starts)
   from public.care_slots where member=me and kind='reminder' and starts>now() and not reminded),
 'wall',(select jsonb_agg(jsonb_build_object('id',c.id,'text',t.body,'time',t.sent_at) order by t.sent_at desc)
   from confirmed c join public.donor_thanks t on t.offer_id=c.id where c.donor_id=me and c.allowed and not t.hidden),
 'pending',(select jsonb_agg(jsonb_build_object('id',c.id,'name',coalesce(c.display_name,'Volunteer'),'place',c.hospital) order by c.id)
   from confirmed c where c.recipient=me and c.allowed and not exists(select from public.donor_thanks where offer_id=c.id)),
 'contacts',(select jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'expires',f.expires,
    'name',case when inviter=me then guest_name else inviter_name end,
    'phone',case when inviter=me then guest_phone else inviter_phone end,
    'ownPhone',case when inviter=me then inviter_phone else guest_phone end,
    'alerts',case when inviter=me then inviter_alerts else guest_alerts end,
    'receives',case when inviter=me then guest_alerts else inviter_alerts end) order by f.expires desc)
   from public.family_links f where me in (inviter,guest) and (guest is not null or expires>now())
    and not exists(select from public.peer_blocks where (blocker,blocked) in ((inviter,guest),(guest,inviter)))),
 'requests',(select jsonb_agg(jsonb_build_object('id',r.id,'place',r.hospital,'group',r.blood_group) order by r.created_at desc)
   from public.blood_requests r where user_id=me and emergency and status='open' and not moderation_hidden
    and coalesce(needed_by,created_at+interval '24 hours')>now()
    and not exists(select from public.care_progress p where p.request_id=r.id and p.received>=r.units))
 ) from mine where me is not null
$$;

create or replace function public.donor_tool_action(op text,item uuid default null,val text default null,extra text default null)
returns integer language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); other_id uuid; f public.family_links; r public.blood_requests; total integer;
begin
 if me is null then raise exception 'Sign in first'; end if;
 if op not in ('remove','hide','mute','phone_off') and exists(select from public.posting_pauses where user_id=me)
 then raise exception 'Posting paused'; end if;
 if op='thank' then
   select h.donor_id into other_id from public.help_offers h join public.blood_requests b on b.id=h.request_id
    where h.id=item and b.user_id=me and h.donor_confirmed and h.recipient_confirmed;
   if not found or exists(select from public.peer_blocks where (blocker,blocked) in ((me,other_id),(other_id,me)))
    then raise exception 'Both participants must confirm first'; end if;
   insert into public.donor_thanks(offer_id,body) values(item,trim(val));
   insert into public.inbox(user_id,message) values(other_id,'A recipient sent you a thank-you note. Open Impact & thanks on your dashboard.');
 elsif op='hide' then
   update public.donor_thanks t set hidden=true where offer_id=item and exists(select from public.help_offers where id=item and donor_id=me);
 elsif op in ('invite','join') then
   delete from public.family_links where inviter=me and guest is null and expires<=now();
   if (select count(*) from public.family_links where me in (inviter,guest))>=20 then raise exception 'Circle limit reached'; end if;
   if op='invite' then
     insert into public.family_links(inviter,inviter_name) values(me,trim(val));
   else
     select * into f from public.family_links where code=upper(trim(extra)) and guest is null and expires>now() and inviter<>me for update;
     if not found or exists(select from public.peer_blocks where (blocker,blocked) in ((me,f.inviter),(f.inviter,me)))
       then raise exception 'Invalid or expired invite'; end if;
     update public.family_links set guest=me,guest_name=trim(val),code=null where id=f.id;
   end if;
 elsif op='remove' then
   delete from public.family_links where id=item and me in (inviter,guest);
 elsif op in ('enable','mute','phone','phone_off') then
   select * into f from public.family_links where id=item and me in (inviter,guest) and guest is not null for update;
   if not found then raise exception 'Contact unavailable'; end if;
   if op in ('phone','phone_off') then
     if op='phone_off' then val=null;
     elsif val is null or val !~ '^[+]?[0-9]{6,15}$' then raise exception 'Enter 6–15 digits, optionally starting with +'; end if;
     if me=f.inviter then update public.family_links set inviter_phone=val where id=item;
     else update public.family_links set guest_phone=val where id=item; end if;
   elsif me=f.inviter then update public.family_links set inviter_alerts=(op='enable') where id=item;
   else update public.family_links set guest_alerts=(op='enable') where id=item; end if;
 elsif op='alert' then
   select * into r from public.blood_requests where id=item and user_id=me and emergency and status='open'
    and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
   if not found or exists(select from public.care_progress where request_id=item and received>=r.units) then raise exception 'Active SOS required'; end if;
   with members as (
     select case when inviter=me then guest else inviter end dest from public.family_links
      where guest is not null and ((inviter=me and guest_alerts) or (guest=me and inviter_alerts))
   ), sent as (
     insert into public.family_alerts(request_id,contact)
     select item,dest from members where not exists(select from public.peer_blocks where (blocker,blocked) in ((me,dest),(dest,me)))
      and not exists(select from public.sos_deliveries where request_id=item and donor_id=dest)
      and (select count(*) from public.family_alerts where contact=dest and sent_at>now()-interval '1 hour')<5
     on conflict do nothing returning contact
   )
   insert into public.inbox(user_id,request_id,message) select contact,item,'Family SOS · A trusted contact needs help. View their request.' from sent;
   get diagnostics total=row_count;
   return total;
 else raise exception 'Unknown action'; end if;
 return 0;
end $$;
revoke all on function public.donor_tools(), public.donor_tool_action(text,uuid,text,text) from public,anon;
grant execute on function public.donor_tools(), public.donor_tool_action(text,uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
