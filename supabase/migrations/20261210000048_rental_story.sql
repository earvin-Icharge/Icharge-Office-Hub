-- Version 1.0.12 (owner's request, 10 Dec 2026): the rental orders tell a story and feed the work that follows from them.
--   1. Orders waiting for payment: a follow-up list for Leaders only (owner's choice), with a mark per order.
--   2. Kiosks gone quiet: a Leader sends them to the department that owns kiosk issues, one by one or the 10 biggest (owner's choice).
--   3. Kiosk usage by month, which the venue payouts read, is filled from the orders: sales = the paid amount (owner's choice).
--   4. Monthly targets for rentals and sales.
--   5. The figures can be asked for a whole year as well as for one month.

-- ── Kiosks known from the orders, and their usage by month ──────────────────────────────────────────────────────────
-- One line per kiosk serial number with its latest name, so a client's kiosks can be picked from a list instead of typed.
create table public.rental_kiosks (
  kiosk_id text primary key,
  name text not null default '',
  first_day date not null,
  last_day date not null
);
alter table public.rental_kiosks enable row level security;
create policy "rental_kiosks: client tracker users" on public.rental_kiosks for select to authenticated
  using (public.is_active_user() and (public.is_leader() or public.can_use_clients() or public.heads_department('ops')));
grant select on public.rental_kiosks to authenticated;
grant all on public.rental_kiosks to service_role;

-- Brings the kiosk list and the usage by month up to date from the orders (all months, or only the months named).
-- Office kiosks are tests and are left out. A known kiosk with no order in a month gets a line with 0, so "zero usage" can be told from "no data".
create or replace function public.rental_usage_refresh(p_months date[] default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.rental_kiosks as k (kiosk_id, name, first_day, last_day)
  select upper(rent_sn), coalesce((array_agg(rent_site order by ordered_at desc) filter (where rent_site <> ''))[1], ''), min(day), max(day)
    from public.rental_orders where not is_office group by 1
  on conflict (kiosk_id) do update set name = excluded.name, first_day = excluded.first_day, last_day = excluded.last_day
    where (k.name, k.first_day, k.last_day) is distinct from (excluded.name, excluded.first_day, excluded.last_day);

  insert into public.kiosk_usage_monthly as u (kiosk_id, month, rentals, sales, uploaded_by, uploaded_at)
  select k.kiosk_id, m.month, coalesce(x.rentals, 0), coalesce(x.sales, 0), null, now()
    from (select distinct month from public.rental_orders where not is_office and (p_months is null or month = any (p_months))) m
    join public.rental_kiosks k on date_trunc('month', k.first_day)::date <= m.month
    left join (select upper(rent_sn) as kiosk_id, month, count(*)::int as rentals, sum(payment_amount) as sales
                 from public.rental_orders where not is_office and (p_months is null or month = any (p_months)) group by 1, 2) x
      on x.kiosk_id = k.kiosk_id and x.month = m.month
  on conflict (kiosk_id, month) do update set rentals = excluded.rentals, sales = excluded.sales, uploaded_by = null, uploaded_at = now()
    where (u.rentals, u.sales) is distinct from (excluded.rentals, excluded.sales);
end;
$$;
revoke all on function public.rental_usage_refresh(date[]) from public, anon, authenticated;
grant execute on function public.rental_usage_refresh(date[]) to service_role;

-- Every upload brings the usage of the months it touched up to date.
create or replace function public.upload_rental_orders(p_upload uuid, p_file text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v jsonb;
begin
  perform public.require(public.is_leader(), 'Only a Leader uploads the rental orders.');
  perform public.require(p_upload is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) between 1 and 2000, 'The upload could not be read. Choose the file again.');
  insert into public.rental_uploads (id, file_name, uploaded_by) values (p_upload, nullif(left(trim(coalesce(p_file, '')), 200), ''), (select auth.uid()))
    on conflict (id) do nothing;
  select uploaded_by into v_owner from public.rental_uploads where id = p_upload;
  perform public.require(v_owner = (select auth.uid()), 'The upload could not be read. Choose the file again.');
  v := public.rental_orders_merge(p_upload, p_rows);
  perform public.rental_usage_refresh((select array_agg(distinct o.month) from public.rental_orders o
    where o.order_id in (select nullif(trim(x ->> 'id'), '') from jsonb_array_elements(p_rows) x)));
  return v;
end;
$$;

-- The usage page's month totals, worked out in the database (the table is far longer than one page of lines).
create or replace function public.kiosk_usage_months()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require(public.is_active_user() and (public.is_leader() or public.has_finance() or public.heads_department('ops')), 'Not allowed.');
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.month desc), '[]'::jsonb) from (
    select month, count(*) filter (where rentals > 0) as kiosks, sum(rentals) as rentals, sum(sales) as sales
      from public.kiosk_usage_monthly group by month order by month desc limit 12) x);
end;
$$;
revoke all on function public.kiosk_usage_months() from public, anon;
grant execute on function public.kiosk_usage_months() to authenticated;

-- ── Monthly targets ─────────────────────────────────────────────────────────────────────────────────────────────────
create table public.rental_targets (
  month date primary key check (extract(day from month) = 1),
  rentals int check (rentals > 0),
  sales numeric(14, 2) check (sales > 0),
  set_by uuid references public.profiles (id),
  set_at timestamptz not null default now(),
  check (rentals is not null or sales is not null)
);
create trigger rental_targets_audit after insert or update or delete on public.rental_targets for each row execute function public.audit_row();
alter table public.rental_targets enable row level security;
create policy "rental_targets: leaders" on public.rental_targets for select to authenticated using (public.is_leader());
grant select on public.rental_targets to authenticated;
grant all on public.rental_targets to service_role;

-- A Leader sets (or, with both left empty, clears) the target of a month.
create or replace function public.set_rental_target(p_month date, p_rentals int, p_sales numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare m date := date_trunc('month', p_month)::date;
begin
  perform public.require(public.is_leader(), 'Only a Leader sets the targets.');
  perform public.require(p_month is not null, 'Choose the month.');
  perform public.require(coalesce(p_rentals, 1) > 0 and coalesce(p_sales, 1) > 0, 'A target is a number above 0.');
  if p_rentals is null and p_sales is null then
    delete from public.rental_targets where month = m;
  else
    insert into public.rental_targets (month, rentals, sales, set_by) values (m, p_rentals, p_sales, (select auth.uid()))
    on conflict (month) do update set rentals = excluded.rentals, sales = excluded.sales, set_by = excluded.set_by, set_at = now();
  end if;
end;
$$;
revoke all on function public.set_rental_target(date, int, numeric) from public, anon;
grant execute on function public.set_rental_target(date, int, numeric) to authenticated;

-- ── Orders waiting for payment: the follow-up list (Leaders only) ───────────────────────────────────────────────────
create table public.rental_followups (
  order_id text primary key references public.rental_orders (order_id) on delete cascade,
  status text not null check (status in ('contacted', 'promised', 'no_answer', 'stopped')),
  note text,
  by_id uuid references public.profiles (id),
  at timestamptz not null default now()
);
create trigger rental_followups_audit after insert or update or delete on public.rental_followups for each row execute function public.audit_row();
alter table public.rental_followups enable row level security;
create policy "rental_followups: leaders" on public.rental_followups for select to authenticated using (public.is_leader());
grant select on public.rental_followups to authenticated;
grant all on public.rental_followups to service_role;

-- A Leader marks what happened with an unpaid order; an empty mark takes it back to "not followed up yet".
create or replace function public.set_rental_followup(p_order text, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  perform public.require(exists (select 1 from public.rental_orders where order_id = p_order and lower(state) = 'pending payment'), 'This order is not waiting for payment.');
  if coalesce(p_status, '') = '' then
    delete from public.rental_followups where order_id = p_order;
  else
    perform public.require(p_status in ('contacted', 'promised', 'no_answer', 'stopped'), 'Choose what happened.');
    insert into public.rental_followups (order_id, status, note, by_id) values (p_order, p_status, nullif(left(trim(coalesce(p_note, '')), 500), ''), (select auth.uid()))
    on conflict (order_id) do update set status = excluded.status, note = excluded.note, by_id = excluded.by_id, at = now();
  end if;
end;
$$;
revoke all on function public.set_rental_followup(text, text, text) from public, anon;
grant execute on function public.set_rental_followup(text, text, text) to authenticated;

-- The list itself: unpaid orders (office kiosks left out), newest first. p_age: '' all, 'd30' last 30 days of the orders, 'd90' 31 to 90 days, 'older'.
-- p_show: '' all, 'todo' no mark yet, or one of the marks.
create or replace function public.rental_unpaid(p_age text default '', p_show text default '', p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_last date;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select max(day) into v_last from public.rental_orders;
  return (
    with u as (
      select o.order_id, o.ordered_at, o.day, o.user_id, o.rent_site, o.rent_sn, o.power_bank_id, o.order_amount, o.duration_seconds,
             f.status, f.note, f.at as marked_at, p.name as marked_by,
             case when o.day > v_last - 30 then 'd30' when o.day > v_last - 90 then 'd90' else 'older' end as age
        from public.rental_orders o
        left join public.rental_followups f using (order_id)
        left join public.profiles p on p.id = f.by_id
       where not o.is_office and lower(o.state) = 'pending payment'),
    w as (select * from u where (coalesce(p_age, '') = '' or age = p_age)
            and (coalesce(p_show, '') = '' or (p_show = 'todo' and status is null) or status = p_show))
    select jsonb_build_object(
      'last_day', v_last,
      'all', (select jsonb_build_object('n', count(*), 'amount', coalesce(sum(order_amount), 0)) from u),
      'ages', (select coalesce(jsonb_object_agg(age, jsonb_build_object('n', n, 'amount', amount)), '{}'::jsonb) from (select age, count(*) as n, sum(order_amount) as amount from u group by age) a),
      'marks', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(status, 'todo') as k, count(*) as n from u group by 1) s),
      'n', (select count(*) from w), 'amount', (select coalesce(sum(order_amount), 0) from w),
      'rows', (select coalesce(jsonb_agg(to_jsonb(x) order by x.ordered_at desc, x.order_id), '[]'::jsonb)
                 from (select * from w order by ordered_at desc, order_id limit greatest(1, least(coalesce(p_limit, 50), 5000)) offset greatest(0, coalesce(p_offset, 0))) x)));
end;
$$;
revoke all on function public.rental_unpaid(text, text, int, int) from public, anon;
grant execute on function public.rental_unpaid(text, text, int, int) to authenticated;

-- ── Kiosks gone quiet → an issue for the department that owns kiosk issues ──────────────────────────────────────────
-- Which issue type a quiet kiosk is reported under (one type at most).
alter table public.issue_types add column for_quiet_kiosks boolean not null default false;
create unique index issue_types_one_quiet on public.issue_types (for_quiet_kiosks) where for_quiet_kiosks;
update public.issue_types set for_quiet_kiosks = true
 where id = (select id from public.issue_types where business = 'icharge' and active and not is_finance and name ilike 'Kiosk offline%' order by created_at limit 1);

-- Quiet = no rental in the last 30 days of the orders, but rentals in the 60 days before (same rule as version 1.0.11).
create or replace function public.rental_quiet()
returns table (sn text, name text, before int, before_sales numeric, last_day date)
language sql stable security definer set search_path = '' as $$
  select o.rent_sn, coalesce((array_agg(o.rent_site order by o.ordered_at desc) filter (where o.rent_site <> ''))[1], ''),
         count(*)::int, coalesce(sum(o.payment_amount), 0), max(o.day)
    from public.rental_orders o, (select max(day) as d from public.rental_orders) l
   where not o.is_office and o.day > l.d - 90
   group by o.rent_sn, l.d having max(o.day) <= l.d - 30;
$$;
revoke all on function public.rental_quiet() from public, anon, authenticated;
grant execute on function public.rental_quiet() to service_role;

-- A Leader sends one quiet kiosk to the owning department as an issue. A kiosk that already has an open issue of that type is not sent twice.
create or replace function public.send_quiet_kiosk(p_sn text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q record; v_type uuid; v_id uuid; v_open record;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select * into q from public.rental_quiet() x where x.sn = p_sn;
  perform public.require(found, 'This kiosk is not on the quiet list any more.');
  select id into v_type from public.issue_types where for_quiet_kiosks and active;
  perform public.require(v_type is not null, 'No active issue type is set for quiet kiosks.');
  select i.id, i.ref into v_open from public.issues i
   where i.kiosk_id = upper(p_sn) and i.type_id = v_type and i.deleted_at is null and i.status not in ('resolved', 'closed') order by i.created_at desc limit 1;
  if found then return jsonb_build_object('id', v_open.id, 'ref', v_open.ref, 'existing', true); end if;
  v_id := public.report_issue(jsonb_build_object(
    'type_id', v_type, 'kiosk_id', p_sn, 'location', nullif(q.name, ''), 'severity', 'medium', 'source', 'staff',
    'title', 'No rentals since ' || to_char(q.last_day, 'FMDD Mon YYYY') || ': ' || coalesce(nullif(q.name, ''), p_sn),
    'notes', 'Last rental: ' || to_char(q.last_day, 'FMDD Mon YYYY') || '. In the 60 days before going quiet: ' || q.before || ' rentals, PHP ' || to_char(q.before_sales, 'FM999,999,990.00') || ' paid. Sent from the Rentals page.'));
  return jsonb_build_object('id', v_id, 'ref', (select ref from public.issues where id = v_id), 'existing', false);
end;
$$;
revoke all on function public.send_quiet_kiosk(text) from public, anon;
grant execute on function public.send_quiet_kiosk(text) to authenticated;

-- The quiet kiosks that earned the most before, up to p_n of them, skipping the ones already sent. Returns how many issues were made.
create or replace function public.send_quiet_kiosks_top(p_n int default 10)
returns int language plpgsql security definer set search_path = '' as $$
declare k record; n int := 0; v_type uuid;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select id into v_type from public.issue_types where for_quiet_kiosks and active;
  for k in select q.sn from public.rental_quiet() q
            where not exists (select 1 from public.issues i where i.kiosk_id = upper(q.sn) and i.type_id = v_type and i.deleted_at is null and i.status not in ('resolved', 'closed'))
            order by q.before_sales desc, q.before desc, q.sn limit greatest(1, least(coalesce(p_n, 10), 10)) loop
    perform public.send_quiet_kiosk(k.sn);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.send_quiet_kiosks_top(int) from public, anon;
grant execute on function public.send_quiet_kiosks_top(int) to authenticated;

-- ── The figures: one month, or a whole year ─────────────────────────────────────────────────────────────────────────
-- Everything the Dashboard and the Rentals page show. p_month: that month; p_year (with no month): that whole year; neither: the latest month.
-- "cur" is the period shown, "prev" the month or year before it. Things to act on (unpaid, quiet) are always as of the end of the orders.
drop function public.rental_figures(date);
create or replace function public.rental_figures(p_month date default null, p_year int default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_first date; v_last date; v_last_at timestamptz; v_year boolean; p0 date; p1 date; q0 date; d0 date; d1 date; e0 date; e1 date; v_type uuid; r jsonb;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select min(day), max(day), max(ordered_at) into v_first, v_last, v_last_at from public.rental_orders;
  if v_last is null then return jsonb_build_object('has_data', false); end if;
  v_year := p_month is null and p_year is not null;
  if v_year then
    p0 := make_date(least(greatest(p_year, extract(year from v_first)::int), extract(year from v_last)::int), 1, 1);
    p1 := (p0 + interval '1 year')::date;  q0 := (p0 - interval '1 year')::date;
  else
    p0 := least(greatest(date_trunc('month', coalesce(p_month, v_last))::date, date_trunc('month', v_first)::date), date_trunc('month', v_last)::date);
    p1 := (p0 + interval '1 month')::date;  q0 := (p0 - interval '1 month')::date;
  end if;
  d0 := greatest(p0, v_first);  d1 := least(p1 - 1, v_last);        -- the days of the period the orders cover
  e0 := greatest(q0, v_first);  e1 := p0 - 1;                       -- the same for the period before (none when e0 > e1)
  select id into v_type from public.issue_types where for_quiet_kiosks and active;
  with o as (select * from public.rental_orders where not is_office),
  f as (select user_id, min(day) as first_day from o group by user_id),
  nm as (select distinct on (rent_sn) rent_sn, rent_site as name from o where rent_site <> '' order by rent_sn, ordered_at desc),
  mo as (select o.month, count(*) as rentals, sum(o.payment_amount) as sales, count(*) filter (where o.payment_amount > 0) as paid,
           count(distinct o.user_id) as customers, count(distinct o.user_id) filter (where f.first_day < o.month) as came_back,
           count(distinct o.rent_sn) as kiosks,
           count(*) filter (where lower(o.state) = 'pending payment') as unpaid_n,
           coalesce(sum(o.order_amount) filter (where lower(o.state) = 'pending payment'), 0) as unpaid_amount
      from o join f using (user_id) group by o.month),
  s as (select * from o where day between d0 and d1),
  pv as (select * from o where day between e0 and e1),
  ks as (select rent_sn, count(*) as rentals, sum(payment_amount) as sales from s group by rent_sn),
  kp as (select rent_sn, count(*) as rentals, sum(payment_amount) as sales from pv group by rent_sn),
  -- What each kiosk gained or lost against the period before, at the same number of days: (now a day − before a day) × days now.
  mv as (select coalesce(ks.rent_sn, kp.rent_sn) as sn, coalesce(ks.sales, 0) as now_sales, coalesce(kp.sales, 0) as before_sales,
           coalesce(ks.rentals, 0) as now_rentals, coalesce(kp.rentals, 0) as before_rentals,
           round(coalesce(ks.sales, 0) - coalesce(kp.sales, 0) * (d1 - d0 + 1) / (e1 - e0 + 1), 2) as diff
      from ks full join kp on kp.rent_sn = ks.rent_sn where e1 >= e0),
  ck as (select k.kiosk_id, c.id, c.name from public.client_kiosks k join public.clients c on c.id = k.client_id and c.deleted_at is null),
  qk as (select q.*, i.id as issue_id, i.ref as issue_ref from public.rental_quiet() q
           left join lateral (select i.id, i.ref from public.issues i where i.kiosk_id = upper(q.sn) and i.type_id = v_type and i.deleted_at is null
                                and i.status not in ('resolved', 'closed') order by i.created_at desc limit 1) i on true)
  select jsonb_build_object(
    'has_data', true, 'first_day', v_first, 'last_day', v_last, 'last_at', v_last_at, 'month', p0, 'from_day', d0, 'to_day', d1,
    'period', case when v_year then 'year' else 'month' end, 'year', extract(year from p0)::int,
    'cur', (select jsonb_build_object('rentals', count(*), 'sales', coalesce(sum(payment_amount), 0), 'paid', count(*) filter (where payment_amount > 0),
        'customers', count(distinct s.user_id), 'returning', count(distinct s.user_id) filter (where f.first_day < d0), 'kiosks', count(distinct rent_sn),
        'unpaid_n', count(*) filter (where lower(state) = 'pending payment'),
        'unpaid_amount', coalesce(sum(order_amount) filter (where lower(state) = 'pending payment'), 0), 'days', d1 - d0 + 1) from s join f using (user_id)),
    'prev', case when e1 >= e0 then (select jsonb_build_object('rentals', count(*), 'sales', coalesce(sum(payment_amount), 0), 'customers', count(distinct user_id),
        'kiosks', count(distinct rent_sn), 'days', e1 - e0 + 1, 'from_day', e0, 'to_day', e1) from pv) end,
    'months', (select jsonb_agg(jsonb_build_object('month', month, 'rentals', rentals, 'sales', sales, 'paid', paid, 'customers', customers, 'returning', came_back,
        'kiosks', kiosks, 'unpaid_n', unpaid_n, 'unpaid_amount', unpaid_amount,
        'days', least((month + interval '1 month')::date - 1, v_last) - greatest(month, v_first) + 1) order by month) from mo),
    'target', (select jsonb_build_object('rentals', sum(rentals), 'sales', sum(sales), 'months', count(*)) from public.rental_targets where month >= p0 and month < p1),
    'renting_now', (select count(*) from o where lower(state) = 'renting'),
    'office', (select count(*) from public.rental_orders where is_office and day between d0 and d1),
    'no_name', (select count(*) from s where rent_site = ''),
    'free', (select count(*) from s where lower(state) = 'completed' and payment_amount = 0),
    'source', (select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (select coalesce(source, '') as k, count(*) as n from s group by 1) x),
    'returned', (select count(*) from s where return_sn is not null),
    'returned_elsewhere', (select count(*) from s where return_sn is not null and return_sn <> rent_sn),
    'median_minutes', (select round((percentile_cont(0.5) within group (order by duration_seconds) / 60)::numeric) from s where lower(state) <> 'renting'),
    'money', (select jsonb_build_object('dividend', coalesce(sum(dividend), 0), 'platform', coalesce(sum(platform_profit), 0),
        'branch', coalesce(sum(branch_share), 0), 'agent', coalesce(sum(agent_share), 0) + coalesce(sum(agent_share_2), 0)) from s),
    'days', (select jsonb_agg(jsonb_build_object('day', g.d::date, 'rentals', coalesce(x.n, 0), 'sales', coalesce(x.sales, 0)) order by g.d)
        from generate_series(d0::timestamp, d1::timestamp, interval '1 day') g(d)
        left join (select day, count(*) as n, sum(payment_amount) as sales from s group by day) x on x.day = g.d::date),
    'hours', (select jsonb_agg(coalesce(x.n, 0) order by h) from generate_series(0, 23) h
        left join (select extract(hour from ordered_at at time zone 'Asia/Manila')::int as hh, count(*) as n from s group by 1) x on x.hh = h),
    'weekdays', (select jsonb_agg(jsonb_build_object('dow', w.dow, 'days', w.days, 'rentals', coalesce(x.n, 0)) order by w.dow)
        from (select extract(isodow from g.d)::int as dow, count(*) as days from generate_series(d0::timestamp, d1::timestamp, interval '1 day') g(d) group by 1) w
        left join (select extract(isodow from day)::int as dow, count(*) as n from s group by 1) x on x.dow = w.dow),
    'durations', (select jsonb_build_object(
        'under_1h', count(*) filter (where duration_seconds < 3600), 'h1_3', count(*) filter (where duration_seconds >= 3600 and duration_seconds < 10800),
        'h3_6', count(*) filter (where duration_seconds >= 10800 and duration_seconds < 21600), 'h6_24', count(*) filter (where duration_seconds >= 21600 and duration_seconds < 86400),
        'over_24h', count(*) filter (where duration_seconds >= 86400)) from s where lower(state) <> 'renting'),
    'kiosks', (select coalesce(jsonb_agg(to_jsonb(k) order by k.sales desc, k.rentals desc, k.sn), '[]'::jsonb) from (
        select ks.rent_sn as sn, coalesce(nm.name, '') as name, ks.rentals, ks.sales
          from ks left join nm using (rent_sn) order by ks.sales desc, ks.rentals desc, ks.rent_sn limit 10) k),
    'kiosks_90', (select count(distinct rent_sn) from o where day > v_last - 90),
    'movers', jsonb_build_object(
        'down', (select coalesce(jsonb_agg(to_jsonb(x) order by x.diff, x.sn), '[]'::jsonb) from (
            select mv.sn, coalesce(nm.name, '') as name, mv.now_sales, mv.before_sales, mv.now_rentals, mv.before_rentals, mv.diff
              from mv left join nm on nm.rent_sn = mv.sn where mv.diff < 0 order by mv.diff, mv.sn limit 5) x),
        'up', (select coalesce(jsonb_agg(to_jsonb(x) order by x.diff desc, x.sn), '[]'::jsonb) from (
            select mv.sn, coalesce(nm.name, '') as name, mv.now_sales, mv.before_sales, mv.now_rentals, mv.before_rentals, mv.diff
              from mv left join nm on nm.rent_sn = mv.sn where mv.diff > 0 order by mv.diff desc, mv.sn limit 5) x),
        'down_n', (select count(*) from mv where diff < 0), 'up_n', (select count(*) from mv where diff > 0)),
    'staff', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sales desc, t.rentals desc, t.name), '[]'::jsonb) from (
        select mode() within group (order by case when public.rental_staff_key(staff) = 'icharge' then 'iCharge'
                 else trim(regexp_replace(regexp_replace(staff, '\s*[/-]\s*icharge\s*$', '', 'i'), '^\s*/\s*', '')) end) as name,
               count(*) as rentals, sum(payment_amount) as sales, count(distinct rent_sn) as kiosks
          from s group by public.rental_staff_key(staff)) t),
    'clients', jsonb_build_object(
        'top', (select coalesce(jsonb_agg(to_jsonb(x) order by x.sales desc, x.name), '[]'::jsonb) from (
            select ck.id, ck.name, count(distinct ks.rent_sn) as kiosks, sum(ks.rentals) as rentals, sum(ks.sales) as sales
              from ks join ck on ck.kiosk_id = upper(ks.rent_sn) group by ck.id, ck.name order by sum(ks.sales) desc, ck.name limit 10) x),
        'unlinked', (select jsonb_build_object('kiosks', count(*), 'sales', coalesce(sum(ks.sales), 0)) from ks where not exists (select 1 from ck where ck.kiosk_id = upper(ks.rent_sn))),
        'linked', (select count(*) from ks where exists (select 1 from ck where ck.kiosk_id = upper(ks.rent_sn)))),
    -- Waiting for payment, all of it, by how long ago the rental was (counted back from the last day of the orders).
    'unpaid_all', (select jsonb_build_object('n', count(*), 'amount', coalesce(sum(order_amount), 0),
        'd30', jsonb_build_object('n', count(*) filter (where day > v_last - 30), 'amount', coalesce(sum(order_amount) filter (where day > v_last - 30), 0)),
        'd90', jsonb_build_object('n', count(*) filter (where day <= v_last - 30 and day > v_last - 90), 'amount', coalesce(sum(order_amount) filter (where day <= v_last - 30 and day > v_last - 90), 0)),
        'older', jsonb_build_object('n', count(*) filter (where day <= v_last - 90), 'amount', coalesce(sum(order_amount) filter (where day <= v_last - 90), 0)),
        'marked', count(fu.order_id)) from o left join public.rental_followups fu using (order_id) where lower(o.state) = 'pending payment'),
    -- Orders that were followed up and have been paid since.
    'collected', (select jsonb_build_object('n', count(*), 'amount', coalesce(sum(o.payment_amount), 0))
        from public.rental_followups fu join o using (order_id) where lower(o.state) = 'completed' and o.payment_amount > 0),
    -- Kiosks that went quiet: no rental in the last 30 days of the orders, but rentals in the 60 days before.
    'quiet', (select jsonb_build_object('n', count(*), 'since', v_last - 29, 'sales_before', coalesce(sum(before_sales), 0), 'sent', count(issue_id),
        'dept', (select d.name from public.departments d join public.issue_types t on t.department_id = d.id where t.for_quiet_kiosks and t.active),
        'list', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'last_day', last_day) order by before desc, sn) filter (where rk <= 10), '[]'::jsonb),
        'all', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'before_sales', before_sales, 'last_day', last_day,
                 'issue_id', issue_id, 'issue_ref', issue_ref) order by before_sales desc, before desc, sn), '[]'::jsonb))
        from (select qk.*, row_number() over (order by before desc, sn) as rk from qk) q)
  ) into r;
  return r;
end;
$$;
revoke all on function public.rental_figures(date, int) from public, anon;
grant execute on function public.rental_figures(date, int) to authenticated;

-- Fill the kiosk list and the usage by month from the orders that are already here.
select public.rental_usage_refresh();
