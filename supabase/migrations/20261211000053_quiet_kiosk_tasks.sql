-- Release 1.0.15, step 1 of 2 (this file only ADDS; the old way stays until the new pages are live, see LESSONS L-027).
-- Owner's request and decisions, 11 Dec 2026:
--   A kiosk gone quiet is sent to its account manager, who investigates. In the app the account manager is the owner of the
--   iCharge client the kiosk belongs to (Clients page). It is sent as a TASK (one owner, one due date, a result note when done),
--   due at the end of the 3rd working day after the day it is sent. A kiosk with no account manager: the Leader picks the person.
--   Nothing is sent by itself; a kiosk with an open task of this kind is not sent twice.

-- The kiosk (serial number, in capitals) a task asks to check for having gone quiet. Set by quiet_kiosk_check() only.
alter table public.tasks add column quiet_kiosk text;
create index tasks_quiet_kiosk on public.tasks (quiet_kiosk) where quiet_kiosk is not null;

-- The day that is p_n working days after p_day (company working days and holidays from Settings; p_day itself is not counted).
create or replace function public.add_working_days(p_day date, p_n int)
returns date language plpgsql stable security definer set search_path = '' as $$
declare d date := p_day; n int := 0; tries int := 0;
begin
  while n < greatest(coalesce(p_n, 0), 0) loop
    d := d + 1;  tries := tries + 1;
    perform public.require(tries <= 400, 'No working days are set in Settings.');
    if public.is_working_day(d) then n := n + 1; end if;
  end loop;
  return d;
end;
$$;
revoke all on function public.add_working_days(date, int) from public, anon, authenticated;
grant execute on function public.add_working_days(date, int) to service_role;

-- The account manager of a kiosk: the owner of the iCharge client it belongs to (not ended, not in the trash), if that person is active.
-- A kiosk on more than one such client: the client in an active state first, then the newest.
create or replace function public.kiosk_manager(p_sn text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.owner_id
    from public.client_kiosks k
    join public.clients c on c.id = k.client_id and c.deleted_at is null and c.business = 'icharge' and c.status <> 'ended'
    join public.profiles p on p.id = c.owner_id and p.active
   where k.kiosk_id = upper(p_sn)
   order by (c.status in ('active', 'renewal_talks', 'renewed')) desc, c.created_at desc, c.id
   limit 1;
$$;
revoke all on function public.kiosk_manager(text) from public, anon, authenticated;
grant execute on function public.kiosk_manager(text) to service_role;

-- A Leader sends one quiet kiosk to its account manager as a task. p_to is the person the Leader picked; it is used only when the
-- kiosk has no account manager. A kiosk with an open task of this kind is not sent twice.
create or replace function public.quiet_kiosk_check(p_sn text, p_to uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q record; v_open record; v_mgr uuid; v_owner uuid; v_due timestamptz; v_id uuid; v_what text;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select * into q from public.rental_quiet() x where x.sn = p_sn;
  perform public.require(found, 'This kiosk is not on the quiet list any more.');
  select t.id, t.ref, t.due_at, p.name into v_open from public.tasks t join public.profiles p on p.id = t.owner_id
   where t.quiet_kiosk = upper(p_sn) and t.deleted_at is null and t.status not in ('done', 'cancelled') order by t.created_at desc limit 1;
  if found then return jsonb_build_object('id', v_open.id, 'ref', v_open.ref, 'to', v_open.name, 'due', v_open.due_at, 'existing', true); end if;
  v_mgr := public.kiosk_manager(p_sn);
  v_owner := coalesce(v_mgr, p_to);
  perform public.require(v_owner is not null, 'This kiosk has no account manager yet. Pick the person who should check it.');
  perform public.require(exists (select 1 from public.profiles p where p.id = v_owner and p.active), 'Pick a person who is active.');
  v_due := (public.add_working_days((now() at time zone 'Asia/Manila')::date, 3) + (public.setting('work_end') #>> '{}')::time) at time zone 'Asia/Manila';
  v_what := coalesce(nullif(q.name, ''), 'serial no. ' || p_sn);
  v_id := public.create_task(jsonb_build_object(
    'owner_id', v_owner, 'due_at', v_due, 'business', 'icharge', 'priority', 'normal',
    'title', left('Check quiet kiosk: ' || v_what, 200),
    'description', 'No rental since ' || to_char(q.last_day, 'FMDD Mon YYYY') || ' (serial no. ' || p_sn || '). In the 60 days before: ' || q.before
      || case when q.before = 1 then ' rental' else ' rentals' end || ', PHP ' || to_char(q.before_sales, 'FM999,999,990.00')
      || ' paid. Please find out why: is the kiosk offline, moved or removed? Write what you found in the note when you mark this task done. Sent from the Rentals page.'));
  update public.tasks set quiet_kiosk = upper(p_sn) where id = v_id;
  return jsonb_build_object('id', v_id, 'ref', (select ref from public.tasks where id = v_id), 'to', (select name from public.profiles where id = v_owner),
                            'due', v_due, 'picked', v_mgr is null, 'existing', false);
end;
$$;
revoke all on function public.quiet_kiosk_check(text, uuid) from public, anon;
grant execute on function public.quiet_kiosk_check(text, uuid) to authenticated;

-- The quiet kiosks that earned the most before, up to p_n of them, skipping the ones that already have an open task.
-- A kiosk with no account manager goes to p_to; with no p_to it is left out and counted in "skipped".
create or replace function public.quiet_kiosk_check_top(p_n int default 10, p_to uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; n int := 0; s int := 0;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  perform public.require(p_to is null or exists (select 1 from public.profiles p where p.id = p_to and p.active), 'Pick a person who is active.');
  for k in select q.sn from public.rental_quiet() q
            where not exists (select 1 from public.tasks t where t.quiet_kiosk = upper(q.sn) and t.deleted_at is null and t.status not in ('done', 'cancelled'))
            order by q.before_sales desc, q.before desc, q.sn limit greatest(1, least(coalesce(p_n, 10), 10)) loop
    if p_to is null and public.kiosk_manager(k.sn) is null then
      s := s + 1;
    else
      perform public.quiet_kiosk_check(k.sn, p_to);
      n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('sent', n, 'skipped', s);
end;
$$;
revoke all on function public.quiet_kiosk_check_top(int, uuid) from public, anon;
grant execute on function public.quiet_kiosk_check_top(int, uuid) to authenticated;

-- The figures: each quiet kiosk now also names its account manager and its task. The older keys (issue, department) stay until step 2.
CREATE OR REPLACE FUNCTION public.rental_figures(p_month date DEFAULT NULL::date, p_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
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
  -- Each quiet kiosk with its account manager and its task to check it: the open one, or else the one finished since the kiosk went quiet.
  qk as (select q.*, i.id as issue_id, i.ref as issue_ref, m.id as manager_id, m.name as manager,
                tk.id as task_id, tk.ref as task_ref, tk.status::text as task_status, tk.due_at as task_due, tk.completed_at as task_done_at,
                tk.completion_note as task_note, tp.name as task_to
           from public.rental_quiet() q
           left join lateral (select i.id, i.ref from public.issues i where i.kiosk_id = upper(q.sn) and i.type_id = v_type and i.deleted_at is null
                                and i.status not in ('resolved', 'closed') order by i.created_at desc limit 1) i on true
           left join public.profiles m on m.id = public.kiosk_manager(q.sn)
           left join lateral (select t.* from public.tasks t where t.quiet_kiosk = upper(q.sn) and t.deleted_at is null and t.status <> 'cancelled'
                                and (t.status <> 'done' or (t.created_at at time zone 'Asia/Manila')::date > q.last_day)
                              order by (t.status <> 'done') desc, t.created_at desc limit 1) tk on true
           left join public.profiles tp on tp.id = tk.owner_id)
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
        'with_task', count(*) filter (where task_id is not null and task_status <> 'done'), 'checked', count(*) filter (where task_status = 'done'),
        'no_manager', count(*) filter (where manager_id is null and (task_id is null or task_status = 'done')),
        'dept', (select d.name from public.departments d join public.issue_types t on t.department_id = d.id where t.for_quiet_kiosks and t.active),
        'list', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'last_day', last_day) order by before desc, sn) filter (where rk <= 10), '[]'::jsonb),
        'all', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'before_sales', before_sales, 'last_day', last_day,
                 'issue_id', issue_id, 'issue_ref', issue_ref, 'manager_id', manager_id, 'manager', manager,
                 'task_id', task_id, 'task_ref', task_ref, 'task_status', task_status, 'task_due', task_due, 'task_done_at', task_done_at,
                 'task_note', task_note, 'task_to', task_to) order by before_sales desc, before desc, sn), '[]'::jsonb))
        from (select qk.*, row_number() over (order by before desc, sn) as rk from qk) q)
  ) into r;
  return r;
end;
$fn$;
revoke all on function public.rental_figures(date, int) from public, anon;
grant execute on function public.rental_figures(date, int) to authenticated;
