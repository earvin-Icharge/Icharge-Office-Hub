-- Release 1.0.23 (owner's request and answers of 16 Dec 2026): a project is a "client project" (it brings in money) or a
-- "normal project". A client project is finished only through the done-deal step:
--   done deal  -> the client goes to the Clients page as Active, with type, contact, phone, Kiosks and a contract
--                 (start, end, deal amount in pesos); the account owner is the project's owner;
--   no deal    -> a short reason is kept on the project; nothing goes to Clients.
-- Everything here adds; nothing the live pages read is removed or renamed. Old rows: every project is a normal project.

alter table public.projects
  add column kind text not null default 'normal' check (kind in ('normal', 'client')),
  add column deal text check (deal in ('won', 'lost')),
  add column deal_note text check (deal_note is null or length(trim(deal_note)) between 3 and 500),
  add column deal_at timestamptz,
  add column deal_by uuid references public.profiles(id),
  add column client_id uuid references public.clients(id);
-- A finished client project always has its answer, and a client is an iCharge or iScreen client (never "Company").
alter table public.projects
  add constraint projects_client_done_has_deal check (kind <> 'client' or status <> 'done' or deal is not null),
  add constraint projects_client_business check (kind <> 'client' or business in ('icharge', 'iscreen'));
comment on column public.projects.kind is 'client = brings in money, finished through the done-deal step; normal = any other project.';
comment on column public.projects.deal is 'Answer of the done-deal step: won (done deal) or lost (no deal). Shown while the project is Done.';

-- The deal amount belongs to the contract (a client can have several over the years). Pesos.
alter table public.contracts add column amount numeric(14,2) check (amount is null or amount >= 0);
comment on column public.contracts.amount is 'Deal amount of this contract in Philippine pesos (PHP). Empty = not given.';

-- Add a contract on the client page: now also takes the deal amount (older pages do not send it: it stays empty).
create or replace function public.save_contract(p_client uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  perform public.require(public.can_edit_client(p_client), 'Only the client owner, the BD head or a Leader can do this.');
  insert into public.contracts (client_id, start_date, end_date, auto_renew, notice_days, special_terms, amount, created_by)
  values (p_client, (p ->> 'start_date')::date, (p ->> 'end_date')::date, coalesce((p ->> 'auto_renew')::boolean, false),
          nullif(p ->> 'notice_days', '')::int, nullif(trim(coalesce(p ->> 'special_terms', '')), ''),
          nullif(trim(coalesce(p ->> 'amount', '')), '')::numeric, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Save a project: now with its kind. A client project never becomes Done here; that is the done-deal step's job, so the
-- status it had is kept and the page sends the person on to that step.
create or replace function public.save_project(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_owner uuid := coalesce(nullif(p ->> 'owner_id', '')::uuid, v_me);
  v_id uuid := p_id;
  v_kind text;
  v_status text;
  old public.projects;
  m uuid;
begin
  perform public.require(public.is_active_user(), 'Not allowed.');
  perform public.require(v_owner = v_me or public.is_leader() or public.is_manager_of(v_owner), 'You can only make yourself or your team the owner.');
  perform public.require(nullif(p ->> 'business', '') is not null, 'Choose a business: iCharge, iScreen or Company.');
  if v_id is null then
    v_kind := coalesce(nullif(p ->> 'kind', ''), 'normal');
    v_status := coalesce(nullif(p ->> 'status', ''), 'planning');
    if v_kind = 'client' and v_status = 'done' then v_status := 'active'; end if;
  else
    perform public.require(public.can_edit_project(v_id), 'Only the project owner, their Manager or a Leader can edit it.');
    select * into old from public.projects where id = v_id;
    v_kind := coalesce(nullif(p ->> 'kind', ''), old.kind);
    v_status := coalesce(nullif(p ->> 'status', ''), old.status);
    perform public.require(v_kind = old.kind or old.status <> 'done', 'Move the project out of Done before changing between client project and normal project.');
    if v_kind = 'client' and v_status = 'done' and old.status <> 'done' then v_status := old.status; end if;
  end if;
  perform public.require(v_kind in ('normal', 'client'), 'Choose: client project or normal project.');
  perform public.require(v_kind <> 'client' or (p ->> 'business') in ('icharge', 'iscreen'), 'A client project belongs to iCharge or iScreen. Choose one of the two.');
  if v_id is null then
    insert into public.projects (name, business, owner_id, status, priority, description, start_date, due_date, created_by, kind)
    values (trim(p ->> 'name'), (p ->> 'business')::public.business, v_owner, v_status,
            coalesce(nullif(p ->> 'priority', '')::public.task_priority, 'normal'), nullif(trim(coalesce(p ->> 'description', '')), ''),
            nullif(p ->> 'start_date', '')::date, nullif(p ->> 'due_date', '')::date, v_me, v_kind)
    returning id into v_id;
  else
    update public.projects set name = trim(p ->> 'name'), business = (p ->> 'business')::public.business, owner_id = v_owner,
           status = v_status, priority = coalesce(nullif(p ->> 'priority', '')::public.task_priority, priority),
           description = nullif(trim(coalesce(p ->> 'description', '')), ''), start_date = nullif(p ->> 'start_date', '')::date,
           due_date = nullif(p ->> 'due_date', '')::date, kind = v_kind
     where id = v_id;
    delete from public.project_members where project_id = v_id;
    delete from public.project_departments where project_id = v_id;
  end if;
  for m in select (jsonb_array_elements_text(coalesce(p -> 'members', '[]'::jsonb)))::uuid loop
    insert into public.project_members (project_id, profile_id) values (v_id, m) on conflict do nothing;
    if p_id is null then
      perform public.notify(m, 'project_added', 'Added to project: ' || trim(p ->> 'name'), null, '/projects/' || v_id, 'project', v_id);
    end if;
  end loop;
  for m in select (jsonb_array_elements_text(coalesce(p -> 'departments', '[]'::jsonb)))::uuid loop
    insert into public.project_departments (project_id, department_id) values (v_id, m) on conflict do nothing;
  end loop;
  return v_id;
end $$;

-- Move a project: a client project cannot be moved to Done here.
create or replace function public.set_project_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare pr public.projects;
begin
  perform public.require(public.can_edit_project(p_id), 'Only the project owner, their Manager or a Leader can change this.');
  select * into pr from public.projects where id = p_id;
  perform public.require(not (pr.kind = 'client' and p_status = 'done' and pr.status <> 'done'),
                         'This is a client project. Use "Finish project" and answer: done deal or not?');
  update public.projects set status = p_status where id = p_id;
end $$;

-- The done-deal step. Returns the client's id for a done deal, nothing for "no deal".
create or replace function public.close_client_project(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  pr public.projects;
  c public.clients;
  v_won boolean := nullif(p ->> 'won', '')::boolean;
  v_client uuid := nullif(p ->> 'client_id', '')::uuid;
  v_reason text := nullif(trim(coalesce(p ->> 'reason', '')), '');
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_contact text := nullif(trim(coalesce(p ->> 'contact_name', '')), '');
  v_phone text := nullif(trim(coalesce(p ->> 'contact_phone', '')), '');
  v_amount numeric := nullif(trim(coalesce(p ->> 'amount', '')), '')::numeric;
  v_start date := nullif(p ->> 'start_date', '')::date;
  v_end date := nullif(p ->> 'end_date', '')::date;
  k text;
begin
  select * into pr from public.projects where id = p_id and deleted_at is null;
  perform public.require(pr.id is not null and public.can_edit_project(p_id), 'Only the project owner, their Manager or a Leader can finish this project.');
  perform public.require(pr.kind = 'client', 'Only a client project has the done-deal step.');
  perform public.require(pr.status <> 'done', 'This project is already finished.');
  perform public.require(v_won is not null, 'Answer the question first: is it a done deal or not?');

  if not v_won then
    perform public.require(length(coalesce(v_reason, '')) between 3 and 500, 'Say in a few words why it is not a deal (3 to 500 letters).');
    update public.projects set status = 'done', deal = 'lost', deal_note = v_reason, deal_at = now(), deal_by = v_me where id = p_id;
    return null;
  end if;

  perform public.require((p ->> 'type') in ('mall', 'hospital', 'resort', 'sme', 'transport', 'advertiser', 'other'), 'Choose the client type.');
  perform public.require(length(coalesce(v_contact, '')) >= 2, 'Type the contact person.');
  perform public.require(v_start is not null and v_end is not null, 'Pick the contract start and end dates.');
  perform public.require(v_end >= v_start, 'The contract end date cannot be before its start date.');
  perform public.require(v_amount is null or v_amount >= 0, 'The deal amount cannot be below zero.');

  if v_client is null then
    perform public.require(length(v_name) between 2 and 160, 'Type the client''s name (2 to 160 letters).');
    perform public.require(not exists (select 1 from public.clients x where x.deleted_at is null and lower(trim(x.name)) = lower(v_name)),
                           'A client with this name is already on the Clients page. Choose it under "Existing client", or change the name.');
    insert into public.clients (name, type, business, owner_id, contact_name, contact_phone, status, is_key_account, created_by)
    values (v_name, p ->> 'type', pr.business, pr.owner_id, v_contact, v_phone, 'active', false, v_me)
    returning * into c;
  else
    select * into c from public.clients where id = v_client and deleted_at is null;
    perform public.require(c.id is not null and (public.can_edit_client(v_client) or v_client = pr.client_id),
                           'You cannot update this client. Ask its account owner or a Leader.');
    perform public.require(c.business::text = pr.business::text, 'This client belongs to the other business. Choose a client of the same business as the project.');
    update public.clients set type = p ->> 'type', contact_name = v_contact, contact_phone = v_phone, status = 'active' where id = c.id;
  end if;

  insert into public.contracts (client_id, start_date, end_date, auto_renew, amount, created_by)
  values (c.id, v_start, v_end, false, v_amount, v_me);

  if p ? 'kiosks' then
    delete from public.client_kiosks where client_id = c.id;
    for k in select distinct upper(trim(x)) from jsonb_array_elements_text(p -> 'kiosks') x where trim(x) <> '' loop
      insert into public.client_kiosks (client_id, kiosk_id) values (c.id, k);
    end loop;
  end if;

  update public.projects set status = 'done', deal = 'won', deal_note = null, deal_at = now(), deal_by = v_me, client_id = c.id where id = p_id;
  -- notify() leaves out the person who did it, so an owner who finishes their own project is not told
  perform public.notify(c.owner_id, 'client_owner', 'Done deal: ' || c.name || ' is on your Clients page', 'From the project: ' || pr.name,
                        '/clients/' || c.id, 'client', c.id);
  return c.id;
end $$;
revoke all on function public.close_client_project(uuid, jsonb) from public, anon;
grant execute on function public.close_client_project(uuid, jsonb) to authenticated;

-- The clients the done-deal step offers under "Existing client": same business as the project, and the caller may update them.
create or replace function public.clients_for_project(p_project uuid)
returns table (id uuid, name text) language sql stable security definer set search_path = '' as $$
  select c.id, c.name
    from public.projects pr join public.clients c on c.business::text = pr.business::text and c.deleted_at is null
   where pr.id = p_project and pr.deleted_at is null and public.can_edit_project(pr.id)
     and (public.can_edit_client(c.id) or c.id = pr.client_id)
   order by lower(c.name);
$$;
revoke all on function public.clients_for_project(uuid) from public, anon;
grant execute on function public.clients_for_project(uuid) to authenticated;
