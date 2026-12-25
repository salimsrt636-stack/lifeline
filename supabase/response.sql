-- Run after dashboard.sql. No client table access to journey positions.
begin;
alter table public.donors add column if not exists location_saved_at timestamptz;
create or replace function public.record_location_change() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.latitude is null or new.longitude is null then new.location_saved_at=null;
  elsif tg_op='INSERT' or (new.latitude,new.longitude) is distinct from (old.latitude,old.longitude)
    then new.location_saved_at=now();
  end if;
  return new;
end $$;
drop trigger if exists donor_location_time on public.donors;
create trigger donor_location_time before insert or update on public.donors
  for each row execute function public.record_location_change();

create table if not exists public.rank_consent (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade
);
alter table public.rank_consent enable row level security;
revoke all on public.rank_consent from public,anon,authenticated;
grant select,insert,delete on public.rank_consent to authenticated;
drop policy if exists own_rank_consent on public.rank_consent;
create policy own_rank_consent on public.rank_consent to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create or replace function public.match_signals() returns table(id uuid,fresh boolean,responded boolean)
language sql security definer stable set search_path='' as $$
  select d.id,coalesce(d.location_saved_at>now()-interval '30 days',false),
    case when c.user_id is not null then exists(
      select 1 from public.help_offers o where o.donor_id=d.user_id and o.created_at>now()-interval '90 days'
    ) end
  from public.donors d left join public.rank_consent c on c.user_id=d.user_id
  where d.available and not d.moderation_hidden
$$;

create table if not exists public.hospital_pins (
  request_id uuid primary key references public.blood_requests on delete cascade,
  lat numeric not null check(lat between -90 and 90),
  lon numeric not null check(lon between -180 and 180)
);
create table if not exists public.journey_points (
  offer_id uuid primary key references public.help_offers on delete cascade,
  lat numeric not null check(lat between -90 and 90),
  lon numeric not null check(lon between -180 and 180),
  sent_at timestamptz not null default now()
);
alter table public.hospital_pins enable row level security;
alter table public.journey_points enable row level security;
revoke all on public.hospital_pins,public.journey_points from public,anon,authenticated;

create or replace function public.publish_hospital_pin(p_id uuid,p_lat numeric,p_lon numeric) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.blood_requests where id=p_id and user_id=auth.uid() and status='open'
    and not moderation_hidden and coalesce(needed_by,created_at+interval '24 hours')>now() for update;
  if not found then raise exception 'Open request required'; end if;
  delete from public.hospital_pins where request_id=p_id;
  if p_lat is not null and p_lon is not null then
    insert into public.hospital_pins values(p_id,round(p_lat,4),round(p_lon,4));
  end if;
end $$;
create or replace view public.emergency_pins as
  select p.lat,p.lon,r.id,r.hospital,r.city,r.blood_group,r.units
  from public.hospital_pins p join public.open_blood_requests r on r.id=p.request_id
  where r.emergency or r.needed_by<=now()+interval '2 hours';
grant select on public.emergency_pins to anon,authenticated;

create or replace function public.share_journey(p_offer uuid,p_lat numeric,p_lon numeric) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from public.journey_points where sent_at<=now()-interval '2 minutes';
  if p_lat is null or p_lon is null then
    delete from public.journey_points where offer_id=p_offer and exists
      (select 1 from public.help_offers where id=p_offer and donor_id=auth.uid());
    return;
  end if;
  perform 1 from public.help_offers o join public.blood_requests r on r.id=o.request_id
    where o.id=p_offer and o.donor_id=auth.uid() and o.decision='accepted'
    and r.status='open' and not r.moderation_hidden
    and coalesce(r.needed_by,r.created_at+interval '24 hours')>now() for update of r;
  if not found then raise exception 'An accepted offer on an active request is required'; end if;
  insert into public.journey_points values(p_offer,round(p_lat,3),round(p_lon,3),now())
    on conflict(offer_id) do update set lat=excluded.lat,lon=excluded.lon,sent_at=now();
end $$;

create or replace function public.my_journeys()
returns table(offer_id uuid,lat numeric,lon numeric,seconds_left integer)
language sql stable security definer set search_path='' as $$
  select j.offer_id,j.lat,j.lon,floor(extract(epoch from least(j.sent_at+interval '2 minutes',
    coalesce(r.needed_by,r.created_at+interval '24 hours'))-now()))::integer
  from public.journey_points j join public.help_offers o on j.offer_id=o.id
  join public.blood_requests r on o.request_id=r.id
  where auth.uid() in (o.donor_id,r.user_id) and o.decision='accepted'
    and r.status='open' and not r.moderation_hidden and j.sent_at>now()-interval '2 minutes'
    and coalesce(r.needed_by,r.created_at+interval '24 hours')>now()
$$;
create or replace function public.clear_request_map() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- A volunteer agreed to the original hospital and blood group only.
  if (new.city,new.hospital,new.blood_group) is distinct from (old.city,old.hospital,old.blood_group) then
    insert into public.inbox(user_id,message)
      select donor_id,'The request at '||old.hospital||' changed. Your previous offer was closed.'
      from public.help_offers where request_id=new.id and decision in ('pending','accepted');
    update public.help_offers set decision='closed' where request_id=new.id and decision<>'closed';
  end if;
  if new.status<>'open' or new.moderation_hidden or (new.city,new.hospital) is distinct from (old.city,old.hospital)
     or new.blood_group is distinct from old.blood_group
     or coalesce(old.needed_by,old.created_at+interval '24 hours')<=now() then
    delete from public.hospital_pins where request_id=new.id;
    delete from public.journey_points where offer_id in(select id from public.help_offers where request_id=new.id);
  end if;
  return new;
end $$;
drop trigger if exists clear_map on public.blood_requests;
create trigger clear_map after update on public.blood_requests for each row execute function public.clear_request_map();
-- Expired positions are excluded at read time even when pg_cron is unavailable.
do $$ begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('lifeline-position-cleanup','* * * * *',
      'delete from public.journey_points where sent_at<=now()-interval ''2 minutes''');
  end if;
end $$;

create or replace function public.response_status()
returns table(request_id uuid,emails integer,dispatch text,nearby bigint)
language sql stable security definer set search_path='' as $$
  select r.id,n.recipient_count,n.status,
    (select count(*) from public.donors d where d.user_id<>r.user_id and d.available and not d.moderation_hidden
      and d.blood_group=r.blood_group and lower(trim(split_part(d.city,',',1)))=lower(trim(split_part(r.city,',',1))))
  from public.blood_requests r left join public.notification_dispatches n on n.request_id=r.id
  where r.user_id=auth.uid() and r.status='open'
$$;

create or replace function public.demand_summary() returns jsonb
language sql stable security definer set search_path='' as $$
  with recent as (select * from public.blood_requests where not moderation_hidden and created_at>=date_trunc('month',now())-interval '5 months'),
  first_offer as (select r.id,min(o.created_at)-r.created_at as delay from recent r join public.help_offers o on o.request_id=r.id group by r.id,r.created_at),
  months as (select generate_series(date_trunc('month',now())-interval '5 months',date_trunc('month',now()),interval '1 month') as m)
  select jsonb_build_object(
    'total',(select count(*) from recent),
    'fulfilled',(select count(*) from recent where status='fulfilled'),
    'minutes',(select round(avg(extract(epoch from delay))/60,1) from first_offer),
    'months',(select jsonb_agg(jsonb_build_object('label',to_char(m,'Mon YY'),
      'requests',(select count(*) from recent where date_trunc('month',created_at)=m),
      'donations',(select count(*) from public.donation_log where date_trunc('month',donated_on::timestamp)=m::timestamp)
    ) order by m) from months),
    'groups',(select coalesce(jsonb_object_agg(blood_group,n),'{}') from
      (select blood_group,sum(units) n from recent group by blood_group) g)
  )
$$;
revoke all on function public.match_signals(),public.demand_summary(),public.publish_hospital_pin(uuid,numeric,numeric),
 public.share_journey(uuid,numeric,numeric),public.my_journeys(),public.response_status() from public,anon;
grant execute on function public.match_signals(),public.demand_summary() to anon,authenticated;
grant execute on function public.publish_hospital_pin(uuid,numeric,numeric),public.share_journey(uuid,numeric,numeric),
 public.my_journeys(),public.response_status() to authenticated;
commit;
notify pgrst, 'reload schema';
