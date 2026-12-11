-- Release 1.0.16: each kiosk's model (owner's request and answers, 11 Dec 2026). Adds only; nothing the live pages read is changed.
-- The model follows from the back office's kiosk list ("Stations" export): the number of slots, and for 12 slots whether the kiosk has a screen.
--   4 slots = iCharge 4 · 6 = iCharge 6 · 8 = 8 Plus · 12 without a screen = iCharge 12 · 12 with a screen = 12 Pro
--   24 slots = 24 Max or 24 Pro Max: the list cannot tell them apart; the owner sends which is which, kept in model_set.

-- ── The back office's kiosk list ────────────────────────────────────────────────────────────────────────────────────
create table public.kiosk_list (
  kiosk_id text primary key check (kiosk_id = upper(btrim(kiosk_id)) and kiosk_id <> ''),
  slots int not null check (slots between 0 and 99),
  has_screen boolean not null,
  model_set text check (model_set is null or btrim(model_set) <> ''),      -- a model given by hand; wins over the rule below
  model text generated always as (coalesce(model_set, case slots when 4 then 'iCharge 4' when 6 then 'iCharge 6' when 8 then '8 Plus'
            when 12 then case when has_screen then '12 Pro' else 'iCharge 12' end end)) stored,
  site text not null default '',                                             -- the back office's name of the place ("Merchant name")
  online boolean,                                                            -- as the list said on the day it was loaded
  listed_at timestamptz not null default now(),
  uploaded_by uuid references public.profiles (id) on delete set null
);
alter table public.kiosk_list enable row level security;
create policy "kiosk_list: client tracker users" on public.kiosk_list for select to authenticated
  using (public.is_active_user() and (public.is_leader() or public.can_use_clients() or public.heads_department('ops')));
grant select on public.kiosk_list to authenticated;
grant all on public.kiosk_list to service_role;

-- Saves the lines of one list (with screens, or without). One answer per line: a line that cannot be read is named and the others are saved.
-- A kiosk already in the list is brought up to date; a model given by hand stays.
create or replace function public.kiosk_list_merge(p_rows jsonb, p_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with src as (
    select case when el ->> 'n' ~ '^\d{1,7}$' then (el ->> 'n')::int else ord::int end as n, ord,
           upper(btrim(coalesce(el ->> 'sn', ''))) as sn, btrim(coalesce(el ->> 'slots', '')) as slots_t, btrim(coalesce(el ->> 'screen', '')) as screen_t,
           left(btrim(coalesce(el ->> 'site', '')), 200) as site,
           case lower(btrim(coalesce(el ->> 'status', ''))) when 'online' then true when 'offline' then false end as online
      from jsonb_array_elements(p_rows) with ordinality as e(el, ord)),
  chk as (
    select s.*, case when s.sn = '' or length(s.sn) > 40 then 'no_kiosk' when s.slots_t !~ '^\d{1,2}$' then 'bad_slots' when s.screen_t not in ('0', '1') then 'bad_type'
                     when row_number() over (partition by s.sn order by s.ord) > 1 then 'twice' end as reason
      from src s),
  good as (
    select c.n, c.sn, case when c.slots_t ~ '^\d{1,2}$' then c.slots_t::int end as slots, c.screen_t = '1' as has_screen, c.site, c.online,
           k.kiosk_id is not null as was,
           k.kiosk_id is not null and (k.slots, k.has_screen, k.site, k.online) is distinct from
             (case when c.slots_t ~ '^\d{1,2}$' then c.slots_t::int end, c.screen_t = '1', c.site, c.online) as changed
      from chk c left join public.kiosk_list k on k.kiosk_id = c.sn
     where c.reason is null),
  up as (
    insert into public.kiosk_list as k (kiosk_id, slots, has_screen, site, online, listed_at, uploaded_by)
    select g.sn, g.slots, g.has_screen, g.site, g.online, now(), p_by from good g
    on conflict (kiosk_id) do update set slots = excluded.slots, has_screen = excluded.has_screen, site = excluded.site, online = excluded.online,
                                         listed_at = excluded.listed_at, uploaded_by = excluded.uploaded_by
    returning 1)
  select jsonb_build_object('read', (select count(*) from chk), 'saved', (select count(*) from up),
           'new', (select count(*) from good where not was), 'updated', (select count(*) from good where changed),
           'bad', coalesce((select jsonb_agg(jsonb_build_object('n', n, 'reason', reason) order by ord) from chk where reason is not null), '[]'::jsonb))
    into v;
  return v;
end;
$$;
revoke all on function public.kiosk_list_merge(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.kiosk_list_merge(jsonb, uuid) to service_role;

-- The upload on Dashboard > Business figures. Leaders only, like everything of the Dashboard.
create or replace function public.upload_kiosk_list(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.require(public.is_leader(), 'Only a Leader uploads the kiosk list.');
  perform public.require(jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) between 1 and 2000, 'The upload could not be read. Choose the file again.');
  return public.kiosk_list_merge(p_rows, (select auth.uid()));
end;
$$;
revoke all on function public.upload_kiosk_list(jsonb) from public, anon;
grant execute on function public.upload_kiosk_list(jsonb) to authenticated;

-- Every kiosk the app knows (from the rental orders, from the back office's list, or both) with its model. Leaders only.
create or replace function public.kiosk_models()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select jsonb_build_object(
    'listed', (select count(*) from public.kiosk_list),
    'listed_at', (select max(listed_at) from public.kiosk_list),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('sn', a.sn, 'name', a.name, 'slots', a.slots, 'screen', a.screen, 'model', a.model, 'online', a.online,
                        'last_day', a.last_day, 'quiet', a.quiet) order by a.name = '', a.name, a.sn)
      from (select coalesce(k.kiosk_id, l.kiosk_id) as sn, coalesce(nullif(k.name, ''), l.site, '') as name, l.slots, l.has_screen as screen, l.model, l.online,
                   k.last_day, exists (select 1 from public.rental_quiet() q where upper(q.sn) = k.kiosk_id) as quiet
              from public.rental_kiosks k full join public.kiosk_list l on l.kiosk_id = k.kiosk_id) a), '[]'::jsonb))
    into r;
  return r;
end;
$$;
revoke all on function public.kiosk_models() from public, anon;
grant execute on function public.kiosk_models() to authenticated;

-- ── The Rentals page: each quiet kiosk also carries its model, slots and screen ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.rental_figures(p_month date DEFAULT NULL::date, p_year integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
declare v_first date; v_last date; v_last_at timestamptz; v_year boolean; p0 date; p1 date; q0 date; d0 date; d1 date; e0 date; e1 date; r jsonb;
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
  qk as (select q.*, m.id as manager_id, m.name as manager,
                tk.id as task_id, tk.ref as task_ref, tk.status::text as task_status, tk.due_at as task_due, tk.completed_at as task_done_at,
                tk.completion_note as task_note, tp.name as task_to, kl.model, kl.slots, kl.has_screen as screen
           from public.rental_quiet() q
           left join public.kiosk_list kl on kl.kiosk_id = upper(q.sn)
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
    'quiet', (select jsonb_build_object('n', count(*), 'since', v_last - 29, 'sales_before', coalesce(sum(before_sales), 0),
        'with_task', count(*) filter (where task_id is not null and task_status <> 'done'), 'checked', count(*) filter (where task_status = 'done'),
        'no_manager', count(*) filter (where manager_id is null and (task_id is null or task_status = 'done')),
        'list', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'last_day', last_day) order by before desc, sn) filter (where rk <= 10), '[]'::jsonb),
        'all', coalesce(jsonb_agg(jsonb_build_object('sn', sn, 'name', name, 'before', before, 'before_sales', before_sales, 'last_day', last_day,
                 'manager_id', manager_id, 'manager', manager,
                 'task_id', task_id, 'task_ref', task_ref, 'task_status', task_status, 'task_due', task_due, 'task_done_at', task_done_at,
                 'task_note', task_note, 'task_to', task_to, 'model', model, 'slots', slots, 'screen', screen) order by before_sales desc, before desc, sn), '[]'::jsonb))
        from (select qk.*, row_number() over (order by before desc, sn) as rk from qk) q)
  ) into r;
  return r;
end;
$fn$;
revoke all on function public.rental_figures(date, int) from public, anon;
grant execute on function public.rental_figures(date, int) to authenticated;
