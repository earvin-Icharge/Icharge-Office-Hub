-- Customer service table view (owner's request and answers, 14 Dec 2026, version 1.0.18). This file adds only: nothing the live pages read is removed or renamed.
--   1. A case can carry the customer's UID from the back office (for example U00057843), so the team can search for it.
--   2. The case list can show the last update and the latest note of each case.
-- The app's statuses stay as they are; "Overdue" and "Done" on the list are worked out from the case type's due time, nobody picks a priority.

-- 1. The customer's UID. Kept in capitals with no spaces, so a search finds it however it was typed.
alter table public.cs_cases add column customer_uid text
  constraint cs_cases_customer_uid_check check (customer_uid is null or (customer_uid = upper(customer_uid) and customer_uid !~ '\s' and length(customer_uid) between 1 and 40));
create index cs_cases_customer_uid_idx on public.cs_cases (customer_uid) where customer_uid is not null;

create or replace function public.clean_customer_uid(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')), '');
$$;

-- 2. The list view: the same columns as before, in the same order, then the three new ones.
--    The UID is a customer detail: like the name and mobile, only the case owner, the CS lead or a Leader sees it.
create or replace view public.cs_cases_v with (security_barrier = true) as
  select c.id, c.ref, c.channel, c.order_no, c.kiosk_id, c.location, c.amount, c.business, c.type_code, c.status, c.owner_id, c.issue_id, c.created_at,
         c.first_reply_at, c.solved_at, c.reopened_at, c.reopen_count, c.rating, c.waiting_since, c.deleted_at,
         case when public.can_see_customer(c.id) then c.customer_name else public.mask_name(c.customer_name) end as customer_name,
         case when public.can_see_customer(c.id) then c.customer_mobile else public.mask_mobile(c.customer_mobile) end as customer_mobile,
         case when public.can_see_customer(c.id) then c.customer_uid end as customer_uid,
         coalesce((select max(e.at) from public.cs_case_events e where e.case_id = c.id), c.created_at) as last_at,
         (select left(e.text, 300) from public.cs_case_events e
           where e.case_id = c.id and e.kind <> 'system' and length(trim(e.text)) > 0 order by e.at desc, e.id desc limit 1) as last_note
    from public.cs_cases c
   where public.can_see_case(c.id);

-- 3. A new case takes the UID; everything else is as before.
create or replace function public.create_case(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_owner uuid; v_uid text := public.clean_customer_uid(p ->> 'customer_uid');
begin
  perform public.require(public.in_cs() or public.is_cs_lead() or public.is_leader(), 'Only Customer service can create cases.');
  perform public.require(v_uid is null or length(v_uid) <= 40, 'The customer UID is too long (40 characters at most).');
  v_owner := case when (public.is_cs_lead() or public.is_leader()) and nullif(p ->> 'owner_id', '') is not null then (p ->> 'owner_id')::uuid else (select auth.uid()) end;
  insert into public.cs_cases (channel, customer_name, customer_mobile, customer_uid, order_no, kiosk_id, location, amount, business, type_code, owner_id)
  values (p ->> 'channel', nullif(trim(coalesce(p ->> 'customer_name', '')), ''), nullif(regexp_replace(coalesce(p ->> 'customer_mobile', ''), '[^0-9+]', '', 'g'), ''), v_uid,
          nullif(trim(coalesce(p ->> 'order_no', '')), ''), nullif(upper(trim(coalesce(p ->> 'kiosk_id', ''))), ''), nullif(trim(coalesce(p ->> 'location', '')), ''),
          nullif(p ->> 'amount', '')::numeric, coalesce(nullif(p ->> 'business', '')::public.business, 'icharge'), p ->> 'type_code', v_owner)
  returning id into v_id;
  if length(trim(coalesce(p ->> 'message', ''))) > 0 then
    perform public.cs_event(v_id, 'customer', trim(p ->> 'message'));
  end if;
  perform public.cs_event(v_id, 'system', 'Case created');
  return v_id;
end;
$$;

-- 4. The UID of a case that already exists: set, corrected or taken off by the people who may work the case. It goes on the case's trail.
create or replace function public.set_case_uid(p_case uuid, p_uid text)
returns void language plpgsql security definer set search_path = '' as $$
declare c public.cs_cases; v_uid text := public.clean_customer_uid(p_uid);
begin
  select * into c from public.cs_cases where id = p_case and deleted_at is null for update;
  perform public.require(found and public.can_work_case(p_case), 'Only the case owner or the CS lead can do this.');
  perform public.require(v_uid is null or length(v_uid) <= 40, 'The customer UID is too long (40 characters at most).');
  if c.customer_uid is not distinct from v_uid then return; end if;
  update public.cs_cases set customer_uid = v_uid where id = p_case;
  perform public.cs_event(p_case, 'system', case when v_uid is null then 'Customer UID taken off' else 'Customer UID set to ' || v_uid end);
end;
$$;
revoke all on function public.set_case_uid(uuid, text) from public, anon;
grant execute on function public.set_case_uid(uuid, text) to authenticated;
revoke all on function public.clean_customer_uid(text) from public, anon;
grant execute on function public.clean_customer_uid(text) to authenticated, service_role;

-- 5. The yearly clean-up of old cases takes the UID off too: it is a customer detail like the name and the mobile.
create or replace function public.run_cs_anonymize()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('oh.anonymizing', 'on', true);
  update public.cs_cases set customer_name = null, customer_mobile = null, customer_uid = null, anonymized_at = now()
   where anonymized_at is null and created_at < now() - make_interval(years => (public.setting('cs_anonymize_years') #>> '{}')::int);
end;
$$;
