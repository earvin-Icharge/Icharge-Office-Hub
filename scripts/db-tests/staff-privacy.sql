-- Database test: a Staff member cannot see another person's performance, private details, HR notes, disciplinary records,
-- attendance, leave balances or employment record; they can see their own (asked by the owner, 10 Dec 2026).
-- Run:  bash scripts/db-test.sh scripts/db-tests/staff-privacy.sql
-- It runs inside a trial that is always undone. TEST- accounts only (switched on just inside the trial).
-- "Other person" = Test HR, who is not on Test Staff's team. Rows are made for both, then read as Test Staff under the app's own access rules.
do $$
declare stf uuid; oth uuid; r text := ''; n int; m int; e text; lt uuid; d0 date := public.manila_now()::date; mth date := date_trunc('month', public.manila_now())::date;
begin
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into oth from public.profiles where employee_id = 'TEST-HR';
  select id into lt from public.leave_types limit 1;
  update public.profiles set active = true where id in (stf, oth);          -- only inside this trial run
  -- rows for both people, written as the system
  insert into public.hr_records (profile_id) values (stf), (oth) on conflict (profile_id) do nothing;
  insert into public.hr_private (profile_id, address, sss, tin) values (stf, 'Own trial address', 'OWN-SSS', 'OWN-TIN'), (oth, 'Other trial address', 'OTHER-SSS', 'OTHER-TIN')
    on conflict (profile_id) do update set address = excluded.address, sss = excluded.sss, tin = excluded.tin;
  insert into public.hr_notes (profile_id, note, author_id) values (stf, 'Trial note own', oth), (oth, 'Trial note other', oth);
  insert into public.reviews (profile_id, quarter, ratings, comments, written_by) values (stf, '2099-Q1', '{"quality":3}', 'own', oth), (oth, '2099-Q1', '{"quality":3}', 'other', oth);
  insert into public.disciplinary_cases (profile_id, type, description, filed_by) values (stf, 'nte', 'Trial own', oth), (oth, 'nte', 'Trial other', oth);
  delete from public.attendance where profile_id in (stf, oth) and day = d0;
  insert into public.attendance (profile_id, day, mode, time_in) values (stf, d0, 'office', now()), (oth, d0, 'office', now());
  insert into public.leave_balances (profile_id, type_id, year, entitled) values (stf, lt, 2099, 5), (oth, lt, 2099, 5) on conflict do nothing;
  insert into public.leave_requests (profile_id, type_id, start_date, end_date, days, status, reason) values (oth, lt, d0 + 20, d0 + 20, 1, 'pending', 'Trial private reason');

  -- from here on: as Test Staff, under the app's own access rules
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  select count(*) filter (where profile_id = oth), count(*) filter (where profile_id = stf) into n, m from public.hr_records;
  r := r || E'\nP1 employment record: other person=' || n || ' (want 0), own=' || m || ' (want 1)';
  begin select count(*) into n from public.hr_private; r := r || E'\nP2 private details read straight from the table: ' || n || ' rows' || case when n > 0 then ' (BAD)' else ' (want 0)' end;
  exception when insufficient_privilege then r := r || E'\nP2 private details read straight from the table: refused (' || sqlerrm || ')'; end;
  begin e := coalesce(public.get_hr_private(oth)::text, 'nothing'); r := r || E'\nP2 private details of the other person: ' || case when e like '%OTHER%' then 'SHOWN (BAD)' else 'nothing shown (' || left(e, 40) || ')' end;
  exception when others then r := r || E'\nP2 private details of the other person refused: ' || sqlerrm; end;
  begin e := coalesce(public.get_hr_private(stf)::text, 'nothing'); r := r || E'\nP2 own private details: ' || case when e like '%OWN-SSS%' then 'shown (want shown)' else 'NOT shown (BAD): ' || left(e, 60) end;
  exception when others then r := r || E'\nP2 own private details refused (BAD): ' || sqlerrm; end;
  begin select count(*) into n from public.hr_notes; r := r || E'\nP3 HR notes read straight from the table: ' || n || ' rows' || case when n > 0 then ' (BAD)' else ' (want 0)' end;
  exception when insufficient_privilege then r := r || E'\nP3 HR notes read straight from the table: refused (' || sqlerrm || ')'; end;
  begin select count(*) into n from public.get_hr_notes(oth); r := r || E'\nP3 HR notes about the other person: ' || n || case when n > 0 then ' SHOWN (BAD)' else ' (want 0)' end;
  exception when others then r := r || E'\nP3 HR notes about the other person refused: ' || sqlerrm; end;
  begin select count(*) into n from public.get_hr_notes(stf); r := r || E'\nP3 HR notes about themselves: ' || n || case when n > 0 then ' SHOWN (BAD)' else ' (want 0: HR notes are for HR and the Leader)' end;
  exception when others then r := r || E'\nP3 HR notes about themselves refused: ' || sqlerrm; end;

  select count(*) filter (where profile_id = oth), count(*) filter (where profile_id = stf) into n, m from public.reviews;
  r := r || E'\nP4 quarterly reviews: other person=' || n || ' (want 0), own=' || m || ' (want 1)';
  begin perform public.performance_snapshot(oth, mth); r := r || E'\nP4 performance numbers of the other person: SHOWN (BAD)';
  exception when others then r := r || E'\nP4 performance numbers of the other person refused: ' || sqlerrm; end;
  begin perform public.performance_snapshot(stf, mth); r := r || E'\nP4 own performance numbers: shown (want shown)';
  exception when others then r := r || E'\nP4 own performance numbers refused (BAD): ' || sqlerrm; end;
  r := r || E'\nP4 may see the other person''s performance=' || public.can_see_performance(oth) || ' (want false), employment=' || public.can_view_employment(oth) || ' (want false), attendance=' || public.can_see_attendance(oth) || ' (want false)';

  select count(*) filter (where profile_id = oth), count(*) filter (where profile_id = stf) into n, m from public.disciplinary_cases;
  r := r || E'\nP5 disciplinary records: other person=' || n || ' (want 0), own=' || m || ' (want 1)';
  select count(*) filter (where profile_id = oth), count(*) filter (where profile_id = stf) into n, m from public.attendance where day = d0;
  r := r || E'\nP6 attendance today: other person=' || n || ' (want 0), own=' || m || ' (want 1)';
  select count(*) filter (where profile_id = oth), count(*) filter (where profile_id = stf) into n, m from public.leave_balances where year = 2099;
  r := r || E'\nP7 leave balances: other person=' || n || ' (want 0), own=' || m || ' (want 1)';
  select count(*) into n from public.leave_requests where profile_id = oth and reason = 'Trial private reason';
  r := r || E'\nP7 the other person''s leave request not yet approved, with its reason: ' || n || ' (want 0)';
  begin select count(*) into n from public.leave_summary(oth, 2099); r := r || E'\nP7 leave summary of the other person: ' || n || ' rows' || case when n > 0 then ' (BAD)' else ' (want 0)' end;
  exception when others then r := r || E'\nP7 leave summary of the other person refused: ' || sqlerrm; end;
  begin select count(*) into n from public.employee_documents; r := r || E'\nP8 employee documents: ' || n || case when n > 0 then ' (BAD)' else ' (want 0)' end;
  exception when insufficient_privilege then r := r || E'\nP8 employee documents: refused (' || sqlerrm || ')'; end;
  select count(*) into n from public.notifications where profile_id <> stf;
  r := r || E'\nP9 other people''s notifications: ' || n || ' (want 0)';
  begin select count(*) into n from public.audit_log; r := r || E'\nP10 audit log rows: ' || n || case when n > 0 then ' (BAD)' else ' (want 0)' end;
  exception when insufficient_privilege then r := r || E'\nP10 audit log: refused (' || sqlerrm || ')'; end;
  -- what Staff CAN see of others: the directory
  select count(*) into n from public.profiles where id = oth;
  r := r || E'\nP11 directory line of the other person (name, position, department, work email, work phone): ' || n || ' (want 1, by design)';
  execute 'reset role';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
