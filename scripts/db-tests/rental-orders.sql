-- Database test: rental orders from the back office (upload, bring up to date, Leaders only, and the Dashboard figures).
-- Run:  bash scripts/db-test.sh scripts/db-tests/rental-orders.sql
-- It runs inside a trial that is always undone. Inside the trial it empties the orders table first, so the figures are exact
-- numbers from the made-up lines below; the real orders are back when the trial is undone. TEST- accounts only.
-- These tables use no number counters, so no real number can be used up (LESSONS L-037).
do $$
declare ldr uuid; fin uuid; r text := ''; e text; j jsonb; m jsonb; n int; up1 uuid := gen_random_uuid(); up2 uuid := gen_random_uuid(); rows1 jsonb; real_before int;
  -- one made-up order line, in the shape the page sends
  -- (n, id, user, at, site, sn, rsn, staff, amt, paid, state, dur, src)
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into fin from public.profiles where employee_id = 'TEST-FIN';
  update public.profiles set active = true where id in (ldr, fin);            -- only inside this trial run
  select count(*) into real_before from public.rental_orders;
  delete from public.rental_orders;                                           -- only inside this trial run
  rows1 := jsonb_build_array(
    jsonb_build_object('n', 2, 'id', 'T0', 'user', 'UG', 'src', 'APP', 'at', '2026-10-05 09:00:00', 'dur', 1200, 'site', 'Old Spot', 'sn', 'K4', 'rsite', 'Old Spot', 'rsn', 'K4', 'staff', 'Ben', 'amt', 29, 'paid', 29, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 3, 'id', 'T1', 'user', 'UA', 'src', ' APP', 'at', '2026-10-03 10:00:00', 'dur', 1800, 'site', 'Mall A - Lobby', 'sn', 'K1', 'rsite', 'Mall A - Lobby', 'rsn', 'K1', 'staff', 'Ana', 'amt', 58, 'paid', 58, 'state', ' Completed', 'div', 58, 'plat', 40, 'br', 18, 'cur', 'PHP'),
    jsonb_build_object('n', 4, 'id', 'T2', 'user', 'UB', 'src', 'H5', 'at', '2026-10-31 23:30:00', 'dur', 7200, 'site', 'Mall B', 'sn', 'K2', 'rsite', 'Mall A - Lobby', 'rsn', 'K1', 'staff', 'Ana/iCharge', 'amt', 29, 'paid', 29, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 5, 'id', 'T3', 'user', 'UA', 'src', 'APP', 'at', '2026-11-01 00:10:00', 'dur', 4000, 'site', 'Mall A - Lobby', 'sn', 'K1', 'rsite', 'Mall A - Lobby', 'rsn', 'K1', 'staff', 'Ana', 'amt', 87, 'paid', 87, 'state', 'Completed', 'div', 87, 'plat', 60, 'br', 20, 'ag1', 5, 'ag2', 2, 'cur', 'PHP'),
    jsonb_build_object('n', 6, 'id', 'T4', 'user', 'UC', 'src', 'APP', 'at', '2026-11-10 12:00:00', 'dur', 90000, 'site', 'Mall B', 'sn', 'K2', 'rsite', 'Mall B', 'rsn', 'K2', 'staff', 'Ben', 'amt', 116, 'paid', 0, 'state', 'Pending payment', 'cur', 'PHP'),
    jsonb_build_object('n', 7, 'id', 'T5', 'user', 'UD', 'src', 'APP', 'at', '2026-11-15 12:30:00', 'dur', 600, 'site', 'Clinic C', 'sn', 'K3', 'rsite', 'Clinic C', 'rsn', 'K3', 'amt', 0, 'paid', 0, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 8, 'id', 'T6', 'user', 'UE', 'src', 'APP', 'at', '2026-11-20 09:00:00', 'dur', 60, 'site', 'iCharge PH - Main Office', 'sn', 'K9', 'rsite', 'iCharge PH - Main Office', 'rsn', 'K9', 'staff', 'Main Office', 'amt', 0, 'paid', 0, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 9, 'id', 'T7', 'user', 'UB', 'src', 'APP', 'at', '2026-12-02 08:00:00', 'dur', 100, 'site', 'Mall B', 'sn', 'K2', 'rsite', '', 'staff', '/iCharge', 'amt', 29, 'paid', 0, 'state', 'Renting', 'cur', 'PHP'),
    jsonb_build_object('n', 10, 'id', 'T8', 'user', 'UF', 'src', 'APP', 'at', '2026-12-05 18:00:00', 'dur', 900, 'site', 'Mall A - Lobby', 'sn', 'K1', 'rsite', 'Mall A - Lobby', 'rsn', 'K1', 'staff', 'Ana', 'amt', 58, 'paid', 58, 'state', 'Completed', 'cur', 'PHP'),
    -- five lines that must be refused, each with its reason, without stopping the others
    jsonb_build_object('n', 11, 'id', '', 'user', 'UX', 'at', '2026-12-01 10:00:00', 'dur', 1, 'sn', 'K1', 'amt', 1, 'paid', 1, 'state', 'Completed'),
    jsonb_build_object('n', 12, 'id', 'T9', 'user', 'UX', 'at', '2026-13-40 10:00:00', 'dur', 1, 'sn', 'K1', 'amt', 1, 'paid', 1, 'state', 'Completed'),
    jsonb_build_object('n', 13, 'id', 'T10', 'user', 'UX', 'at', '2026-12-01 10:00:00', 'dur', 1, 'sn', 'K1', 'amt', 'abc', 'paid', 1, 'state', 'Completed'),
    jsonb_build_object('n', 14, 'id', 'T1', 'user', 'UA', 'at', '2026-10-03 10:00:00', 'dur', 1, 'sn', 'K1', 'amt', 58, 'paid', 58, 'state', 'Completed'),
    jsonb_build_object('n', 15, 'id', 'T11', 'user', 'UX', 'at', '2026-12-01 10:00:00', 'dur', 1, 'sn', 'K1', 'amt', 1, 'paid', 1, 'state', 'Completed', 'cur', 'USD'));

  -- A1 a Finance user (not a Leader) is refused: the upload, the figures, and reading the orders
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.upload_rental_orders(up1, 'test.xlsx', rows1); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nA1 Finance uploads: ' || e || case when e = 'Only a Leader uploads the rental orders.' then '' else ' (BAD, want refused)' end;
  begin perform public.rental_figures(null); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nA1 Finance reads the figures: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD, want refused)' end;

  -- A2 a Leader uploads: 9 kept, 5 refused with their reasons
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  j := public.upload_rental_orders(up1, 'test.xlsx', rows1);
  r := r || E'\nA2 first upload: read=' || (j ->> 'read') || ' new=' || (j ->> 'new') || ' updated=' || (j ->> 'updated') || ' refused=' || jsonb_array_length(j -> 'bad')
         || case when (j ->> 'read')::int = 14 and (j ->> 'new')::int = 9 and (j ->> 'updated')::int = 0 and jsonb_array_length(j -> 'bad') = 5 then '' else ' (BAD, want 14, 9, 0, 5)' end;
  select string_agg((x ->> 'n') || ':' || (x ->> 'reason'), ' | ' order by (x ->> 'n')::int) into e from jsonb_array_elements(j -> 'bad') x;
  r := r || E'\nA2 reasons: ' || e || case when e = '11:no_order_id | 12:bad_date | 13:bad_amount | 14:twice | 15:not_php' then '' else ' (BAD)' end;
  select count(*) into n from public.rental_orders;
  r := r || E'\nA2 orders kept=' || n || case when n = 9 then '' else ' (BAD, want 9)' end;
  select source || '/' || state into e from public.rental_orders where order_id = 'T1';
  r := r || E'\nA2 spaces around the file''s words are cut: ' || e || case when e = 'APP/Completed' then '' else ' (BAD, want APP/Completed)' end;

  -- A3 the same file again changes nothing (safe against a double tap)
  j := public.upload_rental_orders(up1, 'test.xlsx', rows1);
  r := r || E'\nA3 same file again: new=' || (j ->> 'new') || ' updated=' || (j ->> 'updated') || case when (j ->> 'new')::int = 0 and (j ->> 'updated')::int = 0 then '' else ' (BAD, want 0 and 0)' end;
  select rows_read || '/' || rows_new || '/' || rows_updated || '/' || rows_bad into e from public.rental_uploads where id = up1;
  r := r || E'\nA3 upload log read/new/updated/refused=' || e || case when e = '28/9/0/10' then '' else ' (BAD, want 28/9/0/10)' end;

  -- B figures before the order is paid (November 2026)
  m := public.rental_figures('2026-11-15');
  select x into j from jsonb_array_elements(m -> 'months') x where x ->> 'month' = '2026-11-01';
  e := (j ->> 'rentals') || ' rentals, sales ' || (j ->> 'sales') || ', customers ' || (j ->> 'customers') || ', rented before ' || (j ->> 'returning') || ', kiosks ' || (j ->> 'kiosks')
       || ', days ' || (j ->> 'days') || ', waiting for payment ' || (j ->> 'unpaid_n') || ' = ' || (j ->> 'unpaid_amount');
  r := r || E'\nB1 November: ' || e || case when e = '3 rentals, sales 87.00, customers 3, rented before 1, kiosks 3, days 30, waiting for payment 1 = 116.00' then '' else ' (BAD)' end;
  r := r || E'\nB2 office orders kept apart=' || (m ->> 'office') || ', free rentals=' || (m ->> 'free') || case when (m ->> 'office')::int = 1 and (m ->> 'free')::int = 1 then '' else ' (BAD, want 1 and 1)' end;
  e := (m -> 'hours' ->> 0) || '/' || (m -> 'hours' ->> 12) || '/' || (m -> 'hours' ->> 16);
  r := r || E'\nB3 Philippine clock, rentals at 12 am / 12 pm / 4 pm: ' || e || case when e = '1/2/0' then '' else ' (BAD, want 1/2/0)' end;
  select (x ->> 'days') || ' Sundays with ' || (x ->> 'rentals') || ' rentals' into e from jsonb_array_elements(m -> 'weekdays') x where (x ->> 'dow')::int = 7;
  r := r || E'\nB4 weekdays: ' || e || case when e = '5 Sundays with 2 rentals' then '' else ' (BAD, want 5 Sundays with 2 rentals)' end;
  e := (m -> 'money' ->> 'dividend') || '/' || (m -> 'money' ->> 'platform') || '/' || (m -> 'money' ->> 'branch') || '/' || (m -> 'money' ->> 'agent');
  r := r || E'\nB5 money split total/platform/branch/agent: ' || e || case when e = '87.00/60.00/20.00/7.00' then '' else ' (BAD, want 87/60/20/7)' end;
  e := (m -> 'durations' ->> 'under_1h') || '/' || (m -> 'durations' ->> 'h1_3') || '/' || (m -> 'durations' ->> 'over_24h') || ' median ' || (m ->> 'median_minutes');
  r := r || E'\nB6 rental length under 1 h / 1 to 3 h / over 24 h: ' || e || case when e = '1/1/1 median 67' then '' else ' (BAD, want 1/1/1 median 67)' end;
  select jsonb_array_length(m -> 'days')::text || ' days, 1 Nov=' || (m -> 'days' -> 0 ->> 'rentals') || ', 2 Nov=' || (m -> 'days' -> 1 ->> 'rentals') into e;
  r := r || E'\nB7 day by day: ' || e || case when e = '30 days, 1 Nov=1, 2 Nov=0' then '' else ' (BAD)' end;

  -- C a newer file: the unpaid order is now paid (brought up to date); an older line never reopens a finished order
  j := public.upload_rental_orders(up2, 'newer.xlsx', jsonb_build_array(
    jsonb_build_object('n', 2, 'id', 'T4', 'user', 'UC', 'src', 'APP', 'at', '2026-11-10 12:00:00', 'dur', 90000, 'site', 'Mall B', 'sn', 'K2', 'rsite', 'Mall B', 'rsn', 'K2', 'staff', 'Ben', 'amt', 116, 'paid', 116, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 3, 'id', 'T1', 'user', 'UA', 'src', 'APP', 'at', '2026-10-03 10:00:00', 'dur', 5, 'site', 'Mall A - Lobby', 'sn', 'K1', 'staff', 'Ana', 'amt', 58, 'paid', 0, 'state', 'Renting', 'cur', 'PHP')));
  r := r || E'\nC1 newer file: new=' || (j ->> 'new') || ' updated=' || (j ->> 'updated') || case when (j ->> 'new')::int = 0 and (j ->> 'updated')::int = 1 then '' else ' (BAD, want 0 and 1)' end;
  select state || ' ' || payment_amount into e from public.rental_orders where order_id = 'T1';
  r := r || E'\nC2 finished order stays finished: ' || e || case when e = 'Completed 58.00' then '' else ' (BAD)' end;
  m := public.rental_figures('2026-11-01');
  select x into j from jsonb_array_elements(m -> 'months') x where x ->> 'month' = '2026-11-01';
  e := 'sales ' || (j ->> 'sales') || ', waiting for payment ' || (j ->> 'unpaid_n');
  r := r || E'\nC3 November after the payment: ' || e || case when e = 'sales 203.00, waiting for payment 0' then '' else ' (BAD, want 203.00 and 0)' end;
  e := (m -> 'kiosks' -> 0 ->> 'sn') || ' ' || (m -> 'kiosks' -> 0 ->> 'name') || ' ' || (m -> 'kiosks' -> 0 ->> 'sales') || ', then ' || (m -> 'kiosks' -> 1 ->> 'sn');
  r := r || E'\nC4 top kiosks: ' || e || case when e = 'K2 Mall B 116.00, then K1' then '' else ' (BAD)' end;

  -- D other months and the lists
  m := public.rental_figures('2026-10-01');
  select x into j from jsonb_array_elements(m -> 'months') x where x ->> 'month' = '2026-10-01';
  e := (j ->> 'rentals') || ' rentals, sales ' || (j ->> 'sales') || ', customers ' || (j ->> 'customers') || ', rented before ' || (j ->> 'returning') || ', days ' || (j ->> 'days');
  r := r || E'\nD1 October (file starts 3 Oct; 11:30 pm on 31 Oct is still October): ' || e || case when e = '3 rentals, sales 116.00, customers 3, rented before 0, days 29' then '' else ' (BAD)' end;
  select string_agg((x ->> 'name') || ' ' || (x ->> 'rentals') || ' ' || (x ->> 'sales') || ' ' || (x ->> 'kiosks'), ' | ' order by (x ->> 'sales')::numeric desc) into e from jsonb_array_elements(m -> 'staff') x;
  r := r || E'\nD2 by staff ("Ana/iCharge" is Ana): ' || e || case when e = 'Ana 2 87.00 2 | Ben 1 29.00 1' then '' else ' (BAD)' end;
  r := r || E'\nD3 returned to another kiosk=' || (m ->> 'returned_elsewhere') || ' of ' || (m ->> 'returned') || case when (m ->> 'returned_elsewhere')::int = 1 and (m ->> 'returned')::int = 3 then '' else ' (BAD, want 1 of 3)' end;
  m := public.rental_figures(null);
  select x into j from jsonb_array_elements(m -> 'months') x where x ->> 'month' = '2026-12-01';
  e := (m ->> 'month') || ': ' || (j ->> 'rentals') || ' rentals, rented before ' || (j ->> 'returning') || ', days ' || (j ->> 'days') || ', out now ' || (m ->> 'renting_now') || ', months ' || jsonb_array_length(m -> 'months');
  r := r || E'\nD4 no month asked = the latest (file ends 5 Dec): ' || e || case when e = '2026-12-01: 2 rentals, rented before 1, days 5, out now 1, months 3' then '' else ' (BAD)' end;
  select string_agg((x ->> 'name') || ' ' || (x ->> 'rentals'), ' | ' order by x ->> 'name') into e from jsonb_array_elements(m -> 'staff') x;
  r := r || E'\nD5 a line with only the company''s name is the company: ' || e || case when e = 'Ana 1 | iCharge 1' then '' else ' (BAD)' end;
  e := (m -> 'quiet' ->> 'n') || ' quiet: ' || coalesce(m -> 'quiet' -> 'list' -> 0 ->> 'sn', 'none') || ' ' || coalesce(m -> 'quiet' -> 'list' -> 0 ->> 'last_day', '');
  r := r || E'\nD6 kiosks with no rental in the last 30 days: ' || e || case when e = '1 quiet: K4 2026-10-05' then '' else ' (BAD, want K4 only)' end;
  m := public.rental_figures('2030-01-01');
  r := r || E'\nD7 a month after the file shows the latest month: ' || (m ->> 'month') || case when m ->> 'month' = '2026-12-01' then '' else ' (BAD)' end;
  e := public.rental_staff_key('carl/ICHARGE') || ',' || public.rental_staff_key('Dina-icharge') || ',' || public.rental_staff_key(null) || ',' || public.rental_staff_key('Mary-Ann');
  r := r || E'\nD8 names: ' || e || case when e = 'carl,dina,icharge,mary-ann' then '' else ' (BAD)' end;

  -- E the tables themselves: Leaders read, others see nothing; nobody writes around the upload
  execute 'set local role authenticated';
  select count(*) into n from public.rental_orders;
  r := r || E'\nE1 Leader reads the orders: ' || n || case when n = 9 then '' else ' (BAD, want 9)' end;
  begin perform public.rental_orders_merge(up1, rows1); e := 'allowed'; exception when insufficient_privilege then e := 'refused'; end;
  r := r || E'\nE2 the inner step cannot be called from the app: ' || e || case when e = 'refused' then '' else ' (BAD)' end;
  begin insert into public.rental_orders (order_id, user_id, ordered_at, rent_sn, state) values ('TX', 'U', now(), 'K', 'Completed'); e := 'allowed'; exception when insufficient_privilege then e := 'refused'; end;
  r := r || E'\nE3 typing an order straight into the table: ' || e || case when e = 'refused' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  select count(*) into n from public.rental_orders;
  r := r || E'\nE4 Finance reads the orders: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  select count(*) into n from public.rental_uploads;
  r := r || E'\nE4 Finance reads the upload log: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  execute 'reset role';
  r := r || E'\n(real orders set aside for this trial: ' || real_before || ')';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
