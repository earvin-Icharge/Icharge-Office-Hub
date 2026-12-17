-- Database test for version 1.0.18 (owner's request, 14 Dec 2026): the customer's UID on a customer service case, and the
-- last update and latest note the case list shows.
-- Run:  bash scripts/db-test.sh scripts/db-tests/cs-table.sql      (before the migration is applied: PRE=supabase/migrations/20261214000059_cs_table_view.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): for the length of the trial new cases take their number from a
-- made-up counter that counts down from -100, and the made-up issue is number -1. Line N1 proves no real number was used.
do $$
declare cs uuid; ldr uuid; hr uuid; mgr uuid; v_case uuid; v_old uuid; v_issue uuid; r text := ''; e text; u text; n int; s1 bigint; s2 bigint; t0 timestamptz; t1 timestamptz;
  long text := repeat('X', 41);
begin
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into hr from public.profiles where employee_id = 'TEST-HR';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  update public.profiles set active = true where id in (cs, ldr, hr, mgr);                     -- only inside this trial run
  -- The trial needs a head for the department the made-up issue goes to. Who heads a real department can change at any time
  -- (it did: line T8 failed on 17 Dec 2026), so the trial names its own head, also undone with the trial.
  update public.departments set head_id = mgr where id = (select department_id from public.issue_types where name like 'Kiosk offline%');
  select last_value into s1 from public.issues_ref_seq;  select last_value into s2 from public.cs_cases_ref_seq;
  create sequence public.zz_trial_case_numbers increment by -1 minvalue -100000 maxvalue -100 start with -100;
  alter table public.cs_cases alter column ref set default nextval('public.zz_trial_case_numbers');

  -- T1 a new case keeps the UID in capitals with no spaces, however it was typed
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  v_case := public.create_case(jsonb_build_object('channel', 'hotline', 'type_code', 'deposit_not_refunded', 'customer_name', 'TEST customer', 'customer_mobile', '09170000000',
    'customer_uid', ' u000 57843 ', 'order_no', 'TEST-ORDER-1', 'kiosk_id', 'test-k1', 'location', '', 'amount', '399', 'business', 'icharge', 'message', 'TEST pending 399 refund', 'owner_id', ''));
  select customer_uid into u from public.cs_cases where id = v_case;
  r := r || E'\nT1 UID typed " u000 57843 " is kept as: ' || coalesce(u, 'none') || case when u = 'U00057843' then '' else ' (BAD, want U00057843)' end;
  select ref into n from public.cs_cases where id = v_case;
  r := r || E'\nT1 the made-up case took a made-up number: ' || n || case when n <= -100 then '' else ' (BAD)' end;

  -- T2 the list view shows the owner the UID, the customer's words as the latest note, and a last update
  select customer_uid, last_note into u, e from public.cs_cases_v where id = v_case;
  r := r || E'\nT2 the owner sees UID / latest note: ' || coalesce(u, 'none') || ' / ' || coalesce(e, 'none') || case when u = 'U00057843' and e = 'TEST pending 399 refund' then '' else ' (BAD)' end;
  select last_at into t0 from public.cs_cases_v where id = v_case;
  r := r || E'\nT2 last update is set: ' || (t0 is not null)::text || case when t0 is not null then '' else ' (BAD)' end;

  -- T3 a UID longer than 40 characters is refused, on a new case and on a change
  begin
    perform public.create_case(jsonb_build_object('channel', 'hotline', 'type_code', 'question', 'customer_uid', long));
    r := r || E'\nT3 a 41-character UID on a new case: accepted (BAD)';
  exception when others then r := r || E'\nT3 a 41-character UID on a new case is refused: ' || sqlerrm || case when sqlerrm like 'The customer UID is too long%' then '' else ' (BAD)' end; end;
  begin
    perform public.set_case_uid(v_case, long);
    r := r || E'\nT3 a 41-character UID on a change: accepted (BAD)';
  exception when others then r := r || E'\nT3 a 41-character UID on a change is refused: ' || sqlerrm || case when sqlerrm like 'The customer UID is too long%' then '' else ' (BAD)' end; end;

  -- T4 the owner corrects the UID: saved, written on the trail, and a trail line is not a "note"
  perform public.set_case_uid(v_case, 'u00011327');
  select customer_uid, last_note into u, e from public.cs_cases_v where id = v_case;
  r := r || E'\nT4 corrected UID / latest note: ' || coalesce(u, 'none') || ' / ' || coalesce(e, 'none') || case when u = 'U00011327' and e = 'TEST pending 399 refund' then '' else ' (BAD)' end;
  select text into e from public.cs_case_events where case_id = v_case and kind = 'system' and text like 'Customer UID%';
  r := r || E'\nT4 trail line: ' || coalesce(e, 'none') || case when e = 'Customer UID set to U00011327' then '' else ' (BAD)' end;
  select count(*) into n from public.cs_case_events where case_id = v_case;
  perform public.set_case_uid(v_case, ' U00011327');
  r := r || E'\nT4 the same UID again adds no trail line: ' || ((select count(*) from public.cs_case_events where case_id = v_case) = n)::text || case when (select count(*) from public.cs_case_events where case_id = v_case) = n then '' else ' (BAD)' end;

  -- T5 a note by the owner becomes the latest note
  perform public.add_case_message(v_case, 'note', 'TEST follow up with the payment provider', null);
  select last_note into e from public.cs_cases_v where id = v_case;
  r := r || E'\nT5 latest note after a note: ' || coalesce(e, 'none') || case when e = 'TEST follow up with the payment provider' then '' else ' (BAD)' end;

  -- T6 a Leader sees the case and its UID
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  select customer_uid into u from public.cs_cases_v where id = v_case;
  r := r || E'\nT6 a Leader sees the UID: ' || coalesce(u, 'none') || case when u = 'U00011327' then '' else ' (BAD)' end;

  -- T7 someone outside Customer service sees no case, and cannot change the UID
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  select count(*) into n from public.cs_cases_v where id = v_case;
  r := r || E'\nT7 HR sees the case: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  begin
    perform public.set_case_uid(v_case, 'U1');
    r := r || E'\nT7 HR changes the UID: accepted (BAD)';
  exception when others then r := r || E'\nT7 HR changing the UID is refused: ' || sqlerrm || case when sqlerrm = 'Only the case owner or the CS lead can do this.' then '' else ' (BAD)' end; end;

  -- T8 a person who sees the case only through its issue (the department it was handed to) does not get the customer's UID
  insert into public.issues (ref, type_id, business, title, source, reported_by, respond_due, fix_due)
  values (-1, (select id from public.issue_types where name like 'Kiosk offline%'), 'icharge', 'TEST issue', 'customer_service', cs, now() + interval '1 hour', now() + interval '1 day') returning id into v_issue;
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  perform public.send_case_to_ops(v_case, v_issue);
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  select count(*) into n from public.cs_cases_v where id = v_case;
  select customer_uid, customer_name into u, e from public.cs_cases_v where id = v_case;
  r := r || E'\nT8 the department head sees the case / UID / name: ' || n || ' / ' || coalesce(u, 'hidden') || ' / ' || coalesce(e, 'none')
         || case when n = 1 and u is null and e is distinct from 'TEST customer' then '' else ' (BAD, want 1 / hidden / a masked name)' end;

  -- T9 the table itself refuses a UID in small letters or with a space (so a search always finds it)
  begin
    insert into public.cs_cases (ref, channel, type_code, owner_id, customer_uid) values (-2, 'hotline', 'question', cs, 'u1 2');
    r := r || E'\nT9 a UID with small letters and a space, written straight to the table: accepted (BAD)';
  exception when check_violation then r := r || E'\nT9 a UID with small letters and a space is refused by the table: yes'; end;

  -- T10 the yearly clean-up of old cases takes the UID off with the name and the mobile
  insert into public.cs_cases (ref, channel, type_code, owner_id, customer_name, customer_mobile, customer_uid, status, created_at, solved_at)
  values (-3, 'hotline', 'question', cs, 'TEST old customer', '09170000001', 'U00000001', 'solved', now() - interval '30 years', now() - interval '30 years') returning id into v_old;
  perform public.run_cs_anonymize();
  select coalesce(customer_uid, 'gone') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where id = v_old;
  r := r || E'\nT10 a 30-year-old case after the clean-up, UID / name: ' || e || case when e = 'gone / gone' then '' else ' (BAD)' end;
  select customer_uid into u from public.cs_cases where id = v_case;
  r := r || E'\nT10 today''s case keeps its UID: ' || coalesce(u, 'none') || case when u = 'U00011327' then '' else ' (BAD)' end;

  r := r || E'\nN1 real numbers used up: issues=' || ((select last_value from public.issues_ref_seq) - s1) || ' cases=' || ((select last_value from public.cs_cases_ref_seq) - s2)
         || case when (select last_value from public.issues_ref_seq) = s1 and (select last_value from public.cs_cases_ref_seq) = s2 then '' else ' (BAD, want 0 and 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
