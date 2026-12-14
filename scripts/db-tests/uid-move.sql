-- Builder trial for migration 061 (owner's decision, 14 Dec 2026): UIDs typed in the Customer name box move into the Customer UID box.
-- The made-up cases must exist before the migration runs, so the trial is run like this (everything is undone at the end):
--   cat scripts/db-tests/uid-move-setup.sql supabase/migrations/20261214000061_move_uid_from_name.sql > /tmp/uid-move-pre.sql
--   PRE=/tmp/uid-move-pre.sql bash scripts/db-test.sh scripts/db-tests/uid-move.sql
do $$
declare r text := ''; e text; n int; b record;
begin
  select * into b from zz_before;
  select coalesce(customer_uid, 'none') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where ref = -1;
  r := r || E'\nT1 a name box with only a UID (small letter, spaces): UID / name = ' || e || case when e = 'U00099001 / gone' then '' else ' (BAD)' end;
  select coalesce(customer_uid, 'none') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where ref = -2;
  r := r || E'\nT2 a real name is not touched: ' || e || case when e = 'none / TEST Juan dela Cruz' then '' else ' (BAD)' end;
  select coalesce(customer_uid, 'none') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where ref = -3;
  r := r || E'\nT3 a case that already has a UID is not touched: ' || e || case when e = 'U00011111 / U00099003' then '' else ' (BAD)' end;
  select coalesce(customer_uid, 'none') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where ref = -4;
  r := r || E'\nT4 too short to be a UID, not touched: ' || e || case when e = 'none / U123' then '' else ' (BAD)' end;
  select coalesce(customer_uid, 'none') || ' / ' || coalesce(customer_name, 'gone') into e from public.cs_cases where ref = -5;
  r := r || E'\nT5 a UID with a name beside it is not touched: ' || e || case when e = 'none / U00099005 TEST Maria' then '' else ' (BAD)' end;
  select count(*) into n from public.cs_cases where ref > 0 and customer_uid is null and customer_name ~ '^\s*[Uu][0-9]{6,}\s*$';
  r := r || E'\nT6 real cases still holding a UID in the name box: ' || n || case when n = 0 then '' else ' (BAD)' end;
  select count(*) into n from public.cs_cases where ref > 0 and customer_uid is not null;
  r := r || E'\nT6 real cases with a UID now: ' || n;
  select count(*) into n from public.cs_cases where ref > 0 and customer_uid is not null and customer_uid !~ '^U[0-9]{6,}$';
  r := r || E'\nT7 real UIDs that do not look like a UID: ' || n || case when n = 0 then '' else ' (BAD)' end;
  r := r || E'\nN1 trail lines added: ' || ((select count(*) from public.cs_case_events) - b.trail) || ', case numbers used up: ' || ((select last_value from public.cs_cases_ref_seq) - b.seq) || ', cases added besides the 5 made-up ones: ' || ((select count(*) from public.cs_cases) - b.cases - 5)
         || case when (select count(*) from public.cs_case_events) = b.trail and (select last_value from public.cs_cases_ref_seq) = b.seq and (select count(*) from public.cs_cases) = b.cases + 5 then '' else ' (BAD, want 0, 0 and 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
