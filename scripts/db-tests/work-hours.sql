-- Database test: per-person working hours typed by HR (migration 20261210000036; grace and late counting removed in 20261210000037).
-- Run:  bash scripts/db-test.sh scripts/db-tests/work-hours.sql
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched.
-- Uses the TEST- accounts only (switched on just inside the trial). Every line must match its "(want …)".
do $$
declare stf uuid; hr uuid; mgr uuid; r text := ''; e text; n int;
  base jsonb := '{"name":"Test Staff","employee_id":"TEST-STF","employment_status":"regular","work_setup":"office"}';
begin
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into hr from public.profiles where employee_id = 'TEST-HR';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  update public.profiles set active = true where id in (stf, hr);          -- only inside this trial run

  -- T5 a Staff account may not save someone's hours
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.save_employee(mgr, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1,2,3,4,5]}'); r := r || E'\nT5 staff save: ALLOWED (BAD)';
  exception when others then r := r || E'\nT5 staff save refused: ' || sqlerrm; end;

  -- T2 HR sets 9:00 am - 6:00 pm, Mon-Fri (days may arrive as text and in any order)
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":["5","1","2","3","4"]}');
  select shift_start::text || '-' || shift_end::text || ' days=' || shift_days::text into e from public.hr_records where profile_id = stf;
  r := r || E'\nT2 saved ' || e || ' (want 09:00:00-18:00:00 days={1,2,3,4,5})';

  -- T3 refused inputs
  begin perform public.save_employee(stf, base || '{"shift_start":"07:30","shift_end":"17:00","shift_days":[1]}'); r := r || E'\nT3 07:30 start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 07:30 start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"12:00","shift_end":"20:30","shift_days":[1]}'); r := r || E'\nT3 20:30 end: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 20:30 end refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"18:00","shift_end":"09:00","shift_days":[1]}'); r := r || E'\nT3 end before start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 end before start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"","shift_days":[1]}'); r := r || E'\nT3 only start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 only start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[]}'); r := r || E'\nT3 no days: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 no days refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1,9]}'); r := r || E'\nT3 day 9: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 day 9 refused: ' || sqlerrm; end;
  perform public.save_employee(stf, base || '{"shift_start":"08:00","shift_end":"20:00","shift_days":[1,2,3,4,5,6,7]}');
  select shift_start::text || '-' || shift_end::text || ' days=' || shift_days::text into e from public.hr_records where profile_id = stf;
  r := r || E'\nT3 edge 08:00-20:00 all days saved ' || e || ' (want 08:00:00-20:00:00 days={1,2,3,4,5,6,7})';

  -- T4 HR clears the hours: the working days are cleared with them
  perform public.save_employee(stf, base || '{"shift_start":"","shift_end":"","shift_days":[1,2]}');
  select coalesce(shift_start::text,'null') || '/' || coalesce(shift_days::text,'null') into e from public.hr_records where profile_id = stf;
  r := r || E'\nT4 cleared ' || e || ' (want null/null)';

  -- T7 the old shift list stays gone
  select count(*) into n from information_schema.tables where table_schema = 'public' and table_name = 'shifts';
  r := r || E'\nT7 shifts list still exists=' || n || ' (want 0); shift_id column=' || (select count(*) from information_schema.columns where table_schema='public' and table_name='hr_records' and column_name='shift_id') || ' (want 0)';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
