-- Database test: "no time-in and no leave = at work"; late, undertime and absences are not counted
-- (migrations 20261210000037 and 20261210000038, owner decisions 10 Dec 2026).
-- Run:  bash scripts/db-test.sh scripts/db-tests/at-work.sql
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched.
-- Uses the TEST- accounts only (switched on just inside the trial). Every line must match its "(want …)".
do $$
declare stf uuid; hr uuid; mgr uuid; ldr uuid; r text := ''; e text; n int; m int; att uuid; snap jsonb; dash jsonb;
  d0 date := public.manila_now()::date;                 -- today: made a working day below
  d_off date := d0 + 1;                                 -- made a day outside the company's working week
  d_hol date := d0 + 2;                                 -- made a holiday
  d_leave date := d0 + 3;                               -- approved leave
  d_pend date := d0 + 4;                                -- leave asked for but not approved
  base jsonb := '{"name":"Test Staff","employee_id":"TEST-STF","employment_status":"regular","work_setup":"office"}';
  function_gone text;
begin
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into hr from public.profiles where employee_id = 'TEST-HR';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  update public.profiles set active = true where id in (stf, hr, mgr, ldr);        -- only inside this trial run
  update public.app_settings set value = 'false'::jsonb where key = 'selfie_required';
  update public.app_settings set value = (select jsonb_agg(x) from generate_series(1, 7) x where x <> extract(isodow from d_off)::int) where key = 'work_days';
  delete from public.holidays where day between d0 and d0 + 6;
  insert into public.holidays (day, name, kind) select d_hol, 'Trial holiday', kind from public.holidays limit 1;
  delete from public.leave_requests where profile_id = stf;
  delete from public.attendance where profile_id = stf;
  update public.hr_records set shift_start = null, shift_end = null, shift_days = null, start_date = null, end_date = null where profile_id = stf;
  insert into public.leave_requests (profile_id, type_id, start_date, end_date, days, status)
    select stf, id, d_leave, d_leave, 1, 'approved' from public.leave_types limit 1;
  insert into public.leave_requests (profile_id, type_id, start_date, end_date, days, status)
    select stf, id, d_pend, d_pend, 1, 'pending' from public.leave_types limit 1;

  -- A1 which days count as "at work" for a person whose hours HR has not typed
  r := r || E'\nA1 working day=' || public.expected_at_work(stf, d0) || ' (want true)'
         || ' day off=' || public.expected_at_work(stf, d_off) || ' (want false)'
         || ' holiday=' || public.expected_at_work(stf, d_hol) || ' (want false)'
         || ' approved leave=' || public.expected_at_work(stf, d_leave) || ' (want false)'
         || ' leave not approved=' || public.expected_at_work(stf, d_pend) || ' (want true)';

  -- A2 the person's own working days (typed by HR) win over the company week; a holiday still wins over both
  update public.hr_records set shift_start = '09:00', shift_end = '18:00', shift_days = array[extract(isodow from d_off)::int, extract(isodow from d_hol)::int] where profile_id = stf;
  get diagnostics n = row_count;
  r := r || E'\nA2 own days: rows=' || n || ' their day=' || public.expected_at_work(stf, d_off) || ' (want true)'
         || ' not their day=' || public.expected_at_work(stf, d0) || ' (want false)'
         || ' their day but holiday=' || public.expected_at_work(stf, d_hol) || ' (want false)';
  update public.hr_records set shift_start = null, shift_end = null, shift_days = null where profile_id = stf;

  -- A3 before the start date, after the end date, and a switched-off account
  update public.hr_records set start_date = d0 + 1 where profile_id = stf;
  r := r || E'\nA3 before start date=' || public.expected_at_work(stf, d0) || ' (want false)';
  update public.hr_records set start_date = null, end_date = d0 - 1 where profile_id = stf;
  r := r || ' after end date=' || public.expected_at_work(stf, d0) || ' (want false)';
  update public.hr_records set end_date = null where profile_id = stf;
  update public.profiles set active = false where id = stf;
  r := r || ' switched off=' || public.expected_at_work(stf, d0) || ' (want false)';
  update public.profiles set active = true where id = stf;

  -- A4 who may see the list. HR and a Leader: everyone. Staff: only themselves. Not signed in: nobody.
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  select count(*), count(*) filter (where x = stf) into n, m from public.at_work_without_time_in(d0) x;
  r := r || E'\nA4 HR sees ' || n || ' people, test staff in it=' || m || ' (want 1)';
  r := r || ' same as all expected=' || (n = (select count(*) from public.profiles p where public.expected_at_work(p.id, d0) and not exists (select 1 from public.attendance a where a.profile_id = p.id and a.day = d0))) || ' (want true)';
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  r := r || ' Leader sees ' || (select count(*) from public.at_work_without_time_in(d0)) || ' (want ' || n || ')';
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  select count(*), count(*) filter (where x = stf) into n, m from public.at_work_without_time_in(d0) x;
  r := r || E'\nA4 staff sees ' || n || ' (want 1), is self=' || m || ' (want 1)';
  r := r || ' staff on leave day sees ' || (select count(*) from public.at_work_without_time_in(d_leave)) || ' (want 0)';
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  r := r || E'\nA4 Manager sees test staff=' || (select count(*) from public.at_work_without_time_in(d0) x where x = stf)
         || ' (want ' || case when public.is_manager_of(stf) then 1 else 0 end || ', by team)';
  perform set_config('request.jwt.claims', '', true);
  r := r || ' not signed in sees ' || (select count(*) from public.at_work_without_time_in(d0)) || ' (want 0)';
  r := r || E'\nA4 app may call list=' || has_function_privilege('authenticated', 'public.at_work_without_time_in(date)', 'execute') || ' (want true)'
         || ' visitor may call list=' || has_function_privilege('anon', 'public.at_work_without_time_in(date)', 'execute') || ' (want false)'
         || ' app may call inner check=' || has_function_privilege('authenticated', 'public.expected_at_work(uuid,date)', 'execute') || ' (want false)';

  -- A5 a real time in and time out, with hours typed 9:00 am to 6:00 pm: stored, and no late or undertime kept
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.save_employee(stf, base || jsonb_build_object('shift_start', '09:00', 'shift_end', '18:00', 'shift_days', jsonb_build_array(extract(isodow from d0)::int), 'shift_grace', '10'));
  select shift_start::text || '-' || shift_end::text || ' days=' || shift_days::text into e from public.hr_records where profile_id = stf;
  r := r || E'\nA5 hours saved ' || e || ' (want 09:00:00-18:00:00 and today''s day number ' || extract(isodow from d0)::int || ')';
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.time_in(jsonb_build_object('mode', 'office', 'queued', true, 'device_time', now() - interval '3 minutes'));
  perform public.time_out(jsonb_build_object('queued', true, 'device_time', now() - interval '1 minute'));
  select id, 'in=' || (time_in is not null) || ' out=' || (time_out is not null)
         || ' late=' || coalesce(to_jsonb(a) ->> 'late_minutes', 'gone') || ' under=' || coalesce(to_jsonb(a) ->> 'undertime_minutes', 'gone')
    into att, e from public.attendance a where profile_id = stf and day = d0;
  r := r || E'\nA5 time in/out ' || coalesce(e, 'NO ROW (BAD)') || ' (want in=true out=true, late and under 0 or gone)';
  r := r || ' still in at-work list=' || (select count(*) from public.at_work_without_time_in(d0)) || ' (want 0: has a time-in now)';

  -- A6 an HR correction still works and keeps no late or undertime
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.correct_attendance(att, jsonb_build_object('time_in', (d0::text || ' 10:30+08')::timestamptz, 'time_out', (d0::text || ' 11:00+08')::timestamptz), 'Trial correction');
  select 'in=' || to_char(time_in at time zone 'Asia/Manila', 'HH24:MI') || ' out=' || to_char(time_out at time zone 'Asia/Manila', 'HH24:MI') || ' corrected=' || corrected
         || ' late=' || coalesce(to_jsonb(a) ->> 'late_minutes', 'gone') || ' under=' || coalesce(to_jsonb(a) ->> 'undertime_minutes', 'gone')
    into e from public.attendance a where id = att;
  r := r || E'\nA6 correction ' || e || ' (want in=10:30 out=11:00 corrected=true, late and under 0 or gone)';
  begin perform public.correct_attendance(att, jsonb_build_object('time_out', (d0::text || ' 09:00+08')::timestamptz), 'Trial'); r := r || ' out before in: ALLOWED (BAD)';
  exception when others then r := r || ' out before in refused: ' || sqlerrm; end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.correct_attendance(att, '{}'::jsonb, 'Trial by staff'); r := r || E'\nA6 staff correction: ALLOWED (BAD)';
  exception when others then r := r || E'\nA6 staff correction refused: ' || sqlerrm; end;

  -- A7 Performance and Dashboard numbers
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  snap := public.performance_snapshot(stf, date_trunc('month', d0)::date);
  r := r || E'\nA7 performance lates=' || coalesce(snap ->> 'lates', 'gone') || ' late minutes=' || coalesce(snap ->> 'late_minutes', 'gone')
         || ' undertime=' || coalesce(snap ->> 'undertime_minutes', 'gone') || ' absences=' || coalesce(snap ->> 'absences', 'gone') || ' (want each 0 or gone)'
         || ' outside location=' || coalesce(snap ->> 'outside_location', 'MISSING (BAD)') || ' tasks done=' || coalesce(snap ->> 'tasks_completed', 'MISSING (BAD)');
  dash := public.dashboard_counts('all');
  select count(*) into n from public.at_work_without_time_in(d0);
  r := r || E'\nA7 dashboard at work=' || coalesce(dash #>> '{attendance,at_work}', dash ->> 'at_work', 'MISSING (BAD)') || ' (want ' || n || ')'
         || ' old name=' || coalesce(dash #>> '{attendance,not_in}', dash ->> 'not_in', 'gone') || ' (want ' || n || ' or gone)';

  -- A8 the old late and undertime workings are gone; hours can still be cleared
  select count(*) into n from pg_proc where pronamespace = 'public'::regnamespace and proname in ('late_minutes_for', 'undertime_minutes_for', 'no_lateness_day');
  r := r || E'\nA8 old late/undertime workings left=' || n || ' (want 0)';
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  perform public.save_employee(stf, base || '{"shift_start":"","shift_end":""}');
  select coalesce(shift_start::text, 'null') || '/' || coalesce(shift_days::text, 'null') into e from public.hr_records where profile_id = stf;
  r := r || ' hours cleared=' || e || ' (want null/null)';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
