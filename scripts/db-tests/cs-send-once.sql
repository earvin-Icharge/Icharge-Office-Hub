-- Database test for version 1.0.28 (owner's report, 17 Dec 2026: one note on a customer service case was saved three times):
-- a case message sent twice with the same one-time key is saved once.
-- Run:  bash scripts/db-test.sh scripts/db-tests/cs-send-once.sql   (before the migration is applied: PRE=supabase/migrations/20261217000082_case_message_once.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): for the length of the trial new cases take their number from a
-- made-up counter that counts down from -100. Line N1 proves no real number was used.
do $$
declare cs uuid; ldr uuid; v_case uuid; v_other uuid; k1 uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); k3 uuid := gen_random_uuid();
  r text := ''; e text; n int; m int; s2 bigint; t0 timestamptz; t1 timestamptz;
begin
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  update public.profiles set active = true where id in (cs, ldr);                              -- only inside this trial run
  select last_value into s2 from public.cs_cases_ref_seq;
  create sequence public.zz_trial_case_numbers increment by -1 minvalue -100000 maxvalue -100 start with -100;
  alter table public.cs_cases alter column ref set default nextval('public.zz_trial_case_numbers');

  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  v_case := public.create_case(jsonb_build_object('channel', 'hotline', 'type_code', 'question', 'customer_name', 'TEST customer', 'customer_mobile', '09170000000',
    'customer_uid', '', 'order_no', '', 'kiosk_id', '', 'location', '', 'amount', '', 'business', 'icharge', 'message', 'TEST send once', 'owner_id', ''));
  v_other := public.create_case(jsonb_build_object('channel', 'hotline', 'type_code', 'question', 'customer_name', 'TEST customer 2', 'customer_mobile', '09170000001',
    'customer_uid', '', 'order_no', '', 'kiosk_id', '', 'location', '', 'amount', '', 'business', 'icharge', 'message', 'TEST send once, other case', 'owner_id', ''));
  select count(*) into m from public.cs_case_events where case_id = v_case;

  -- M1 the same form sent three times (one key): saved once, no error for the later ones
  begin
    perform public.add_case_message(v_case, 'note', 'TEST the refund was sent', null, k1);
    perform public.add_case_message(v_case, 'note', 'TEST the refund was sent', null, k1);
    perform public.add_case_message(v_case, 'note', 'TEST the refund was sent', null, k1);
    select count(*) into n from public.cs_case_events where case_id = v_case and kind = 'note' and text = 'TEST the refund was sent';
    r := r || E'\nM1 one note sent three times with one key, lines saved: ' || n || case when n = 1 then '' else ' (BAD, want 1)' end;
  exception when others then r := r || E'\nM1 sending again with the same key gave an error: ' || sqlerrm || ' (BAD)'; end;

  -- M2 the same words typed again on purpose (a new form, a new key) are saved
  perform public.add_case_message(v_case, 'note', 'TEST the refund was sent', null, k2);
  select count(*) into n from public.cs_case_events where case_id = v_case and kind = 'note' and text = 'TEST the refund was sent';
  r := r || E'\nM2 the same words again with a new key, lines now: ' || n || case when n = 2 then '' else ' (BAD, want 2)' end;

  -- M3 a page that sends no key (the pages live before this version) saves as before, each time
  perform public.add_case_message(p_case => v_case, p_kind => 'note', p_text => 'TEST old page', p_quick => null);
  perform public.add_case_message(v_case, 'note', 'TEST old page');
  select count(*) into n from public.cs_case_events where case_id = v_case and text = 'TEST old page' and client_key is null;
  r := r || E'\nM3 two sends without a key, lines saved: ' || n || case when n = 2 then '' else ' (BAD, want 2)' end;

  -- M4 a key counts inside its own case only: the same key on another case is saved there
  perform public.add_case_message(v_other, 'note', 'TEST other case', null, k1);
  select count(*) into n from public.cs_case_events where case_id = v_other and text = 'TEST other case';
  r := r || E'\nM4 the same key on another case, lines saved there: ' || n || case when n = 1 then '' else ' (BAD, want 1)' end;

  -- M5 a reply sent twice: one line, and the first-reply time is set once and not moved by the second send
  perform public.add_case_message(v_case, 'reply', 'TEST reply to the customer', null, k3);
  select first_reply_at into t0 from public.cs_cases where id = v_case;
  perform public.add_case_message(v_case, 'reply', 'TEST reply to the customer', null, k3);
  select first_reply_at into t1 from public.cs_cases where id = v_case;
  select count(*) into n from public.cs_case_events where case_id = v_case and kind = 'reply';
  r := r || E'\nM5 a reply sent twice, lines / first-reply time set and unchanged: ' || n || ' / ' || (t0 is not null and t0 = t1)::text || case when n = 1 and t0 is not null and t0 = t1 then '' else ' (BAD, want 1 / true)' end;

  -- M6 the other rules of a message still hold: an empty message and an unknown kind are refused, with or without a key
  begin perform public.add_case_message(v_case, 'note', '   ', null, gen_random_uuid()); r := r || E'\nM6 an empty message: accepted (BAD)';
  exception when others then r := r || E'\nM6 an empty message is refused: ' || sqlerrm || case when sqlerrm = 'Write the message.' then '' else ' (BAD)' end; end;
  begin perform public.add_case_message(v_case, 'system', 'TEST', null, gen_random_uuid()); r := r || E'\nM6 an unknown kind: accepted (BAD)';
  exception when others then r := r || E'\nM6 an unknown kind is refused: ' || sqlerrm || case when sqlerrm = 'Unknown entry.' then '' else ' (BAD)' end; end;

  -- M7 somebody who cannot see the case cannot use a key to learn anything or to add a line
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from public.profiles where employee_id = 'TEST-STF'), 'role', 'authenticated')::text, true);
  begin perform public.add_case_message(v_case, 'note', 'TEST outsider', null, k1); r := r || E'\nM7 a person who cannot see the case, same key: accepted (BAD)';
  exception when others then r := r || E'\nM7 a person who cannot see the case is refused: ' || sqlerrm || case when sqlerrm = 'Case not found.' then '' else ' (BAD)' end; end;

  -- M8 who may call it; the old four-part form of the rule is gone (one rule, not two); the trail is still locked
  e := has_function_privilege('authenticated', 'public.add_case_message(uuid, text, text, uuid, uuid)', 'execute')::text || ' / '
    || has_function_privilege('anon', 'public.add_case_message(uuid, text, text, uuid, uuid)', 'execute')::text || ' / '
    || (to_regprocedure('public.add_case_message(uuid, text, text, uuid)') is null)::text;
  r := r || E'\nM8 may call it, signed-in person / visitor / old form gone: ' || e || case when e = 'true / false / true' then '' else ' (BAD, want true / false / true)' end;
  begin delete from public.cs_case_events where case_id = v_case; r := r || E'\nM8 the trail lock: open (BAD)';
  exception when others then r := r || E'\nM8 the trail is still locked: ' || sqlerrm || case when sqlerrm like 'The transaction trail cannot be changed%' then '' else ' (BAD)' end; end;

  r := r || E'\nN1 real case numbers used up: ' || ((select last_value from public.cs_cases_ref_seq) - s2) || case when (select last_value from public.cs_cases_ref_seq) = s2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
