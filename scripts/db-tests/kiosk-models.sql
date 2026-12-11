-- Database test: version 1.0.16, each kiosk's model from the back office's kiosk list (slots, and for 12 slots the screen).
-- Run:  bash scripts/db-test.sh scripts/db-tests/kiosk-models.sql
-- It runs inside a trial that is always undone. Made-up kiosks only ("TESTK-…"); TEST- accounts only. No numbered records are made.
do $$
declare ldr uuid; fin uuid; r text := ''; e text; j jsonb; got text; qsn text; n_before int; lines jsonb;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into fin from public.profiles where employee_id = 'TEST-FIN';
  update public.profiles set active = true where id in (ldr, fin);       -- only inside this trial run
  select count(*) into n_before from public.kiosk_list;
  lines := jsonb_build_array(
    jsonb_build_object('n', 2, 'sn', 'testk-04', 'slots', 4, 'screen', 0, 'site', 'Made-up place A', 'status', ' Online'),
    jsonb_build_object('n', 3, 'sn', 'TESTK-06', 'slots', 6, 'screen', 0, 'site', 'Made-up place B', 'status', 'Offline'),
    jsonb_build_object('n', 4, 'sn', 'TESTK-08', 'slots', 8, 'screen', 0, 'site', '', 'status', 'Online'),
    jsonb_build_object('n', 5, 'sn', 'TESTK-08S', 'slots', 8, 'screen', 1, 'site', '', 'status', 'Online'),
    jsonb_build_object('n', 6, 'sn', 'TESTK-12', 'slots', 12, 'screen', 0, 'site', '', 'status', 'Online'),
    jsonb_build_object('n', 7, 'sn', 'TESTK-12S', 'slots', 12, 'screen', 1, 'site', '', 'status', 'Online'),
    jsonb_build_object('n', 8, 'sn', 'TESTK-24S', 'slots', 24, 'screen', 1, 'site', '', 'status', 'something else'),
    jsonb_build_object('n', 9, 'sn', 'TESTK-00S', 'slots', 0, 'screen', 1, 'site', '', 'status', 'Offline'),
    jsonb_build_object('n', 10, 'sn', '', 'slots', 6, 'screen', 0),
    jsonb_build_object('n', 11, 'sn', 'TESTK-BAD1', 'slots', 'six', 'screen', 0),
    jsonb_build_object('n', 12, 'sn', 'TESTK-BAD2', 'slots', 6, 'screen', 2),
    jsonb_build_object('n', 13, 'sn', 'TESTK-06', 'slots', 8, 'screen', 0));

  -- M1 someone who is not a Leader is refused
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.upload_kiosk_list(lines); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nM1 Finance, uploads the kiosk list: ' || e || case when e = 'Only a Leader uploads the kiosk list.' then '' else ' (BAD)' end;
  begin perform public.kiosk_models(); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nM1 Finance, list of kiosk models: ' || e || case when e = 'Only Leaders can see the Dashboard.' then '' else ' (BAD)' end;

  -- M2 a Leader uploads: 8 good lines saved, 4 lines named, nothing else lost
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  j := public.upload_kiosk_list(lines);
  r := r || E'\nM2 read/saved/new/updated: ' || (j ->> 'read') || '/' || (j ->> 'saved') || '/' || (j ->> 'new') || '/' || (j ->> 'updated')
         || case when (j ->> 'read', j ->> 'saved', j ->> 'new', j ->> 'updated') = ('12', '8', '8', '0') then '' else ' (BAD)' end;
  got := (select string_agg((b ->> 'n') || ':' || (b ->> 'reason'), ' ' order by (b ->> 'n')::int) from jsonb_array_elements(j -> 'bad') b);
  r := r || E'\nM2 lines not saved: ' || coalesce(got, 'none') || case when got = '10:no_kiosk 11:bad_slots 12:bad_type 13:twice' then '' else ' (BAD)' end;
  r := r || E'\nM2 kiosks in the list grew by: ' || ((select count(*) from public.kiosk_list) - n_before) || case when (select count(*) from public.kiosk_list) - n_before = 8 then '' else ' (BAD)' end;

  -- M3 the model of each kind
  got := (select string_agg(kiosk_id || '=' || coalesce(model, '(none)'), ', ' order by kiosk_id) from public.kiosk_list where kiosk_id like 'TESTK-%');
  r := r || E'\nM3 models: ' || got || case when got = 'TESTK-00S=(none), TESTK-04=iCharge 4, TESTK-06=iCharge 6, TESTK-08=8 Plus, TESTK-08S=8 Plus, TESTK-12=iCharge 12, TESTK-12S=12 Pro, TESTK-24S=(none)' then '' else ' (BAD)' end;
  got := (select string_agg(kiosk_id || '=' || coalesce(online::text, 'unknown'), ', ' order by kiosk_id) from public.kiosk_list where kiosk_id in ('TESTK-04', 'TESTK-06', 'TESTK-24S'));
  r := r || E'\nM3 online as the list says: ' || got || case when got = 'TESTK-04=true, TESTK-06=false, TESTK-24S=unknown' then '' else ' (BAD)' end;
  r := r || E'\nM3 place name and who uploaded are kept: ' || (select site || ' / ' || (uploaded_by = ldr)::text from public.kiosk_list where kiosk_id = 'TESTK-04')
         || case when (select site = 'Made-up place A' and uploaded_by = ldr from public.kiosk_list where kiosk_id = 'TESTK-04') then '' else ' (BAD)' end;

  -- M4 a model given by hand wins and stays after the next upload; the same list again changes nothing; a changed line is counted
  update public.kiosk_list set model_set = '24 Pro Max' where kiosk_id = 'TESTK-24S';
  j := public.upload_kiosk_list(lines);
  r := r || E'\nM4 same list again, new/updated: ' || (j ->> 'new') || '/' || (j ->> 'updated') || case when (j ->> 'new', j ->> 'updated') = ('0', '0') then '' else ' (BAD)' end;
  r := r || E'\nM4 model given by hand stays: ' || (select model from public.kiosk_list where kiosk_id = 'TESTK-24S') || case when (select model from public.kiosk_list where kiosk_id = 'TESTK-24S') = '24 Pro Max' then '' else ' (BAD)' end;
  j := public.upload_kiosk_list(jsonb_build_array(jsonb_build_object('n', 2, 'sn', 'TESTK-12', 'slots', 12, 'screen', 1, 'site', '', 'status', 'Online')));
  r := r || E'\nM4 the kiosk got a screen, updated/model: ' || (j ->> 'updated') || '/' || (select model from public.kiosk_list where kiosk_id = 'TESTK-12')
         || case when j ->> 'updated' = '1' and (select model from public.kiosk_list where kiosk_id = 'TESTK-12') = '12 Pro' then '' else ' (BAD)' end;
  begin perform public.upload_kiosk_list('[]'::jsonb); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nM4 an empty list: ' || e || case when e = 'The upload could not be read. Choose the file again.' then '' else ' (BAD)' end;

  -- M5 the list of all kiosks: made-up kiosks are in it with their model; the count is the list's own
  j := public.kiosk_models();
  r := r || E'\nM5 listed = kiosks in the list: ' || case when (j ->> 'listed')::int = (select count(*) from public.kiosk_list) then 'equal' else 'different (BAD)' end;
  got := (select (el ->> 'name') || ' / ' || (el ->> 'model') || ' / ' || (el ->> 'slots') || ' / ' || (el ->> 'screen') || ' / ' || (el ->> 'quiet') from jsonb_array_elements(j -> 'rows') el where el ->> 'sn' = 'TESTK-04');
  r := r || E'\nM5 a made-up kiosk in the list: ' || coalesce(got, 'missing') || case when got = 'Made-up place A / iCharge 4 / 4 / false / false' then '' else ' (BAD)' end;
  r := r || E'\nM5 every kiosk from the orders is in the list of all kiosks: ' || case when (select count(*) from public.rental_kiosks) = (select count(*) from jsonb_array_elements(j -> 'rows') el where el ->> 'last_day' is not null) then 'yes' else 'no (BAD)' end;
  r := r || E'\nM5 no kiosk twice: ' || case when (select count(*) = count(distinct el ->> 'sn') from jsonb_array_elements(j -> 'rows') el) then 'yes' else 'no (BAD)' end;

  -- M6 the Rentals page: a quiet kiosk carries its model (one real quiet kiosk gets a made-up line, only inside this trial run)
  select upper(q.sn) into qsn from public.rental_quiet() q order by q.sn limit 1;
  if qsn is null then r := r || E'\nM6 no quiet kiosk in the orders today: not tested';
  else
    perform public.upload_kiosk_list(jsonb_build_array(jsonb_build_object('n', 2, 'sn', qsn, 'slots', 12, 'screen', 1, 'site', '', 'status', 'Offline')));
    j := public.rental_figures(null, null);
    got := (select (el ->> 'model') || ' / ' || (el ->> 'slots') || ' / ' || (el ->> 'screen') from jsonb_array_elements(j -> 'quiet' -> 'all') el where upper(el ->> 'sn') = qsn);
    r := r || E'\nM6 quiet kiosk on the Rentals page, model / slots / screen: ' || coalesce(got, 'missing') || case when got = '12 Pro / 12 / true' then '' else ' (BAD)' end;
    r := r || E'\nM6 the quiet list is as long as before: ' || case when (j -> 'quiet' ->> 'n')::int = jsonb_array_length(j -> 'quiet' -> 'all') then 'yes' else 'no (BAD)' end;
  end if;

  -- P1 the table is closed except for reading by the client tracker's users
  got := (select string_agg(cmd, ',') from pg_policies where schemaname = 'public' and tablename = 'kiosk_list');
  r := r || E'\nP1 access rules on the table: ' || coalesce(got, 'none') || ', row security on: ' || (select relrowsecurity::text from pg_class where oid = 'public.kiosk_list'::regclass)
         || case when got = 'SELECT' and (select relrowsecurity from pg_class where oid = 'public.kiosk_list'::regclass) then '' else ' (BAD)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
