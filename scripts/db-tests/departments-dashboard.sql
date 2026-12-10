-- Database test: departments (10 Dec 2026) and "only Leaders see the Dashboard".
--   Admin / HR + Operations = one department, "Business Operations and Administrations".
--   Business Development is two departments: iCharge and iScreen. Each Head sees only their own department's clients.
--   Dashboard and the monthly business figures: Leaders only.
-- Run:  bash scripts/db-test.sh scripts/db-tests/departments-dashboard.sql
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched.
-- Uses the TEST- accounts only (switched on and moved just inside the trial). A line with "BAD" fails the test.
do $$
declare
  ldr uuid; mgr uuid; hr uuid; fin uuid; bd uuid; stf uuid; cs uuid;
  d_ic uuid; d_is uuid; d_ops uuid;
  c_ic uuid; c_is uuid;
  r text := ''; e text; n int; b boolean;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into hr  from public.profiles where employee_id = 'TEST-HR';
  select id into fin from public.profiles where employee_id = 'TEST-FIN';
  select id into bd  from public.profiles where employee_id = 'TEST-BD';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into cs  from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, mgr, hr, fin, bd, stf, cs);     -- only inside this trial run

  -- D1 the department list
  select name into e from public.departments where code = 'ops';
  r := r || E'\nD1 combined department: ' || coalesce(e, 'missing') || case when e = 'Business Operations and Administrations' then '' else ' (BAD, want Business Operations and Administrations)' end;
  select count(*) into n from public.departments where code = 'hr' or name in ('Admin / HR', 'Operations', 'BD');
  r := r || E'\nD1 old departments left=' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  select name into e from public.departments where code = 'bd';
  r := r || E'\nD1 iCharge department: ' || coalesce(e, 'missing') || case when e = 'Business Development – iCharge' then '' else ' (BAD)' end;
  select name into e from public.departments where code = 'bd_iscreen';
  r := r || E'\nD1 iScreen department: ' || coalesce(e, 'missing') || case when e = 'Business Development – iScreen' then '' else ' (BAD)' end;
  if e is null then insert into public.departments (code, name) values ('bd_iscreen', 'Stand-in for the test'); end if;   -- lets the rest run on an old database

  -- D2 people of the old Admin / HR department are in the combined one
  select d.code into e from public.profiles p join public.departments d on d.id = p.department_id where p.id = hr;
  r := r || E'\nD2 Test HR is in: ' || coalesce(e, 'none') || case when e = 'ops' then '' else ' (BAD, want ops)' end;

  select id into d_ic from public.departments where code = 'bd';
  select id into d_is from public.departments where code = 'bd_iscreen';
  select id into d_ops from public.departments where code = 'ops';
  -- Trial set-up: Test BD heads iCharge (as today), Test Manager heads iScreen, Test Staff is an iCharge person, Test CS an iScreen person.
  update public.departments set head_id = bd where id = d_ic;
  update public.departments set head_id = mgr where id = d_is;
  update public.departments set head_id = null where id = d_ops;
  update public.profiles set department_id = d_ic, supervisor_id = null where id = stf;
  update public.profiles set department_id = d_is, supervisor_id = null where id = cs;
  insert into public.clients (name, type, business, owner_id, status, created_by) values ('TEST client iCharge', 'mall', 'icharge', stf, 'active', stf) returning id into c_ic;
  insert into public.clients (name, type, business, owner_id, status, created_by) values ('TEST client iScreen', 'advertiser', 'iscreen', cs, 'active', cs) returning id into c_is;
  insert into public.contracts (client_id, start_date, end_date, created_by) values (c_is, public.manila_now()::date - 300, public.manila_now()::date + 20, cs);

  -- B1 the iCharge Head sees iCharge clients only
  perform set_config('request.jwt.claims', json_build_object('sub', bd, 'role', 'authenticated')::text, true);
  r := r || E'\nB1 iCharge Head: is head=' || public.is_bd_head() || ' sees iCharge client=' || public.can_see_client(c_ic) || ' sees iScreen client=' || public.can_see_client(c_is)
         || ' edits iScreen client=' || public.can_edit_client(c_is)
         || case when public.is_bd_head() and public.can_see_client(c_ic) and not public.can_see_client(c_is) and not public.can_edit_client(c_is) then '' else ' (BAD, want true true false false)' end;

  -- B2 the iScreen Head sees iScreen clients only
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  r := r || E'\nB2 iScreen Head: is head=' || public.is_bd_head() || ' sees iScreen client=' || public.can_see_client(c_is) || ' edits it=' || public.can_edit_client(c_is) || ' sees iCharge client=' || public.can_see_client(c_ic)
         || case when public.is_bd_head() and public.can_see_client(c_is) and public.can_edit_client(c_is) and not public.can_see_client(c_ic) then '' else ' (BAD, want true true true false)' end;

  -- B3 an iScreen person uses the client tracker: sees own client, not the other department's, and can add one
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  r := r || E'\nB3 iScreen person: can use=' || public.can_use_clients() || ' sees own=' || public.can_see_client(c_is) || ' sees iCharge client=' || public.can_see_client(c_ic)
         || case when public.can_use_clients() and public.can_see_client(c_is) and not public.can_see_client(c_ic) then '' else ' (BAD, want true true false)' end;
  begin
    perform public.save_client(null, '{"name":"TEST new iScreen client","type":"advertiser","business":"iscreen"}');
    r := r || E'\nB3 iScreen person adds a client: saved';
  exception when others then r := r || E'\nB3 iScreen person adds a client: REFUSED (BAD) ' || sqlerrm; end;

  -- B4 someone of the combined department (old Admin / HR) does not get the client tracker
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  r := r || E'\nB4 Test HR can use clients=' || public.can_use_clients() || case when public.can_use_clients() then ' (BAD, want false)' else '' end;
  begin perform public.save_client(null, '{"name":"TEST not allowed","type":"mall","business":"icharge"}'); r := r || E'\nB4 Test HR adds a client: ALLOWED (BAD)';
  exception when others then r := r || E'\nB4 Test HR adds a client refused: ' || sqlerrm; end;

  -- B5 the 30-day renewal reminder of an iScreen client goes to the iScreen Head, not the iCharge Head (run as a Leader, who is not a receiver)
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  perform public.run_client_reminders();
  select count(*) into n from public.notifications where entity_id = c_is and kind = 'renewal' and profile_id = mgr;
  r := r || E'\nB5 renewal reminder to the iScreen Head=' || n || case when n = 1 then '' else ' (BAD, want 1)' end;
  select count(*) into n from public.notifications where entity_id = c_is and kind = 'renewal' and profile_id = bd;
  r := r || E', to the iCharge Head=' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  select count(*) into n from public.notifications where entity_id = c_is and kind = 'renewal' and profile_id = cs;
  r := r || E', to the owner=' || n || case when n = 1 then '' else ' (BAD, want 1)' end;

  -- X1 the Dashboard numbers: Leaders only
  begin perform public.dashboard_counts('all'); r := r || E'\nX1 Leader opens the Dashboard numbers: ok';
  exception when others then r := r || E'\nX1 Leader opens the Dashboard numbers: REFUSED (BAD) ' || sqlerrm; end;
  update public.departments set head_id = mgr where id = d_ops;      -- Test Manager is also Head of the combined department for the next checks
  foreach e in array array['TEST-MGR', 'TEST-HR', 'TEST-FIN', 'TEST-BD', 'TEST-STF'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where employee_id = e), 'role', 'authenticated')::text, true);
    begin perform public.dashboard_counts('all'); r := r || E'\nX1 ' || e || ' Dashboard numbers: ALLOWED (BAD)';
    exception when others then r := r || E'\nX1 ' || e || ' Dashboard numbers refused: ' || sqlerrm; end;
  end loop;

  -- X2 the monthly business figures: Leaders only (typing and reading)
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  begin perform public.save_business_metric('2031-03-01', 'icharge', 'kiosk_locations', 123, null); r := r || E'\nX2 Leader saves a figure: saved';
  exception when others then r := r || E'\nX2 Leader saves a figure: REFUSED (BAD) ' || sqlerrm; end;
  foreach e in array array['TEST-FIN', 'TEST-MGR', 'TEST-HR'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where employee_id = e), 'role', 'authenticated')::text, true);
    begin perform public.save_business_metric('2031-03-01', 'icharge', 'kiosk_locations', 999, null); r := r || E'\nX2 ' || e || ' saves a figure: ALLOWED (BAD)';
    exception when others then r := r || E'\nX2 ' || e || ' saves a figure refused: ' || sqlerrm; end;
    execute 'set local role authenticated';
    select count(*) into n from public.business_metrics where month = '2031-03-01';
    execute 'reset role';
    r := r || E'\nX2 ' || e || ' reads the figures: rows=' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  end loop;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.business_metrics where month = '2031-03-01';
  execute 'reset role';
  r := r || E'\nX2 Leader reads the figures: rows=' || n || case when n = 1 then '' else ' (BAD, want 1)' end;
  select value into n from public.business_metrics where month = '2031-03-01' and metric = 'kiosk_locations';
  r := r || E'\nX2 saved value=' || coalesce(n::text, 'none') || case when n = 123 then '' else ' (BAD, want 123)' end;

  -- Y1 what stays as it was: the Head of the combined department still uploads kiosk usage and edits field sites; Finance still reads all clients
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  b := public.heads_department('ops');
  r := r || E'\nY1 Test Manager heads the combined department=' || b || case when b then '' else ' (BAD, want true)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  r := r || E'\nY1 Finance sees both clients=' || (public.can_see_client(c_ic) and public.can_see_client(c_is)) || case when public.can_see_client(c_ic) and public.can_see_client(c_is) then '' else ' (BAD, want true)' end;

  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
