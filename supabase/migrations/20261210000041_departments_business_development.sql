-- Departments (owner's decision, 10 Dec 2026):
--   1. Admin / HR and Operations become one department: "Business Operations and Administrations".
--   2. BD is spelled in whole, and is two departments: "Business Development – iCharge" and "Business Development – iScreen".
-- Step 1 of 2 (see 20261210000042 for the Leaders-only Dashboard). Safe to apply while the 1.0.8 pages are live:
-- the codes the pages read ('ops', 'bd') stay, nothing is taken away from anyone here.

-- 1. The department list ------------------------------------------------------------------------------------
update public.departments set name = 'Business Operations and Administrations' where code = 'ops';
update public.departments set name = 'Business Development – iCharge' where code = 'bd';
insert into public.departments (code, name) values ('bd_iscreen', 'Business Development – iScreen') on conflict (code) do nothing;

-- Everyone and everything of the old Admin / HR department moves to the combined department; then the old row goes.
do $$
declare v_hr uuid := (select id from public.departments where code = 'hr');
        v_ops uuid := (select id from public.departments where code = 'ops');
begin
  if v_hr is null then return; end if;
  update public.profiles set department_id = v_ops where department_id = v_hr;
  update public.access_requests set department_id = v_ops where department_id = v_hr;
  update public.access_requests set proposed_department_id = v_ops where proposed_department_id = v_hr;
  update public.invites set department_id = v_ops where department_id = v_hr;
  insert into public.project_departments (project_id, department_id)
    select project_id, v_ops from public.project_departments where department_id = v_hr on conflict do nothing;
  delete from public.project_departments where department_id = v_hr;
  update public.issue_types set second_department_id = null where second_department_id = v_hr and department_id = v_ops;
  update public.issue_types set second_department_id = v_ops where second_department_id = v_hr;
  update public.issue_types set department_id = v_ops, second_department_id = nullif(second_department_id, v_ops) where department_id = v_hr;
  update public.departments set head_id = coalesce(head_id, (select head_id from public.departments where id = v_hr)) where id = v_ops;
  delete from public.departments where id = v_hr;
end $$;

-- 2. Business Development = two departments -----------------------------------------------------------------
-- One place that says which department codes are Business Development.
create or replace function public.is_bd_code(p_code text)
returns boolean language sql immutable set search_path = '' as $$
  select p_code in ('bd', 'bd_iscreen');
$$;

-- Head of a Business Development department (either one).
create or replace function public.is_bd_head()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.departments d join public.profiles p on p.id = d.head_id
                  where public.is_bd_code(d.code) and d.head_id = (select auth.uid()) and p.active);
$$;

-- Am I the Head of this person's own Business Development department? (Each Head sees their own department only.)
create or replace function public.heads_bd_department_of(p_person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles o join public.departments d on d.id = o.department_id join public.profiles me on me.id = d.head_id
                  where o.id = p_person and public.is_bd_code(d.code) and d.head_id = (select auth.uid()) and me.active);
$$;

-- The Head of this person's Business Development department (no row when the person is not in one, or it has no Head).
create or replace function public.bd_head_of(p_person uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select d.head_id from public.profiles o join public.departments d on d.id = o.department_id
   where o.id = p_person and public.is_bd_code(d.code) and d.head_id is not null;
$$;

create or replace function public.can_use_clients()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_leader() or public.has_finance() or public.is_bd_head()
      or exists (select 1 from public.profiles p join public.departments d on d.id = p.department_id
                 where p.id = (select auth.uid()) and p.active and public.is_bd_code(d.code));
$$;

create or replace function public.can_see_client(p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_active_user() and exists (
    select 1 from public.clients c join public.profiles o on o.id = c.owner_id
     where c.id = p_client and c.deleted_at is null and (
       public.is_leader() or public.has_finance() or c.owner_id = (select auth.uid())
       or public.heads_bd_department_of(c.owner_id) or (public.is_bd_head() and o.supervisor_id = (select auth.uid()))));
$$;

create or replace function public.can_edit_client(p_client uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clients c join public.profiles o on o.id = c.owner_id
                  where c.id = p_client and c.deleted_at is null and (
                    public.is_leader() or c.owner_id = (select auth.uid())
                    or public.heads_bd_department_of(c.owner_id) or (public.is_bd_head() and o.supervisor_id = (select auth.uid()))));
$$;

revoke execute on function public.is_bd_code(text) from public, anon;
grant execute on function public.is_bd_code(text) to authenticated;
revoke execute on function public.heads_bd_department_of(uuid) from public, anon;
grant execute on function public.heads_bd_department_of(uuid) to authenticated;
revoke execute on function public.bd_head_of(uuid) from public, anon, authenticated;

-- Same rule as before, both Business Development departments accepted; the messages spell the name in whole.
CREATE OR REPLACE FUNCTION public.save_client(p_id uuid, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_id uuid := p_id;
  v_owner uuid;
  c public.clients;
  k text;
begin
  -- Finance reads clients but never edits them.
  perform public.require(public.is_leader() or public.is_bd_head()
                         or exists (select 1 from public.profiles p join public.departments d on d.id = p.department_id where p.id = v_me and p.active and public.is_bd_code(d.code)),
                         'Only Business Development and Leaders can add or edit clients.');
  if v_id is null then
    -- The Business Development person who first registers a client owns it (same rule as the commission plan).
    v_owner := case when (public.is_leader() or public.is_bd_head()) and nullif(p ->> 'owner_id', '') is not null then (p ->> 'owner_id')::uuid else v_me end;
    insert into public.clients (name, type, business, owner_id, contact_name, contact_phone, status, is_key_account, created_by)
    values (trim(p ->> 'name'), p ->> 'type', (p ->> 'business')::public.business, v_owner, nullif(trim(coalesce(p ->> 'contact_name', '')), ''),
            nullif(trim(coalesce(p ->> 'contact_phone', '')), ''), coalesce(nullif(p ->> 'status', ''), 'prospect'), public.is_leader() and coalesce((p ->> 'is_key_account')::boolean, false), v_me)
    returning id into v_id;
  else
    select * into c from public.clients where id = v_id;
    perform public.require(public.can_edit_client(v_id), 'Only the client owner, the Business Development Head or a Leader can edit this client.');
    v_owner := coalesce(nullif(p ->> 'owner_id', '')::uuid, c.owner_id);
    perform public.require(v_owner = c.owner_id or public.is_bd_head() or public.is_leader(), 'Only the Business Development Head can change the owner.');
    update public.clients set name = trim(p ->> 'name'), type = p ->> 'type', business = (p ->> 'business')::public.business, owner_id = v_owner,
           contact_name = nullif(trim(coalesce(p ->> 'contact_name', '')), ''), contact_phone = nullif(trim(coalesce(p ->> 'contact_phone', '')), ''),
           status = coalesce(nullif(p ->> 'status', ''), status), is_key_account = case when public.is_leader() then coalesce((p ->> 'is_key_account')::boolean, is_key_account) else is_key_account end
     where id = v_id;
    if v_owner <> c.owner_id then
      perform public.notify(v_owner, 'client_owner', 'You now own client: ' || c.name, null, '/clients/' || v_id, 'client', v_id);
    end if;
  end if;
  if p ? 'kiosks' then
    delete from public.client_kiosks where client_id = v_id;
    for k in select distinct upper(trim(x)) from jsonb_array_elements_text(p -> 'kiosks') x where trim(x) <> '' loop
      insert into public.client_kiosks (client_id, kiosk_id) values (v_id, k);
    end loop;
  end if;
  return v_id;
end;
$function$;

-- Client reminders go to the client owner and to the Head of the owner's own Business Development department
-- (before: always to the one BD head).
CREATE OR REPLACE FUNCTION public.run_client_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
  v_today date := public.manila_now()::date;
  v_left int;
  h uuid;
  v_task uuid;
  v_month date := (select max(month) from public.kiosk_usage_monthly);
begin
  for r in
    select c.*, k.id as contract_id, k.end_date
      from public.clients c
      join lateral (select * from public.contracts x where x.client_id = c.id order by x.end_date desc limit 1) k on true
     where c.deleted_at is null and c.status not in ('renewed', 'ended')
  loop
    v_left := r.end_date - v_today;
    if v_left <= 90 and v_left > 60 and public.once(r.contract_id, 'renewal_90') then
      insert into public.tasks (title, owner_id, assigned_by, due_at, business, acknowledged_at, description)
      values ('Start the renewal talk with ' || r.name, r.owner_id, r.owner_id, (r.end_date - 60)::timestamp at time zone 'Asia/Manila' + interval '17 hours',
              r.business, now(), 'Contract ends ' || to_char(r.end_date, 'DD Mon YYYY') || '.')
      returning id into v_task;
      perform public.notify(r.owner_id, 'renewal', 'Renewal in 90 days: ' || r.name, 'Contract ends ' || to_char(r.end_date, 'DD Mon YYYY') || '. A renewal task was created.', '/clients/' || r.id, 'client', r.id);
    end if;
    if v_left <= 60 and v_left > 30 and public.once(r.contract_id, 'renewal_60') then
      perform public.notify(r.owner_id, 'renewal', 'Renewal in 60 days: ' || r.name, 'Contract ends ' || to_char(r.end_date, 'DD Mon YYYY') || '.', '/clients/' || r.id, 'client', r.id);
    end if;
    if v_left <= 30 and v_left >= 0 and public.once(r.contract_id, 'renewal_30') then
      for h in select r.owner_id union select public.bd_head_of(r.owner_id) loop
        perform public.notify(h, 'renewal', 'Renewal in 30 days: ' || r.name, 'Contract ends ' || to_char(r.end_date, 'DD Mon YYYY') || '.', '/clients/' || r.id, 'client', r.id);
      end loop;
    end if;
    if v_left < 0 and public.once(r.contract_id, 'renewal_passed') then
      for h in select r.owner_id union select public.bd_head_of(r.owner_id) union select public.leaders() loop
        perform public.notify(h, 'renewal_overdue', 'Contract ended, not renewed: ' || r.name, 'Ended ' || to_char(r.end_date, 'DD Mon YYYY') || '.', '/clients/' || r.id, 'client', r.id, true);
      end loop;
    end if;
  end loop;
  if v_month is not null then
    for r in select c.* from public.clients c where c.deleted_at is null and c.status not in ('ended') and public.client_zero_usage(c.id) loop
      if public.once(r.id, 'zero_usage', v_month::text) then
        for h in select r.owner_id union select public.bd_head_of(r.owner_id) loop
          perform public.notify(h, 'zero_usage', 'Zero rentals for 3 months: ' || r.name, 'Check the pull-out clause in the contract.', '/clients/' || r.id, 'client', r.id);
        end loop;
      end if;
    end loop;
  end if;
end;
$function$;

-- 3. Texts and one leftover that named the old departments -----------------------------------------------------
-- "HR users see issues of the Admin / HR department": no issue type ever pointed to that department, and it no longer exists.
-- Taken out so that nobody gains or loses sight of an issue through the merge.
CREATE OR REPLACE FUNCTION public.can_see_issue(p_issue uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.is_active_user() and exists (
    select 1 from public.issues i join public.issue_types it on it.id = i.type_id
     where i.id = p_issue and i.deleted_at is null and (
       public.is_leader()
       or i.reported_by = (select auth.uid()) or i.owner_id = (select auth.uid()) or it.backup_id = (select auth.uid())
       or public.heads_issue_department(it.id)
       or (public.has_finance() and it.is_finance)
       or exists (select 1 from public.tasks t where t.issue_id = i.id and t.owner_id = (select auth.uid()) and t.deleted_at is null)));
$function$;

CREATE OR REPLACE FUNCTION public.upload_kiosk_usage(p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb; n int := 0;
begin
  perform public.require(public.is_leader() or public.has_finance() or public.heads_department('ops'), 'Only Finance, the Head of Business Operations and Administrations or a Leader can upload usage.');
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.kiosk_usage_monthly (kiosk_id, month, rentals, sales, uploaded_by)
    values (upper(trim(r ->> 'kiosk_id')), date_trunc('month', (r ->> 'month')::date)::date, (r ->> 'rentals')::int, coalesce(nullif(r ->> 'sales', '')::numeric, 0), (select auth.uid()))
    on conflict (kiosk_id, month) do update set rentals = excluded.rentals, sales = excluded.sales, uploaded_by = excluded.uploaded_by, uploaded_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_field_site(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.require(public.has_hr() or public.is_leader() or public.heads_department('ops'), 'Only HR or the Head of Business Operations and Administrations can edit field sites.');
  if p_id is null then
    insert into public.field_sites (name, business, kiosk_id, lat, lng, radius_m)
    values (trim(p ->> 'name'), coalesce(nullif(p ->> 'business', ''), 'icharge')::public.business, nullif(upper(trim(coalesce(p ->> 'kiosk_id', ''))), ''),
            (p ->> 'lat')::double precision, (p ->> 'lng')::double precision, coalesce(nullif(p ->> 'radius_m', '')::int, 200));
  else
    update public.field_sites set name = trim(p ->> 'name'), business = coalesce(nullif(p ->> 'business', ''), 'icharge')::public.business,
           kiosk_id = nullif(upper(trim(coalesce(p ->> 'kiosk_id', ''))), ''), lat = (p ->> 'lat')::double precision, lng = (p ->> 'lng')::double precision,
           radius_m = coalesce(nullif(p ->> 'radius_m', '')::int, 200), active = coalesce((p ->> 'active')::boolean, true) where id = p_id;
  end if;
end;
$function$;
