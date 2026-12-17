-- Version 1.0.28 (owner's report, 17 Dec 2026: one internal note was saved three times within a second, "maybe due the internet").
-- A message on a customer service case carries a one-time key, made by the page when the form is shown. The same form sent
-- twice (a second press while the first save is on its way, or the browser sending again after a lost connection) carries
-- the same key: the first one is saved, the later ones change nothing and give no error. Typing the same words again on
-- purpose is a new form with a new key, so that is still saved.
-- The key is optional, so a page that sends none (the pages live before this version) saves as before.
alter table public.cs_case_events add column if not exists client_key uuid;
create unique index if not exists cs_case_events_client_key on public.cs_case_events (case_id, client_key) where client_key is not null;

drop function if exists public.add_case_message(uuid, text, text, uuid);
create or replace function public.add_case_message(p_case uuid, p_kind text, p_text text, p_quick uuid default null, p_key uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.cs_cases;
begin
  select * into c from public.cs_cases where id = p_case and deleted_at is null for update;   -- one send at a time per case
  perform public.require(found and public.can_see_case(p_case), 'Case not found.');
  perform public.require(p_kind in ('customer', 'reply', 'note'), 'Unknown entry.');
  perform public.require(p_kind = 'note' or public.can_work_case(p_case), 'Only the case owner or the CS lead can do this.');
  perform public.require(length(trim(coalesce(p_text, ''))) > 0, 'Write the message.');
  -- sent twice: the first one is on the trail already, this one changes nothing
  if p_key is not null and exists (select 1 from public.cs_case_events e where e.case_id = p_case and e.client_key = p_key) then
    return;
  end if;
  insert into public.cs_case_events (case_id, actor_id, kind, text, quick_reply_id, client_key)
  values (p_case, (select auth.uid()), p_kind, trim(p_text), p_quick, p_key);
  if p_kind = 'reply' and c.first_reply_at is null then
    update public.cs_cases set first_reply_at = now() where id = p_case;
  end if;
  if p_kind = 'customer' and c.status = 'waiting_customer' then
    perform public.set_case_status(p_case, 'open');
  end if;
end;
$$;
revoke execute on function public.add_case_message(uuid, text, text, uuid, uuid) from public, anon;
grant execute on function public.add_case_message(uuid, text, text, uuid, uuid) to authenticated;
