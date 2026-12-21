-- Rental orders, version 1.0.29: a full file also removes what the back office no longer lists.
-- Owner's answer of 21 Dec 2026 ("Remove automatically"), after two orders of 8 Dec stayed in the app although the back office had dropped them.
-- Until now a file only added orders and brought known ones up to date.
--
-- How: every order a file lists gets that upload's mark. After the last part, one last step looks at the orders inside the file's own
-- time span (its oldest to its newest order) that do not carry the mark, and removes them. Orders outside that span are never touched,
-- so a file of one month can only remove orders of that month.
-- Safety (the builder's choices, for the owner to confirm): nothing is removed when
--   - a line of the file could not be saved (bad_lines),
--   - not every line of the file has arrived (incomplete),
--   - the app already holds newer orders than the file's newest (older_file: only the newest file removes),
--   - more than 50 orders would go at once (too_many: that looks like a filtered or cut file, not like dropped orders).
-- In each case the upload box says so. Every removed order is kept in rental_orders_removed as it stood.

alter table public.rental_orders add column seen_upload_id uuid references public.rental_uploads (id);
alter table public.rental_uploads
  add column finished_at timestamptz,
  add column rows_missing int not null default 0,     -- orders in the app, inside the file's time span, that the file does not list
  add column rows_removed int not null default 0,
  add column removal text check (removal in ('none', 'done', 'bad_lines', 'incomplete', 'older_file', 'too_many'));

-- The orders a file removed, as they stood. No number counter: an order can be removed once per upload.
create table public.rental_orders_removed (
  order_id text not null,
  upload_id uuid not null references public.rental_uploads (id),
  removed_at timestamptz not null default now(),
  ordered_at timestamptz not null,
  state text not null,
  order_amount numeric(12, 2) not null,      -- pesos
  payment_amount numeric(12, 2) not null,    -- pesos
  kept jsonb not null,                       -- the whole order line
  primary key (order_id, upload_id)
);
alter table public.rental_orders_removed enable row level security;
create policy "removed rental orders: leaders only" on public.rental_orders_removed for select to authenticated using (public.is_leader());
revoke all on public.rental_orders_removed from anon, authenticated;
grant select on public.rental_orders_removed to authenticated;
grant all on public.rental_orders_removed to service_role;

-- The same step as before, plus: one upload step at a time, and the upload's mark on every order the part lists.
create or replace function public.rental_orders_merge(p_upload uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_read int; v_new int; v_upd int; v_bad jsonb;
begin
  -- One upload step at a time (parts and the last step of any upload never run into each other).
  perform pg_advisory_xact_lock(480121);
  with r as (
    select public.rental_num(x ->> 'n')::int as n,
           nullif(trim(x ->> 'id'), '') as order_id, nullif(trim(x ->> 'user'), '') as user_id, nullif(trim(x ->> 'src'), '') as source,
           public.rental_time(x ->> 'at') as ordered_at, public.rental_num(x ->> 'dur') as dur,
           coalesce(trim(x ->> 'site'), '') as rent_site, nullif(trim(x ->> 'sn'), '') as rent_sn,
           coalesce(trim(x ->> 'rsite'), '') as return_site, nullif(trim(x ->> 'rsn'), '') as return_sn,
           nullif(trim(x ->> 'pb'), '') as power_bank_id, nullif(trim(x ->> 'staff'), '') as staff,
           public.rental_num(x ->> 'amt') as order_amount, public.rental_num(x ->> 'paid') as payment_amount, nullif(trim(x ->> 'state'), '') as state,
           public.rental_num(x ->> 'div') as dividend, public.rental_num(x ->> 'plat') as platform_profit, public.rental_num(x ->> 'ag1') as agent_share,
           public.rental_num(x ->> 'ag2') as agent_share_2, public.rental_num(x ->> 'br') as branch_share,
           coalesce(nullif(trim(x ->> 'cur'), ''), 'PHP') as currency
      from jsonb_array_elements(p_rows) x),
  part as (select r.*, case
      when order_id is null then 'no_order_id'
      when user_id is null then 'no_user_id'
      when ordered_at is null then 'bad_date'
      when rent_sn is null then 'no_kiosk'
      when order_amount is null or payment_amount is null then 'bad_amount'
      when dur is null or dur < 0 then 'bad_duration'
      when state is null then 'no_state'
      when currency <> 'PHP' then 'not_php'
      when row_number() over (partition by order_id order by n) > 1 then 'twice'
    end as reason
  from r),
  done as (
    insert into public.rental_orders as o (order_id, user_id, source, ordered_at, duration_seconds, rent_site, rent_sn, return_site, return_sn, power_bank_id, staff,
        order_amount, payment_amount, state, dividend, platform_profit, agent_share, agent_share_2, branch_share, currency, upload_id)
    select order_id, user_id, source, ordered_at, dur::int, rent_site, rent_sn, return_site, return_sn, power_bank_id, staff,
        order_amount, payment_amount, state, dividend, platform_profit, agent_share, agent_share_2, branch_share, currency, p_upload
      from part where reason is null
    on conflict (order_id) do update set user_id = excluded.user_id, source = excluded.source, ordered_at = excluded.ordered_at, duration_seconds = excluded.duration_seconds,
        rent_site = excluded.rent_site, rent_sn = excluded.rent_sn, return_site = excluded.return_site, return_sn = excluded.return_sn, power_bank_id = excluded.power_bank_id,
        staff = excluded.staff, order_amount = excluded.order_amount, payment_amount = excluded.payment_amount, state = excluded.state, dividend = excluded.dividend,
        platform_profit = excluded.platform_profit, agent_share = excluded.agent_share, agent_share_2 = excluded.agent_share_2, branch_share = excluded.branch_share,
        upload_id = excluded.upload_id, updated_at = now()
      -- An older file never turns a finished order back into an open one.
      where not (lower(o.state) = 'completed' and lower(excluded.state) in ('renting', 'pending payment'))
        and (o.user_id, o.source, o.ordered_at, o.duration_seconds, o.rent_site, o.rent_sn, o.return_site, o.return_sn, o.power_bank_id, o.staff, o.order_amount, o.payment_amount,
             o.state, o.dividend, o.platform_profit, o.agent_share, o.agent_share_2, o.branch_share)
            is distinct from
            (excluded.user_id, excluded.source, excluded.ordered_at, excluded.duration_seconds, excluded.rent_site, excluded.rent_sn, excluded.return_site, excluded.return_sn,
             excluded.power_bank_id, excluded.staff, excluded.order_amount, excluded.payment_amount, excluded.state, excluded.dividend, excluded.platform_profit,
             excluded.agent_share, excluded.agent_share_2, excluded.branch_share)
    returning (xmax = 0) as is_new)
  select (select count(*) from part), (select coalesce(jsonb_agg(jsonb_build_object('n', n, 'reason', reason) order by n), '[]'::jsonb) from part where reason is not null),
         (select count(*) from done where is_new), (select count(*) from done where not is_new)
    into v_read, v_bad, v_new, v_upd;
  -- Every order this part lists carries the upload's mark, changed or not: the last step of an upload uses it to find
  -- the orders a full file no longer lists.
  update public.rental_orders o set seen_upload_id = p_upload
   where o.order_id in (select nullif(trim(x ->> 'id'), '') from jsonb_array_elements(p_rows) x) and o.seen_upload_id is distinct from p_upload;
  update public.rental_uploads set rows_read = rows_read + v_read, rows_new = rows_new + v_new, rows_updated = rows_updated + v_upd,
      rows_bad = rows_bad + jsonb_array_length(v_bad), last_part_at = now() where id = p_upload;
  return jsonb_build_object('read', v_read, 'new', v_new, 'updated', v_upd, 'bad', v_bad);
end;
$$;
revoke all on function public.rental_orders_merge(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.rental_orders_merge(uuid, jsonb) to service_role;

-- The last step of an upload. p_total = the number of lines the file has (the page and the builder's loader know it).
-- Safe to call twice: the second call answers what the first one did. Not for app users directly.
create or replace function public.rental_orders_sweep(p_upload uuid, p_total int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u public.rental_uploads; v_seen int; v_first timestamptz; v_last timestamptz; v_ids text[]; v_months date[]; v_missing int; v_removed int := 0; v_reason text;
  c_limit constant int := 50;
begin
  perform pg_advisory_xact_lock(480121);
  select * into u from public.rental_uploads where id = p_upload for update;
  perform public.require(u.id is not null, 'The upload could not be read. Choose the file again.');
  if u.finished_at is null then
    -- One look at the table for all of it: what the file listed, its time span, and what the app holds inside that span without the mark.
    with s as (select count(*)::int as n, min(ordered_at) as a, max(ordered_at) as b from public.rental_orders where seen_upload_id = p_upload),
         g as (select o.order_id, o.month from public.rental_orders o, s where o.ordered_at between s.a and s.b and o.seen_upload_id is distinct from p_upload)
    select s.n, s.a, s.b, (select array_agg(order_id) from g), (select array_agg(distinct month) from g) into v_seen, v_first, v_last, v_ids, v_months from s;
    v_missing := coalesce(cardinality(v_ids), 0);
    v_reason := case
      when u.rows_bad > 0 then 'bad_lines'
      when p_total is null or p_total < 1 or v_seen <> p_total then 'incomplete'
      when v_missing = 0 then 'none'
      when exists (select 1 from public.rental_orders where ordered_at > v_last) then 'older_file'
      when v_missing > c_limit then 'too_many'
      else 'done' end;
    if v_reason = 'done' then
      with gone as (delete from public.rental_orders o where o.order_id = any (v_ids) and o.seen_upload_id is distinct from p_upload returning o.*)
      insert into public.rental_orders_removed (order_id, upload_id, ordered_at, state, order_amount, payment_amount, kept)
      select g.order_id, p_upload, g.ordered_at, g.state, g.order_amount, g.payment_amount, to_jsonb(g) from gone g;
      get diagnostics v_removed = row_count;
      -- The kiosk usage by month follows the orders; a month left without any order goes to 0.
      perform public.rental_usage_refresh(v_months);
      update public.kiosk_usage_monthly k set rentals = 0, sales = 0, uploaded_by = null, uploaded_at = now()
       where k.month = any (v_months) and (k.rentals <> 0 or k.sales <> 0)
         and not exists (select 1 from public.rental_orders o where o.month = k.month and not o.is_office);
    end if;
    update public.rental_uploads set finished_at = now(), rows_missing = v_missing, rows_removed = v_removed, removal = v_reason where id = p_upload
      returning * into u;
  end if;
  return jsonb_build_object('reason', u.removal, 'missing', u.rows_missing, 'removed', u.rows_removed, 'limit', c_limit,
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'state', x.state, 'paid', x.payment_amount) order by x.ordered_at, x.order_id), '[]'::jsonb)
                from (select (r.ordered_at at time zone 'Asia/Manila')::date as day, r.state, r.payment_amount, r.ordered_at, r.order_id
                        from public.rental_orders_removed r where r.upload_id = p_upload order by r.ordered_at, r.order_id limit 10) x));
end;
$$;
revoke all on function public.rental_orders_sweep(uuid, int) from public, anon, authenticated;
grant execute on function public.rental_orders_sweep(uuid, int) to service_role;

-- What the upload box calls after its last part. Leaders only, and only the Leader who started the upload.
create or replace function public.finish_rental_upload(p_upload uuid, p_total int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  perform public.require(public.is_leader(), 'Only a Leader uploads the rental orders.');
  select uploaded_by into v_owner from public.rental_uploads where id = p_upload;
  perform public.require(v_owner is not null and v_owner = (select auth.uid()), 'The upload could not be read. Choose the file again.');
  return public.rental_orders_sweep(p_upload, p_total);
end;
$$;
revoke all on function public.finish_rental_upload(uuid, int) from public, anon;
grant execute on function public.finish_rental_upload(uuid, int) to authenticated;
