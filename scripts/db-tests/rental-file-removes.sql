-- Database test: a full rental file also removes the orders the back office no longer lists (version 1.0.29, owner's answer of 21 Dec 2026).
-- Run:  bash scripts/db-test.sh scripts/db-tests/rental-file-removes.sql     (before the migration is applied: PRE=supabase/migrations/20261221000085_rental_file_removes.sql)
-- It runs inside a trial that is always undone. The real orders stay in the table during the trial: the made-up orders (TR-1 ...) are
-- dated 2031, after every real order, so a made-up file is "the newest file" and its time span holds no real order. The real orders are
-- compared with themselves, by their numbers, before and after (LESSONS L-052, L-053). TEST- accounts only. No number counter is used (L-037).
create function pg_temp.pick(a jsonb, ks int[]) returns jsonb language sql as $f$
  select jsonb_agg(x order by (x ->> 'n')::int) from jsonb_array_elements(a) x where (x ->> 'n')::int = any (ks) $f$;
do $$
declare ldr uuid; fin uuid; r text := ''; e text; j jsonb; n int; n2 int; allr jsonb; real_ids text[]; real_marks int; up uuid; newest timestamptz;
  ok text := 'The upload could not be read. Choose the file again.';
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into fin from public.profiles where employee_id = 'TEST-FIN';
  update public.profiles set active = true where id in (ldr, fin);            -- only inside this trial run
  select array_agg(order_id), max(ordered_at) into real_ids, newest from public.rental_orders;
  select count(*) into real_marks from public.rental_followups where order_id = any (real_ids);
  r := r || E'\nP0 the made-up orders are newer than every real order (newest real: ' || to_char(newest at time zone 'Asia/Manila', 'YYYY-MM-DD') || ')'
         || case when newest < timestamptz '2030-12-31' then '' else ' (BAD: move the made-up dates)' end;
  -- made-up order k: one a day from 2 Jan 2031 (k=1..30 January, 31..58 February, 59.. March and later), all at the made-up kiosk TK1, 29 pesos paid
  select jsonb_agg(jsonb_build_object('n', k, 'id', 'TR-' || k, 'user', 'TU-' || k, 'src', 'APP', 'at', to_char(timestamp '2031-01-01 10:00:00' + make_interval(days => k), 'YYYY-MM-DD HH24:MI:SS'),
           'dur', 600, 'site', 'Test Mall', 'sn', 'TK1', 'rsite', 'Test Mall', 'rsn', 'TK1', 'amt', 29, 'paid', 29, 'state', 'Completed', 'cur', 'PHP') order by k)
    into allr from generate_series(1, 120) k;

  -- A who may do the last step
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  up := gen_random_uuid(); j := public.upload_rental_orders(up, 'full-60.xlsx', pg_temp.pick(allr, array(select generate_series(1, 60))));
  select count(*) into n from public.rental_orders where seen_upload_id = up;
  r := r || E'\nA0 first file: 60 new orders, every one carries the upload''s mark: new=' || (j ->> 'new') || ' marked=' || n || case when (j ->> 'new')::int = 60 and n = 60 then '' else ' (BAD, want 60 and 60)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  begin perform public.finish_rental_upload(up, 60); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nA1 Finance does the last step: ' || e || case when e = 'Only a Leader uploads the rental orders.' then '' else ' (BAD, want refused)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  begin perform public.finish_rental_upload(gen_random_uuid(), 60); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nA2 an upload that does not exist: ' || e || case when e = ok then '' else ' (BAD, want refused)' end;
  insert into public.rental_uploads (id, file_name) values ('00000000-0000-4000-8000-00000000a003', 'builder.xlsx');     -- an upload that is not this Leader's
  begin perform public.finish_rental_upload('00000000-0000-4000-8000-00000000a003', 60); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nA3 somebody else''s upload: ' || e || case when e = ok then '' else ' (BAD, want refused)' end;

  -- B1 a file that lists everything: nothing to remove
  j := public.finish_rental_upload(up, 60);
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' limit=' || (j ->> 'limit');
  r := r || E'\nB1 the file lists every order in its time span: ' || e || case when e = 'none missing=0 removed=0 limit=50' then '' else ' (BAD)' end;

  -- B2 the next file no longer lists order 11 (and brings a new one, 61): order 11 is removed, kept in the record, its follow-up mark goes, usage follows
  insert into public.rental_followups (order_id, status, note, by_id) values ('TR-11', 'contacted', 'made-up', ldr);
  select rentals into n from public.kiosk_usage_monthly where kiosk_id = 'TK1' and month = date '2031-01-01';
  r := r || E'\nB2 before: January 2031 usage of the made-up kiosk = ' || coalesce(n::text, 'none') || case when n = 30 then '' else ' (BAD, want 30)' end;
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'full-61.xlsx', pg_temp.pick(allr, array(select generate_series(1, 10)) || array(select generate_series(12, 61))));
  j := public.finish_rental_upload(up, 60);
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' line=' || coalesce(j -> 'lines' -> 0 ->> 'day', '') || '/' || coalesce(j -> 'lines' -> 0 ->> 'state', '') || '/' || coalesce(j -> 'lines' -> 0 ->> 'paid', '') || ' lines=' || jsonb_array_length(j -> 'lines');
  r := r || E'\nB2 order 11 is no longer listed: ' || e || case when e = 'done missing=1 removed=1 line=2031-01-12/Completed/29.00 lines=1' then '' else ' (BAD)' end;
  select count(*) into n from public.rental_orders where order_id like 'TR-%';
  select count(*) into n2 from public.rental_orders where order_id = 'TR-11';
  r := r || E'\nB2 made-up orders now / order 11 still there: ' || n || ' / ' || n2 || case when n = 60 and n2 = 0 then '' else ' (BAD, want 60 / 0)' end;
  select string_agg((kept ->> 'user_id') || ' ' || (kept ->> 'rent_sn') || ' ' || payment_amount || ' ' || state, ',') into e from public.rental_orders_removed where upload_id = up;
  r := r || E'\nB2 the record keeps the order as it stood: ' || coalesce(e, 'nothing') || case when e = 'TU-11 TK1 29.00 Completed' then '' else ' (BAD)' end;
  select count(*) into n from public.rental_followups where order_id = 'TR-11';
  select rentals into n2 from public.kiosk_usage_monthly where kiosk_id = 'TK1' and month = date '2031-01-01';
  r := r || E'\nB2 its follow-up mark / January usage after: ' || n || ' / ' || n2 || case when n = 0 and n2 = 29 then '' else ' (BAD, want 0 / 29)' end;
  select rows_removed || '/' || rows_missing || '/' || removal || '/' || (finished_at is not null) into e from public.rental_uploads where id = up;
  r := r || E'\nB2 upload log removed/missing/why/finished: ' || e || case when e = '1/1/done/true' then '' else ' (BAD)' end;

  -- B3 the last step twice: the same answer, nothing more is removed
  j := public.finish_rental_upload(up, 60);
  select count(*) into n from public.rental_orders where order_id like 'TR-%';
  e := (j ->> 'reason') || ' removed=' || (j ->> 'removed') || ' lines=' || jsonb_array_length(j -> 'lines') || ' orders=' || n;
  r := r || E'\nB3 the last step sent twice: ' || e || case when e = 'done removed=1 lines=1 orders=60' then '' else ' (BAD)' end;

  -- B4 a file of only a part of the time (orders 20 to 61, without 25): only its own span is looked at; orders 1 to 19 stay
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'part.xlsx', pg_temp.pick(allr, array(select generate_series(20, 24)) || array(select generate_series(26, 61))));
  j := public.finish_rental_upload(up, 41);
  select count(*) into n from public.rental_orders where order_id in (select 'TR-' || k from generate_series(1, 19) k);
  select count(*) into n2 from public.rental_orders where order_id = 'TR-25';
  e := (j ->> 'reason') || ' removed=' || (j ->> 'removed') || ' orders 1-19 left=' || n || ' order 25 left=' || n2;
  r := r || E'\nB4 a file of a part of the time: ' || e || case when e = 'done removed=1 orders 1-19 left=18 order 25 left=0' then '' else ' (BAD)' end;

  -- B5 a line that could not be saved: nothing is removed (order 30 is not listed)
  up := gen_random_uuid();
  j := public.upload_rental_orders(up, 'bad-line.xlsx', pg_temp.pick(allr, array(select generate_series(20, 24)) || array(select generate_series(26, 29)) || array(select generate_series(31, 61)))
         || jsonb_build_array(jsonb_build_object('n', 999, 'id', '', 'user', 'TU-X', 'at', '2031-02-01 10:00:00', 'dur', 1, 'sn', 'TK1', 'amt', 1, 'paid', 1, 'state', 'Completed')));
  j := public.finish_rental_upload(up, 41);
  select count(*) into n from public.rental_orders where order_id = 'TR-30';
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' order 30 left=' || n;
  r := r || E'\nB5 one line of the file was refused: ' || e || case when e = 'bad_lines missing=1 removed=0 order 30 left=1' then '' else ' (BAD)' end;

  -- B6 not every line arrived (the page says 99 lines, 40 came): nothing is removed. And an upload with no line at all.
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'cut.xlsx', pg_temp.pick(allr, array(select generate_series(20, 24)) || array(select generate_series(26, 29)) || array(select generate_series(31, 61))));
  j := public.finish_rental_upload(up, 99);
  select count(*) into n from public.rental_orders where order_id = 'TR-30';
  e := (j ->> 'reason') || ' removed=' || (j ->> 'removed') || ' order 30 left=' || n;
  r := r || E'\nB6 not every line arrived: ' || e || case when e = 'incomplete removed=0 order 30 left=1' then '' else ' (BAD)' end;
  insert into public.rental_uploads (id, file_name, uploaded_by) values ('00000000-0000-4000-8000-00000000b006', 'empty.xlsx', ldr);
  j := public.finish_rental_upload('00000000-0000-4000-8000-00000000b006', 0);
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' lines=' || jsonb_array_length(j -> 'lines');
  r := r || E'\nB6 an upload with no line: ' || e || case when e = 'incomplete missing=0 removed=0 lines=0' then '' else ' (BAD)' end;

  -- B7 an older file (its newest order is 10 Feb 2031, the app has newer ones): nothing is removed
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'older.xlsx', pg_temp.pick(allr, array(select generate_series(20, 24)) || array(select generate_series(26, 29)) || array(select generate_series(31, 40))));
  j := public.finish_rental_upload(up, 19);
  select count(*) into n from public.rental_orders where order_id = 'TR-30';
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' order 30 left=' || n;
  r := r || E'\nB7 an older file: ' || e || case when e = 'older_file missing=1 removed=0 order 30 left=1' then '' else ' (BAD)' end;

  -- B8 the limit. The app now holds orders 1-120 without 11 and 25 (118). A file that drops 51 of them removes nothing; one that drops 50 removes them.
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'full-120.xlsx', pg_temp.pick(allr, array(select k from generate_series(1, 120) k where k not in (11, 25))));
  j := public.finish_rental_upload(up, 118);
  select count(*) into n from public.rental_orders where order_id like 'TR-%';
  e := (j ->> 'reason') || ' orders=' || n;
  r := r || E'\nB8 a full file of 118: ' || e || case when e = 'none orders=118' then '' else ' (BAD)' end;
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'drops-51.xlsx', pg_temp.pick(allr, array(select generate_series(1, 10)) || array(select generate_series(64, 120))));
  j := public.finish_rental_upload(up, 67);
  select count(*) into n from public.rental_orders where order_id like 'TR-%';
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' orders=' || n;
  r := r || E'\nB8 a file that drops 51 orders: ' || e || case when e = 'too_many missing=51 removed=0 orders=118' then '' else ' (BAD)' end;
  up := gen_random_uuid(); perform public.upload_rental_orders(up, 'drops-50.xlsx', pg_temp.pick(allr, array(select generate_series(1, 10)) || array(select generate_series(63, 120))));
  j := public.finish_rental_upload(up, 68);
  select count(*) into n from public.rental_orders where order_id like 'TR-%';
  e := (j ->> 'reason') || ' missing=' || (j ->> 'missing') || ' removed=' || (j ->> 'removed') || ' lines=' || jsonb_array_length(j -> 'lines') || ' orders=' || n;
  r := r || E'\nB8 a file that drops 50 orders: ' || e || case when e = 'done missing=50 removed=50 lines=10 orders=68' then '' else ' (BAD)' end;
  -- B9 a month left without any order (February 2031: orders 31 to 58 are all gone) shows 0, not its old number
  select rentals || '/' || sales into e from public.kiosk_usage_monthly where kiosk_id = 'TK1' and month = date '2031-02-01';
  r := r || E'\nB9 February 2031 usage after all its orders went: ' || coalesce(e, 'none') || case when e = '0/0.00' then '' else ' (BAD, want 0/0.00)' end;
  select rentals into n from public.kiosk_usage_monthly where kiosk_id = 'TK1' and month = date '2031-01-01';
  r := r || E'\nB9 January 2031 usage (orders 1 to 10 left): ' || n || case when n = 10 then '' else ' (BAD, want 10)' end;

  -- C the real orders: every one still there, their follow-up marks too; none got a made-up upload's mark; none is in the record
  select count(*) into n from public.rental_orders where order_id = any (real_ids);
  select count(*) into n2 from public.rental_followups where order_id = any (real_ids);
  r := r || E'\nC1 real orders still there / their follow-up marks: ' || (n = cardinality(real_ids)) || ' / ' || (n2 = real_marks) || case when n = cardinality(real_ids) and n2 = real_marks then '' else ' (BAD)' end;
  select count(*) into n from public.rental_orders where order_id = any (real_ids) and seen_upload_id is not null;
  select count(*) into n2 from public.rental_orders_removed where order_id = any (real_ids);
  r := r || E'\nC1 real orders marked by a made-up file / in the record: ' || n || ' / ' || n2 || case when n = 0 and n2 = 0 then '' else ' (BAD, want 0 / 0)' end;

  -- D access: the inner step is not for app users; the last step is for signed-in users only; the record is read by Leaders only and written by nobody
  e := has_function_privilege('authenticated', 'public.rental_orders_sweep(uuid, int)', 'execute') || '/' || has_function_privilege('anon', 'public.rental_orders_sweep(uuid, int)', 'execute')
    || '/' || has_function_privilege('authenticated', 'public.finish_rental_upload(uuid, int)', 'execute') || '/' || has_function_privilege('anon', 'public.finish_rental_upload(uuid, int)', 'execute');
  r := r || E'\nD1 inner step signed-in/visitor, last step signed-in/visitor: ' || e || case when e = 'false/false/true/false' then '' else ' (BAD, want false/false/true/false)' end;
  e := has_table_privilege('authenticated', 'public.rental_orders_removed', 'insert') || '/' || has_table_privilege('authenticated', 'public.rental_orders_removed', 'delete') || '/' || has_table_privilege('anon', 'public.rental_orders_removed', 'select');
  r := r || E'\nD2 the record: signed-in adds/removes, visitor reads: ' || e || case when e = 'false/false/false' then '' else ' (BAD, want false/false/false)' end;
  execute 'set local role authenticated';
  select count(*) into n from public.rental_orders_removed;
  perform set_config('request.jwt.claims', json_build_object('sub', fin, 'role', 'authenticated')::text, true);
  select count(*) into n2 from public.rental_orders_removed;
  r := r || E'\nD3 the record read by a Leader / by Finance: ' || n || ' / ' || n2 || case when n = 52 and n2 = 0 then '' else ' (BAD, want 52 / 0)' end;
  execute 'reset role';
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
