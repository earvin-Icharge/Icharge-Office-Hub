-- Database test: a customer service case handed over for a kiosk problem names the department in full,
-- with the name the department has in Settings (owner's request, 10 Dec 2026: no more "Ops").
-- Run:  bash scripts/db-test.sh scripts/db-tests/cs-handover-name.sql
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial, so the test rows carry their own numbers (-1, -2) and the hand-over links
-- an issue made here: no real case or issue number is used up (LESSONS L-037).
do $$
declare cs uuid; v_case uuid; v_issue uuid; r text := ''; e text; n text; s1 bigint; s2 bigint;
begin
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id = cs;                     -- only inside this trial run
  select name into n from public.departments where code = 'ops';
  select last_value into s1 from public.issues_ref_seq;  select last_value into s2 from public.cs_cases_ref_seq;
  insert into public.issues (ref, type_id, business, title, source, reported_by, respond_due, fix_due)
  values (-1, (select id from public.issue_types where name like 'Kiosk offline%'), 'icharge', 'TEST issue', 'customer_service', cs, now() + interval '1 hour', now() + interval '1 day') returning id into v_issue;
  insert into public.cs_cases (ref, channel, customer_name, kiosk_id, type_code, owner_id) values (-1, 'hotline', 'TEST customer', 'TEST-K1', 'kiosk_problem', cs) returning id into v_case;
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  perform public.send_case_to_ops(v_case, v_issue);
  select text into e from public.cs_case_events where case_id = v_case and kind = 'handoff';
  r := r || E'\nH1 history line: ' || coalesce(e, 'none') || case when e = 'Sent to ' || n || ' as issue ISS--1' then '' else ' (BAD, want "Sent to ' || n || ' as issue ISS-…")' end;
  r := r || E'\nH1 no short form left: ' || (e !~ '\mOps\M')::text || case when e ~ '\mOps\M' then ' (BAD)' else '' end;

  -- H2 the name follows Settings: after a rename, the next hand-over uses the new name
  update public.departments set name = 'Renamed for the test' where code = 'ops';
  insert into public.cs_cases (ref, channel, customer_name, kiosk_id, type_code, owner_id) values (-2, 'hotline', 'TEST customer 2', 'TEST-K2', 'kiosk_problem', cs) returning id into v_case;
  perform public.send_case_to_ops(v_case, v_issue);
  select text into e from public.cs_case_events where case_id = v_case and kind = 'handoff';
  r := r || E'\nH2 after a rename: ' || coalesce(e, 'none') || case when e = 'Sent to Renamed for the test as issue ISS--1' then '' else ' (BAD)' end;
  select status into e from public.cs_cases where id = v_case;
  r := r || E'\nH3 case status=' || e || case when e = 'sent_to_ops' then '' else ' (BAD, want sent_to_ops)' end;
  r := r || E'\nH4 real numbers used up: issues=' || ((select last_value from public.issues_ref_seq) - s1) || ' cases=' || ((select last_value from public.cs_cases_ref_seq) - s2)
         || case when (select last_value from public.issues_ref_seq) = s1 and (select last_value from public.cs_cases_ref_seq) = s2 then '' else ' (BAD, want 0 and 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
