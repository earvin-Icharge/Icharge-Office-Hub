-- Rental orders from the kiosk back office (owner's request, 10 Dec 2026).
-- A Leader uploads the back office's "rental order" Excel file on Dashboard > Business figures. The orders are kept here and the
-- iCharge figures on the Dashboard are worked out from them (before: three numbers typed by hand each month).
-- Leaders only, like the Dashboard itself (strict rule): the page, the upload, the tables and the figures.
-- Owner decisions (10 Dec 2026): orders rented at the company's own office kiosks are tests and are left out of the figures;
-- "repeat customers" = customers of the month who already rented in an earlier month.

create table public.rental_uploads (
  id uuid primary key,
  file_name text,
  uploaded_by uuid references public.profiles (id),
  started_at timestamptz not null default now(),
  last_part_at timestamptz not null default now(),
  rows_read int not null default 0,
  rows_new int not null default 0,
  rows_updated int not null default 0,
  rows_bad int not null default 0
);
create trigger rental_uploads_audit after insert on public.rental_uploads for each row execute function public.audit_row();

create table public.rental_orders (
  order_id text primary key check (order_id <> ''),
  user_id text not null check (user_id <> ''),          -- the back office's customer number; no name or phone is kept
  source text,
  ordered_at timestamptz not null,
  duration_seconds int not null default 0 check (duration_seconds >= 0),
  rent_site text not null default '',
  rent_sn text not null check (rent_sn <> ''),          -- the kiosk's serial number
  return_site text not null default '',
  return_sn text,
  power_bank_id text,
  staff text,
  order_amount numeric(12, 2) not null default 0,       -- pesos
  payment_amount numeric(12, 2) not null default 0,     -- pesos
  state text not null,                                  -- as the back office names it: Completed, Pending payment, Renting
  dividend numeric(12, 2),
  platform_profit numeric(12, 2),
  agent_share numeric(12, 2),
  agent_share_2 numeric(12, 2),
  branch_share numeric(12, 2),
  currency text not null default 'PHP' check (currency = 'PHP'),
  upload_id uuid references public.rental_uploads (id),
  updated_at timestamptz not null default now(),
  day date generated always as ((ordered_at at time zone 'Asia/Manila')::date) stored,
  month date generated always as (date_trunc('month', ordered_at at time zone 'Asia/Manila')::date) stored,
  is_office boolean generated always as (rent_site ~* '(main office|icharge office)') stored
);
create index rental_orders_month on public.rental_orders (month);
create index rental_orders_user on public.rental_orders (user_id);
create index rental_orders_kiosk_day on public.rental_orders (rent_sn, day);

alter table public.rental_uploads enable row level security;
alter table public.rental_orders enable row level security;
create policy "rental uploads: leaders only" on public.rental_uploads for select to authenticated using (public.is_leader());
create policy "rental orders: leaders only" on public.rental_orders for select to authenticated using (public.is_leader());
revoke all on public.rental_uploads, public.rental_orders from anon, authenticated;
grant select on public.rental_uploads, public.rental_orders to authenticated;
grant all on public.rental_uploads, public.rental_orders to service_role;

-- Readers for the file's text. They answer "nothing" instead of failing, so one bad line never stops the other lines.
create or replace function public.rental_num(t text) returns numeric language sql immutable set search_path = '' as $$
  select case when trim(t) ~ '^-?\d{1,9}(\.\d+)?$' then trim(t)::numeric end;
$$;
create or replace function public.rental_time(t text) returns timestamptz language plpgsql stable set search_path = '' as $$
begin
  if t is null or trim(t) !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$' then return null; end if;
  return trim(t)::timestamp at time zone 'Asia/Manila';     -- the back office writes Philippine time
exception when others then return null;
end;
$$;
-- "Ana/iCharge" and "ana" are the same person as "Ana"; a line with no name, or only the company's, is the company.
create or replace function public.rental_staff_key(t text) returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(lower(trim(regexp_replace(regexp_replace(coalesce(t, ''), '\s*[/-]\s*icharge\s*$', '', 'i'), '^\s*/\s*', ''))), ''), 'icharge');
$$;

-- Keeps one part of a file: new orders are added, known orders are brought up to date. One result per line: a bad line is named with a short
-- reason word that the page puts into the reader's language (no_order_id, bad_date, ...), and the rest is kept.
-- Not for app users directly: only upload_rental_orders (Leaders) and the builder call it.
create or replace function public.rental_orders_merge(p_upload uuid, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_read int; v_new int; v_upd int; v_bad jsonb;
begin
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
  update public.rental_uploads set rows_read = rows_read + v_read, rows_new = rows_new + v_new, rows_updated = rows_updated + v_upd,
      rows_bad = rows_bad + jsonb_array_length(v_bad), last_part_at = now() where id = p_upload;
  return jsonb_build_object('read', v_read, 'new', v_new, 'updated', v_upd, 'bad', v_bad);
end;
$$;
revoke all on function public.rental_orders_merge(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.rental_orders_merge(uuid, jsonb) to service_role;

-- The upload a Leader does from the Business figures page. The page sends a big file in parts of up to 2,000 lines.
create or replace function public.upload_rental_orders(p_upload uuid, p_file text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  perform public.require(public.is_leader(), 'Only a Leader uploads the rental orders.');
  perform public.require(p_upload is not null and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) between 1 and 2000, 'The upload could not be read. Choose the file again.');
  insert into public.rental_uploads (id, file_name, uploaded_by) values (p_upload, nullif(left(trim(coalesce(p_file, '')), 200), ''), (select auth.uid()))
    on conflict (id) do nothing;
  select uploaded_by into v_owner from public.rental_uploads where id = p_upload;
  perform public.require(v_owner = (select auth.uid()), 'The upload could not be read. Choose the file again.');
  return public.rental_orders_merge(p_upload, p_rows);
end;
$$;
revoke all on function public.upload_rental_orders(uuid, text, jsonb) from public, anon;
grant execute on function public.upload_rental_orders(uuid, text, jsonb) to authenticated;

-- Everything the Dashboard and the Rentals page show, for one month (default: the latest month in the orders). Leaders only.
-- Orders rented at the company's own office kiosks are left out of every figure and counted in one line of their own.
create or replace function public.rental_figures(p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_first date; v_last date; v_last_at timestamptz; m0 date; m1 date; d0 date; d1 date; r jsonb;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
  select min(day), max(day), max(ordered_at) into v_first, v_last, v_last_at from public.rental_orders;
  if v_last is null then return jsonb_build_object('has_data', false); end if;
  m0 := least(greatest(date_trunc('month', coalesce(p_month, v_last))::date, date_trunc('month', v_first)::date), date_trunc('month', v_last)::date);
  m1 := (m0 + interval '1 month')::date;
  d0 := greatest(m0, v_first);  d1 := least(m1 - 1, v_last);        -- the days of the month the file covers
  with o as (select * from public.rental_orders where not is_office),
  f as (select user_id, min(month) as first_month from o group by user_id),
  mo as (select o.month, count(*) as rentals, sum(o.payment_amount) as sales, count(*) filter (where o.payment_amount > 0) as paid,
           count(distinct o.user_id) as customers, count(distinct o.user_id) filter (where f.first_month < o.month) as came_back,
           count(distinct o.rent_sn) as kiosks,
           count(*) filter (where lower(o.state) = 'pending payment') as unpaid_n,
           coalesce(sum(o.order_amount) filter (where lower(o.state) = 'pending payment'), 0) as unpaid_amount
      from o join f using (user_id) group by o.month),
  s as (select * from o where month = m0)
  select jsonb_build_object(
    'has_data', true, 'first_day', v_first, 'last_day', v_last, 'last_at', v_last_at, 'month', m0, 'from_day', d0, 'to_day', d1,
    'months', (select jsonb_agg(jsonb_build_object('month', month, 'rentals', rentals, 'sales', sales, 'paid', paid, 'customers', customers, 'returning', came_back,
        'kiosks', kiosks, 'unpaid_n', unpaid_n, 'unpaid_amount', unpaid_amount,
        'days', least((month + interval '1 month')::date - 1, v_last) - greatest(month, v_first) + 1) order by month) from mo),
    'renting_now', (select count(*) from o where lower(state) = 'renting'),
    'office', (select count(*) from public.rental_orders where is_office and month = m0),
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
        select rent_sn as sn, coalesce((array_agg(rent_site order by ordered_at desc) filter (where rent_site <> ''))[1], '') as name,
               count(*) as rentals, sum(payment_amount) as sales
          from s group by rent_sn order by sum(payment_amount) desc, count(*) desc, rent_sn limit 10) k),
    'staff', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sales desc, t.rentals desc, t.name), '[]'::jsonb) from (
        select mode() within group (order by case when public.rental_staff_key(staff) = 'icharge' then 'iCharge'
                 else trim(regexp_replace(regexp_replace(staff, '\s*[/-]\s*icharge\s*$', '', 'i'), '^\s*/\s*', '')) end) as name,
               count(*) as rentals, sum(payment_amount) as sales, count(distinct rent_sn) as kiosks
          from s group by public.rental_staff_key(staff)) t),
    -- Kiosks that went quiet: no rental in the last 30 days of the file, but rentals in the 60 days before.
    'quiet', (select jsonb_build_object('n', count(*), 'since', v_last - 29, 'list', coalesce(jsonb_agg(to_jsonb(q) order by q.before desc, q.sn) filter (where q.rk <= 10), '[]'::jsonb)) from (
        select rent_sn as sn, coalesce((array_agg(rent_site order by ordered_at desc) filter (where rent_site <> ''))[1], '') as name,
               count(*) as before, max(day) as last_day, row_number() over (order by count(*) desc, rent_sn) as rk
          from o where day > v_last - 90 group by rent_sn having max(day) <= v_last - 30) q)
  ) into r;
  return r;
end;
$$;
revoke all on function public.rental_figures(date) from public, anon;
grant execute on function public.rental_figures(date) to authenticated;
