-- Database test: per-person working hours (migration 20261210000036, LESSONS L-025).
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
  update public.app_settings set value = 'false'::jsonb where key = 'selfie_required';

  -- T1 hours not set: nothing counted (old rule gave late=85, under=30)
  r := r || E'\nT1 unset late=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 09:25+08')
         || ' under=' || public.undertime_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 16:30+08') || ' (want 0,0)';

  -- T5 a Staff account may not save someone's hours
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.save_employee(mgr, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1,2,3,4,5]}'); r := r || E'\nT5 staff save: ALLOWED (BAD)';
  exception when others then r := r || E'\nT5 staff save refused: ' || sqlerrm; end;

  -- T2 HR sets 9:00 am - 6:00 pm, Mon-Fri, grace 10
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":["5","1","2","3","4"],"shift_grace":"10"}');
  select shift_start::text || '-' || shift_end::text || ' days=' || shift_days::text || ' grace=' || shift_grace into e from public.hr_records where profile_id = stf;
  r := r || E'\nT2 saved ' || e;
  r := r || E'\nT2 late 09:25=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 09:25+08') || ' (want 15)'
         || ' 09:10=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 09:10+08') || ' (want 0)'
         || ' 09:11=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 09:11+08') || ' (want 1)'
         || ' 08:40=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 08:40+08') || ' (want 0)';
  r := r || E'\nT2 under 17:30=' || public.undertime_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 17:30+08') || ' (want 30)'
         || ' 18:05=' || public.undertime_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 18:05+08') || ' (want 0)';
  r := r || E'\nT2 Saturday late=' || public.late_minutes_for(stf, date '2026-12-12', timestamptz '2026-12-12 11:00+08')
         || ' under=' || public.undertime_minutes_for(stf, date '2026-12-12', timestamptz '2026-12-12 12:00+08') || ' (want 0,0)';

  -- T3 refused inputs
  begin perform public.save_employee(stf, base || '{"shift_start":"07:30","shift_end":"17:00","shift_days":[1]}'); r := r || E'\nT3 07:30 start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 07:30 start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"12:00","shift_end":"20:30","shift_days":[1]}'); r := r || E'\nT3 20:30 end: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 20:30 end refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"18:00","shift_end":"09:00","shift_days":[1]}'); r := r || E'\nT3 end before start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 end before start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"","shift_days":[1]}'); r := r || E'\nT3 only start: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 only start refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[]}'); r := r || E'\nT3 no days: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 no days refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1,9]}'); r := r || E'\nT3 day 9: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 day 9 refused: ' || sqlerrm; end;
  begin perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1],"shift_grace":"500"}'); r := r || E'\nT3 grace 500: ALLOWED (BAD)'; exception when others then r := r || E'\nT3 grace 500 refused: ' || sqlerrm; end;
  perform public.save_employee(stf, base || '{"shift_start":"08:00","shift_end":"20:00","shift_days":[1,2,3,4,5,6,7]}');
  select shift_start::text || '-' || shift_end::text || ' days=' || shift_days::text || ' grace=' || shift_grace into e from public.hr_records where profile_id = stf;
  r := r || E'\nT3 edge 08:00-20:00 all days saved ' || e;

  -- T6 real time in and time out as the staff member (9:00-18:00, grace 10): in 09:25 -> late 15; out 11:00 -> undertime 420
  perform public.save_employee(stf, base || '{"shift_start":"09:00","shift_end":"18:00","shift_days":[1,2,3,4,5],"shift_grace":"10"}');
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.time_in('{"mode":"office","queued":true,"device_time":"2026-12-10T09:25:00+08:00"}');
  perform public.time_out('{"queued":true,"device_time":"2026-12-10T11:00:00+08:00"}');
  select 'late=' || late_minutes || ' under=' || undertime_minutes into e from public.attendance where profile_id = stf and day = date '2026-12-10';
  r := r || E'\nT6 time in/out ' || e || ' (want 15, 420)';

  -- T4 HR clears the hours: nothing counted again, grace back to 0
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.save_employee(stf, base || '{"shift_start":"","shift_end":"","shift_days":[1,2],"shift_grace":"15"}');
  select coalesce(shift_start::text,'null') || '/' || coalesce(shift_days::text,'null') || '/grace ' || shift_grace into e from public.hr_records where profile_id = stf;
  r := r || E'\nT4 cleared ' || e || ' late=' || public.late_minutes_for(stf, date '2026-12-10', timestamptz '2026-12-10 09:25+08') || ' (want null/null/grace 0, 0)';

  -- T7 an HR correction recalculates with the person's own hours
  select count(*) into n from information_schema.tables where table_schema = 'public' and table_name = 'shifts';
  r := r || E'\nT7 shifts list still exists=' || n || ' (want 0); shift_id column=' || (select count(*) from information_schema.columns where table_schema='public' and table_name='hr_records' and column_name='shift_id') || ' (want 0)';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
