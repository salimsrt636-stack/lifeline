-- Template for tools/prepare-push.mjs. Run the generated private copy only.
begin;
create extension if not exists pg_net with schema extensions;
do $setup$
declare existing uuid;
begin
  if length('__HOOK_SECRET__')<>64 then raise exception 'Run the locally generated SQL instead'; end if;
  select id into existing from vault.secrets where name='lifeline_inbox_hook';
  if existing is null then
    perform vault.create_secret('__HOOK_SECRET__','lifeline_inbox_hook');
  else
    perform vault.update_secret(existing,'__HOOK_SECRET__');
  end if;
end $setup$;
create or replace function public.lifeline_push_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare hook text;
begin
  select decrypted_secret into hook from vault.decrypted_secrets where name='lifeline_inbox_hook';
  if hook is not null then
    perform net.http_post(
      url:='https://rdpixosnvhxsbhrczmna.supabase.co/functions/v1/push-inbox',
      headers:=jsonb_build_object('Content-Type','application/json','x-lifeline-hook',hook),
      body:=jsonb_build_object('type','INSERT','schema','public','table','inbox','record',jsonb_build_object('id',new.id)),
      timeout_milliseconds:=15000);
  end if;
  return new;
exception when others then
  raise warning 'Lifeline push enqueue failed, code %',sqlstate;
  return new;
end $$;
revoke all on function public.lifeline_push_event() from public,anon,authenticated;
drop trigger if exists lifeline_inbox_push on public.inbox;
create trigger lifeline_inbox_push after insert on public.inbox
  for each row execute function public.lifeline_push_event();
commit;
