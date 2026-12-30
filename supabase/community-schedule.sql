-- Run after the community migration to activate opted-in alerts.
begin;
create extension if not exists pg_cron;
select cron.schedule('lifeline-peer-minute','* * * * *','select public.care_tick()');
commit;
