-- Database test: version 1.0.12, what follows from the rental orders (usage by month, year figures, targets, the unpaid follow-up list,
-- quiet kiosks sent as issues, sales by client).
-- Run:  bash scripts/db-test.sh scripts/db-tests/rental-story.sql
-- It runs inside a trial that is always undone. Inside the trial it empties the orders and their usage first, so every figure is an exact
-- number from the made-up lines below; the real orders are back when the trial is undone. TEST- accounts only.
-- Sending a quiet kiosk makes a real issue number inside the trial; the counter is put back and checked at the end (LESSONS L-037).
do $$
declare ldr uuid; fin uuid; stf uuid; r text := ''; e text; j jsonb; n int; x numeric; up uuid := gen_random_uuid(); up2 uuid := gen_random_uuid(); rows1 jsonb;
  s1 bigint; c1 boolean; real_kiosks int; real_sales numeric; cl uuid; i1 uuid; i2 uuid;
  -- o(): one made-up order line, in the shape the page sends
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into fin from public.profiles where employee_id = 'TEST-FIN';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  update public.profiles set active = true where id in (ldr, fin, stf);       -- only inside this trial run
  select last_value, is_called into s1, c1 from public.issues_ref_seq;

  -- B the real orders that are already here filled the kiosk list and the usage by month (counts only, no names)
  select count(*) into real_kiosks from public.rental_kiosks;
  select coalesce(sum(sales), 0) into real_sales from public.kiosk_usage_monthly where uploaded_by is null;
  r := r || E'\nB1 kiosks listed from the real orders: ' || real_kiosks || case when real_kiosks = (select count(distinct upper(rent_sn)) from public.rental_orders where not is_office) then '' else ' (BAD, not the number of kiosks in the orders)' end;
  r := r || E'\nB2 usage sales = paid amount of the real orders: ' || case when real_sales = (select coalesce(sum(payment_amount), 0) from public.rental_orders where not is_office) then 'equal' else 'different (BAD)' end;

  delete from public.rental_orders;  delete from public.kiosk_usage_monthly;  delete from public.rental_kiosks;  delete from public.rental_targets;  -- only inside this trial run
  rows1 := jsonb_build_array(
    jsonb_build_object('n', 2, 'id', 'S11', 'user', 'U2', 'src', 'APP', 'at', '2025-12-15 10:00:00', 'dur', 600, 'site', 'Mall A', 'sn', 'K1', 'rsite', 'Mall A', 'rsn', 'K1', 'amt', 70, 'paid', 70, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 3, 'id', 'S6', 'user', 'U5', 'src', 'APP', 'at', '2026-09-01 10:00:00', 'dur', 600, 'site', 'Mall B', 'sn', 'K2', 'amt', 499, 'paid', 0, 'state', 'Pending payment', 'cur', 'PHP'),
    jsonb_build_object('n', 4, 'id', 'S7', 'user', 'U6', 'src', 'APP', 'at', '2026-10-01 10:00:00', 'dur', 600, 'site', 'Mall B', 'sn', 'K2', 'amt', 60, 'paid', 0, 'state', 'Pending payment', 'cur', 'PHP'),
    jsonb_build_object('n', 5, 'id', 'S1', 'user', 'U1', 'src', 'APP', 'at', '2026-10-20 10:00:00', 'dur', 600, 'site', 'Clinic C', 'sn', 'K3', 'rsite', 'Clinic C', 'rsn', 'K3', 'amt', 100, 'paid', 100, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 6, 'id', 'S2', 'user', 'U1', 'src', 'APP', 'at', '2026-11-05 10:00:00', 'dur', 600, 'site', 'Clinic C', 'sn', 'K3', 'rsite', 'Clinic C', 'rsn', 'K3', 'amt', 50, 'paid', 50, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 7, 'id', 'S3', 'user', 'U2', 'src', 'APP', 'at', '2026-11-12 10:00:00', 'dur', 600, 'site', 'Mall A', 'sn', 'K1', 'rsite', 'Mall A', 'rsn', 'K1', 'amt', 200, 'paid', 200, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 8, 'id', 'S4', 'user', 'U3', 'src', 'APP', 'at', '2026-11-20 10:00:00', 'dur', 600, 'site', 'Mall A', 'sn', 'K1', 'rsite', 'Mall A', 'rsn', 'K1', 'amt', 100, 'paid', 100, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 9, 'id', 'S5', 'user', 'U4', 'src', 'APP', 'at', '2026-11-25 10:00:00', 'dur', 600, 'site', 'Mall B', 'sn', 'K2', 'amt', 80, 'paid', 0, 'state', 'Pending payment', 'cur', 'PHP'),
    jsonb_build_object('n', 10, 'id', 'S8', 'user', 'U2', 'src', 'APP', 'at', '2026-12-03 10:00:00', 'dur', 600, 'site', 'Mall A', 'sn', 'K1', 'rsite', 'Mall A', 'rsn', 'K1', 'amt', 300, 'paid', 300, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 11, 'id', 'S9', 'user', 'U7', 'src', 'APP', 'at', '2026-12-08 10:00:00', 'dur', 600, 'site', 'Mall B', 'sn', 'K2', 'rsite', 'Mall B', 'rsn', 'K2', 'amt', 40, 'paid', 40, 'state', 'Completed', 'cur', 'PHP'),
    jsonb_build_object('n', 12, 'id', 'S10', 'user', 'U9', 'src', 'APP', 'at', '2026-12-10 09:00:00', 'dur', 60, 'site', 'iCharge PH - Main Office', 'sn', 'K9', 'rsite', 'iCharge PH - Main Office', 'rsn', 'K9', 'amt', 0, 'paid', 0, 'state', 'Completed', 'cur', 'PHP'));

  -- S1 someone who is not a Leader is refused everywhere
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.rental_figures(null, 2026); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, figures of a year: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;
  begin perform public.rental_unpaid(); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, the unpaid list: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;
  begin perform public.set_rental_followup('S5', 'contacted', null); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, marks an order: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;
  begin perform public.set_rental_target('2026-12-01', 100, 5000); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, sets a target: ' || e || case when e = 'Only a Leader sets the targets.' then '' else ' (BAD)' end;
  begin perform public.send_quiet_kiosk('K3'); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, sends a quiet kiosk: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;
  begin perform public.send_quiet_kiosks_top(10); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Finance, sends the 10 biggest: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;

  -- S2 a Leader uploads: the usage by month and the kiosk list follow by themselves
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  j := public.upload_rental_orders(up, 'test.xlsx', rows1);
  r := r || E'\nS2 upload: read ' || (j ->> 'read') || ', new ' || (j ->> 'new') || case when (j ->> 'new')::int = 11 and jsonb_array_length(j -> 'bad') = 0 then '' else ' (BAD, want 11 new, 0 refused)' end;
  select count(*) into n from public.kiosk_usage_monthly;
  r := r || E'\nS2 usage lines: ' || n || case when n = 12 then '' else ' (BAD, want 12: K1 x5, K2 x4, K3 x3; the office kiosk none)' end;
  select rentals, sales into n, x from public.kiosk_usage_monthly where kiosk_id = 'K1' and month = '2026-11-01';
  r := r || E'\nS2 K1 November: ' || n || ' rentals, ' || x || case when n = 2 and x = 300 then '' else ' (BAD, want 2 and 300)' end;
  select rentals, sales into n, x from public.kiosk_usage_monthly where kiosk_id = 'K2' and month = '2026-11-01';
  r := r || E'\nS2 K2 November, rented but not paid: ' || n || ' rental, ' || x || case when n = 1 and x = 0 then '' else ' (BAD, want 1 and 0: sales = paid amount)' end;
  select rentals, sales into n, x from public.kiosk_usage_monthly where kiosk_id = 'K3' and month = '2026-12-01';
  r := r || E'\nS2 K3 December, no rental: ' || coalesce(n::text, 'no line') || case when n = 0 and x = 0 then '' else ' (BAD, want a line with 0)' end;
  select count(*) into n from public.kiosk_usage_monthly where kiosk_id = 'K9';
  r := r || E'\nS2 office kiosk in the usage: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  select string_agg(kiosk_id || '=' || name, ', ' order by kiosk_id) into e from public.rental_kiosks;
  r := r || E'\nS2 kiosk list: ' || e || case when e = 'K1=Mall A, K2=Mall B, K3=Clinic C' then '' else ' (BAD)' end;

  -- S3 the latest month (1 to 10 Dec 2026) against the month before
  j := public.rental_figures(null);
  e := (j ->> 'period') || ' ' || (j ->> 'from_day') || '..' || (j ->> 'to_day') || ' cur ' || (j #>> '{cur,rentals}') || '/' || (j #>> '{cur,sales}') || '/' || (j #>> '{cur,customers}') || '/' || (j #>> '{cur,returning}') || '/' || (j #>> '{cur,kiosks}') || '/' || (j #>> '{cur,days}')
       || ' prev ' || (j #>> '{prev,rentals}') || '/' || (j #>> '{prev,sales}') || '/' || (j #>> '{prev,days}');
  r := r || E'\nS3 December: ' || e || case when e = 'month 2026-12-01..2026-12-10 cur 2/340.00/2/1/2/10 prev 4/350.00/30' then '' else ' (BAD)' end;
  e := (j #>> '{movers,up,0,sn}') || ' ' || (j #>> '{movers,up,0,diff}') || ', ' || (j #>> '{movers,up,1,sn}') || ' ' || (j #>> '{movers,up,1,diff}') || '; down ' || (j #>> '{movers,down,0,sn}') || ' ' || (j #>> '{movers,down,0,diff}')
       || ' (' || (j #>> '{movers,up_n}') || ' up, ' || (j #>> '{movers,down_n}') || ' down)';
  r := r || E'\nS3 kiosks up and down at the same number of days: ' || e || case when e = 'K1 200.00, K2 40.00; down K3 -16.67 (2 up, 1 down)' then '' else ' (BAD)' end;
  e := (j #>> '{unpaid_all,n}') || '/' || (j #>> '{unpaid_all,amount}') || ' d30 ' || (j #>> '{unpaid_all,d30,n}') || '/' || (j #>> '{unpaid_all,d30,amount}') || ' d90 ' || (j #>> '{unpaid_all,d90,n}') || '/' || (j #>> '{unpaid_all,d90,amount}')
       || ' older ' || (j #>> '{unpaid_all,older,n}') || '/' || (j #>> '{unpaid_all,older,amount}');
  r := r || E'\nS3 waiting for payment by age: ' || e || case when e = '3/639.00 d30 1/80.00 d90 1/60.00 older 1/499.00' then '' else ' (BAD)' end;
  e := (j #>> '{quiet,n}') || ' ' || (j #>> '{quiet,all,0,sn}') || ' ' || (j #>> '{quiet,all,0,before}') || '/' || (j #>> '{quiet,all,0,before_sales}') || ' last ' || (j #>> '{quiet,all,0,last_day}') || ' sent ' || (j #>> '{quiet,sent}') || ' office ' || (j ->> 'office');
  r := r || E'\nS3 quiet kiosks: ' || e || case when e = '1 K3 2/150.00 last 2026-11-05 sent 0 office 1' then '' else ' (BAD)' end;

  -- S4 a whole year, the year before, a year outside the orders, and month before year
  j := public.rental_figures(null, 2026);
  e := (j ->> 'period') || ' ' || (j ->> 'year') || ' ' || (j ->> 'from_day') || '..' || (j ->> 'to_day') || ' cur ' || (j #>> '{cur,rentals}') || '/' || (j #>> '{cur,sales}') || '/' || (j #>> '{cur,customers}') || '/' || (j #>> '{cur,returning}') || '/' || (j #>> '{cur,days}')
       || ' prev ' || (j #>> '{prev,rentals}') || '/' || (j #>> '{prev,sales}') || '/' || (j #>> '{prev,days}') || ' days listed ' || jsonb_array_length(j -> 'days');
  r := r || E'\nS4 year 2026: ' || e || case when e = 'year 2026 2026-01-01..2026-12-10 cur 9/790.00/7/1/344 prev 1/70.00/17 days listed 344' then '' else ' (BAD)' end;
  j := public.rental_figures(null, 2025);
  e := (j ->> 'from_day') || '..' || (j ->> 'to_day') || ' cur ' || (j #>> '{cur,rentals}') || ' prev ' || coalesce(j ->> 'prev', 'none') || ' movers ' || jsonb_array_length(j #> '{movers,up}');
  r := r || E'\nS4 year 2025, the first one: ' || e || case when e = '2025-12-15..2025-12-31 cur 1 prev none movers 0' then '' else ' (BAD)' end;
  e := (public.rental_figures(null, 2031) ->> 'year') || ' ' || (public.rental_figures('2026-11-15', 2025) ->> 'period') || ' ' || (public.rental_figures('2026-11-15', 2025) ->> 'month');
  r := r || E'\nS4 year 2031 shows the last year; a month given wins over a year: ' || e || case when e = '2026 month 2026-11-01' then '' else ' (BAD)' end;

  -- S5 targets
  perform public.set_rental_target('2026-12-20', 100, 5000);
  perform public.set_rental_target('2026-11-01', 90, null);
  j := public.rental_figures(null);
  e := (j #>> '{target,rentals}') || '/' || (j #>> '{target,sales}') || '/' || (j #>> '{target,months}') || '; year ' || (public.rental_figures(null, 2026) #>> '{target,rentals}') || '/' || (public.rental_figures(null, 2026) #>> '{target,months}');
  r := r || E'\nS5 target of December, and of the year: ' || e || case when e = '100/5000.00/1; year 190/2' then '' else ' (BAD)' end;
  begin perform public.set_rental_target('2026-12-01', 0, null); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS5 a target of 0: ' || e || case when e = 'A target is a number above 0.' then '' else ' (BAD)' end;
  perform public.set_rental_target('2026-12-01', null, null);
  e := public.rental_figures(null) #>> '{target,months}';
  r := r || E'\nS5 both left empty clears it: ' || e || ' month with a target' || case when e = '0' then '' else ' (BAD)' end;

  -- S6 the unpaid follow-up list
  j := public.rental_unpaid();
  e := (j #>> '{all,n}') || '/' || (j #>> '{all,amount}') || ' first ' || (j #>> '{rows,0,order_id}') || ' ' || (j #>> '{rows,0,age}') || ' last ' || (j #>> '{rows,2,order_id}') || ' ' || (j #>> '{rows,2,age}') || ' todo ' || (j #>> '{marks,todo}');
  r := r || E'\nS6 list, newest first: ' || e || case when e = '3/639.00 first S5 d30 last S6 older todo 3' then '' else ' (BAD)' end;
  perform public.set_rental_followup('S5', 'promised', '  pays on Friday  ');
  j := public.rental_unpaid('d30', 'promised');
  e := (j ->> 'n') || ' ' || (j #>> '{rows,0,status}') || ' "' || (j #>> '{rows,0,note}') || '" by ' || (j #>> '{rows,0,marked_by}') || '; still to do: ' || (public.rental_unpaid('', 'todo') ->> 'n') || '; marked ' || (public.rental_figures(null) #>> '{unpaid_all,marked}');
  r := r || E'\nS6 a mark with a note: ' || e || case when e = '1 promised "pays on Friday" by Test Leader; still to do: 2; marked 1' then '' else ' (BAD)' end;
  begin perform public.set_rental_followup('S8', 'contacted', null); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS6 marking a paid order: ' || e || case when e = 'This order is not waiting for payment.' then '' else ' (BAD)' end;
  begin perform public.set_rental_followup('S6', 'paid', null); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS6 a mark that does not exist: ' || e || case when e = 'Choose what happened.' then '' else ' (BAD)' end;
  perform public.set_rental_followup('S7', 'no_answer', null);  perform public.set_rental_followup('S7', '', null);
  e := public.rental_unpaid('', 'todo') ->> 'n';
  r := r || E'\nS6 a mark taken back: ' || e || ' to do' || case when e = '2' then '' else ' (BAD, want 2)' end;

  -- S7 a newer file shows the followed-up order as paid: it leaves the list and counts as collected
  j := public.upload_rental_orders(up2, 'test2.xlsx', jsonb_build_array(
    jsonb_build_object('n', 2, 'id', 'S5', 'user', 'U4', 'src', 'APP', 'at', '2026-11-25 10:00:00', 'dur', 600, 'site', 'Mall B', 'sn', 'K2', 'rsite', 'Mall B', 'rsn', 'K2', 'amt', 80, 'paid', 80, 'state', 'Completed', 'cur', 'PHP')));
  j := public.rental_figures(null);
  e := (j #>> '{collected,n}') || '/' || (j #>> '{collected,amount}') || ' unpaid now ' || (j #>> '{unpaid_all,n}') || '/' || (j #>> '{unpaid_all,amount}') || ' K2 November sales ' || (select sales from public.kiosk_usage_monthly where kiosk_id = 'K2' and month = '2026-11-01');
  r := r || E'\nS7 collected after follow-up: ' || e || case when e = '1/80.00 unpaid now 2/559.00 K2 November sales 80.00' then '' else ' (BAD)' end;

  -- S8 a quiet kiosk becomes one issue for the owning department, never two
  j := public.send_quiet_kiosk('K3');  i1 := (j ->> 'id')::uuid;
  select i.title || ' | ' || i.kiosk_id || ' | ' || coalesce(i.location, '') || ' | ' || t.name into e from public.issues i join public.issue_types t on t.id = i.type_id where i.id = i1;
  r := r || E'\nS8 sent: ' || coalesce(e, 'no issue') || case when e = 'No rentals since 5 Nov 2026: Clinic C | K3 | Clinic C | Kiosk offline, empty or screen down' and (j ->> 'existing') = 'false' then '' else ' (BAD)' end;
  j := public.send_quiet_kiosk('K3');  i2 := (j ->> 'id')::uuid;
  r := r || E'\nS8 sent again: ' || case when i2 = i1 and (j ->> 'existing') = 'true' then 'the same issue' else 'a second issue (BAD)' end;
  n := public.send_quiet_kiosks_top(10);
  j := public.rental_figures(null);
  e := n || ' more; sent ' || (j #>> '{quiet,sent}') || ' of ' || (j #>> '{quiet,n}') || '; the list names the issue: ' || ((j #>> '{quiet,all,0,issue_id}') = i1::text);
  r := r || E'\nS8 the 10 biggest after that: ' || e || case when e = '0 more; sent 1 of 1; the list names the issue: true' then '' else ' (BAD)' end;
  begin perform public.send_quiet_kiosk('K1'); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS8 a kiosk that is not quiet: ' || e || case when e = 'This kiosk is not on the quiet list any more.' then '' else ' (BAD)' end;

  -- S9 sales by client, through the kiosks linked to it
  execute 'reset role';
  insert into public.clients (name, type, business, owner_id, created_by) values ('TEST client A', 'mall', 'icharge', ldr, ldr) returning id into cl;
  insert into public.client_kiosks (client_id, kiosk_id) values (cl, 'K1');
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  j := public.rental_figures(null);
  e := (j #>> '{clients,top,0,name}') || ' ' || (j #>> '{clients,top,0,kiosks}') || '/' || (j #>> '{clients,top,0,rentals}') || '/' || (j #>> '{clients,top,0,sales}') || ' linked ' || (j #>> '{clients,linked}') || ' not linked ' || (j #>> '{clients,unlinked,kiosks}') || '/' || (j #>> '{clients,unlinked,sales}');
  r := r || E'\nS9 by client in December: ' || e || case when e = 'TEST client A 1/1/300.00 linked 1 not linked 1/40.00' then '' else ' (BAD)' end;

  -- S10 who reads what
  j := public.kiosk_usage_months();
  e := (j #>> '{0,month}') || ' ' || (j #>> '{0,kiosks}') || '/' || (j #>> '{0,rentals}') || '/' || (j #>> '{0,sales}');
  r := r || E'\nS10 usage page, latest month: ' || e || case when e = '2026-12-01 2/2/340.00' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.kiosk_usage_months(); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS10 a staff member, usage totals: ' || e || case when e = 'Not allowed.' then '' else ' (BAD)' end;
  execute 'set local role authenticated';
  select count(*) into n from public.rental_kiosks;
  r := r || E'\nS10 a staff member reads the kiosk list: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  select (select count(*) from public.rental_followups) + (select count(*) from public.rental_targets) into n;
  r := r || E'\nS10 a staff member reads follow-ups and targets: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  select (select count(*) from public.rental_followups) + (select count(*) from public.rental_targets) into n;
  r := r || E'\nS10 Finance reads follow-ups and targets: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  begin insert into public.rental_followups (order_id, status) values ('S6', 'contacted'); e := 'allowed'; exception when insufficient_privilege then e := 'refused'; end;
  r := r || E'\nS10 typing a mark straight into the table: ' || e || case when e = 'refused' then '' else ' (BAD)' end;
  execute 'reset role';

  -- the issue counter goes back to where it was (a trial that is undone does not undo counters)
  perform setval('public.issues_ref_seq', s1, c1);
  r := r || E'\nN1 real numbers used up: issues=' || ((select last_value from public.issues_ref_seq) - s1) || case when (select last_value from public.issues_ref_seq) = s1 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
