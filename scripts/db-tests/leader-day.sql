-- Database test: version 1.0.13, My day for Leaders (the follow-up list, "stale" after 3 working days, projects, people, latest updates, the nudge).
-- Run:  bash scripts/db-test.sh scripts/db-tests/leader-day.sql
-- It runs inside a trial that is always undone. Every count is the difference between "before" and "after" the made-up tasks below,
-- so the real tasks do not matter. TEST- accounts only. The made-up tasks carry their own numbers (-1 to -18), so no real task number
-- is used up; the counter is compared at the end (LESSONS L-037). No real person gets a notification: the trial is undone.
do $$
declare ldr uuid; mgr uuid; stf uuid; r text := ''; e text; j jsonb; b jsonb; a jsonb; bi jsonb; ai jsonb; bs jsonb; as2 jsonb; n int; m int; k text;
  s1 bigint; c1 boolean; s2 bigint; c2 boolean; d int; ts_un timestamptz; ts_under timestamptz; ts_over timestamptz; old timestamptz := now() - interval '20 days';
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid(); p5 uuid := gen_random_uuid(); p6 uuid := gen_random_uuid(); p7 uuid := gen_random_uuid();
  t uuid[]; today date := public.manila_now()::date; mine jsonb; pe_b jsonb; pe_a jsonb; h1 int;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  update public.profiles set active = true where id in (ldr, mgr, stf);        -- only inside this trial run
  update public.profiles set supervisor_id = mgr where id = stf;                -- Test Manager is Test Staff's head, only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;
  d := public.work_day_minutes();
  select (extract(epoch from ((select value #>> '{}' from public.app_settings where key = 'work_end')::time - (select value #>> '{}' from public.app_settings where key = 'work_start')::time)) / 60)::int into n;
  r := r || E'\nA1 minutes in a working day: ' || d || case when d = n and d between 60 and 1440 then '' else ' (BAD, want ' || n || ', the working hours in Settings)' end;

  -- three moments, found on the app's own working clock: just over 1 working day ago, just under 3, just over 3
  ts_un := now();    loop ts_un := ts_un - interval '10 minutes';       exit when public.working_minutes(ts_un, now()) >= d + 60; end loop;
  ts_under := ts_un; loop ts_under := ts_under - interval '10 minutes'; exit when public.working_minutes(ts_under, now()) >= 3 * d - 30; end loop;
  ts_over := ts_under; loop ts_over := ts_over - interval '10 minutes'; exit when public.working_minutes(ts_over, now()) >= 3 * d + 30; end loop;

  -- S1 someone who is not a Leader is refused
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.leader_day('all'); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Staff, the follow-up page: ' || e || case when e = 'Only Leaders see the follow-up page.' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  begin perform public.leader_day('all'); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nS1 Manager, the follow-up page: ' || e || case when e = 'Only Leaders see the follow-up page.' then '' else ' (BAD)' end;

  -- before
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  b := public.leader_day('all'); bi := public.leader_day('icharge'); bs := public.leader_day('iscreen');
  select x into pe_b from jsonb_array_elements(b -> 'people') x where (x ->> 'id')::uuid = stf;

  -- the made-up projects and tasks (made by Test Manager for Test Staff)
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  insert into public.projects (id, name, business, owner_id, created_by, status, due_date, created_at, updated_at) values
    (p1, 'TEST P1 past its date', 'icharge', mgr, mgr, 'active', today - 1, old, now()),
    (p2, 'TEST P2 has an overdue task', 'icharge', mgr, mgr, 'active', today + 30, old, now()),
    (p3, 'TEST P3 on track', 'icharge', mgr, mgr, 'active', today + 30, old, now()),
    (p4, 'TEST P4 no tasks', 'icharge', mgr, mgr, 'planning', null, old, now()),
    (p5, 'TEST P5 on hold', 'icharge', mgr, mgr, 'on_hold', today - 5, old, now()),
    (p6, 'TEST P6 gone quiet', 'icharge', mgr, mgr, 'active', today + 30, old, old),
    (p7, 'TEST P7 finished', 'icharge', mgr, mgr, 'done', today - 5, old, now());
  t := array(select gen_random_uuid() from generate_series(1, 18));
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at) values
    (t[1],  -1,  'TEST 1 fresh',                         stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), p3, false, 'none', null, null, null),
    (t[2],  -2,  'TEST 2 overdue, owner wrote today',    stf, mgr, 'icharge', now() - interval '5 days', 'in_progress', null, 'accepted', old, old, old, p2, false, 'none', null, null, null),
    (t[3],  -3,  'TEST 3 quiet',                         stf, mgr, 'icharge', now() + interval '5 days', 'in_progress', null, 'accepted', old, old, old, p6, false, 'none', null, null, null),
    (t[4],  -4,  'TEST 4 quiet, only the Leader wrote',  stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', old, old, old, null, false, 'none', null, null, null),
    (t[5],  -5,  'TEST 5 old, owner wrote today',        stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', old, old, old, null, false, 'none', null, null, null),
    (t[6],  -6,  'TEST 6 waiting',                       stf, mgr, 'icharge', now() + interval '5 days', 'waiting', 'Supplier quote', 'accepted', now(), now(), now(), null, false, 'none', null, null, null),
    (t[7],  -7,  'TEST 7 waits for the team head',       stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'requested', null, now(), now(), null, false, 'none', null, null, null),
    (t[8],  -8,  'TEST 8 not yet accepted',              stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', null, ts_un, ts_un, null, false, 'none', null, null, null),
    (t[9],  -9,  'TEST 9 finished, waits for review',    stf, mgr, 'icharge', now() + interval '5 days', 'done', null, 'accepted', now(), now(), now(), null, true, 'pending', 'Sent the report', now(), null),
    (t[10], -10, 'TEST 10 finished today',               stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), p3, false, 'none', null, null, null),
    (t[11], -11, 'TEST 11 overdue and quiet',            stf, mgr, 'icharge', now() - interval '2 days', 'todo', null, 'accepted', old, old, old, null, false, 'none', null, null, null),
    (t[12], -12, 'TEST 12 just under 3 working days',    stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', ts_under, ts_under, ts_under, null, false, 'none', null, null, null),
    (t[13], -13, 'TEST 13 just over 3 working days',     stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', ts_over, ts_over, ts_over, null, false, 'none', null, null, null),
    (t[14], -14, 'TEST 14 iScreen, waiting',             stf, mgr, 'iscreen', now() + interval '5 days', 'waiting', 'Client artwork', 'accepted', now(), now(), now(), null, false, 'none', null, null, null),
    (t[15], -15, 'TEST 15 the Leader''s own, quiet',     ldr, ldr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', null, old, old, null, false, 'none', null, null, null),
    (t[16], -16, 'TEST 16 removed',                      stf, mgr, 'icharge', now() - interval '5 days', 'todo', null, 'accepted', old, old, old, null, false, 'none', null, null, old),
    (t[17], -17, 'TEST 17 new today, due today',         stf, mgr, 'icharge', ((today + 1)::timestamp at time zone 'Asia/Manila') - interval '1 minute', 'todo', null, 'accepted', null, now(), now(), null, false, 'none', null, null, null),
    (t[18], -18, 'TEST 18 cancelled',                    stf, mgr, 'icharge', now() - interval '5 days', 'cancelled', null, 'accepted', old, old, old, null, false, 'none', null, null, null);
  update public.task_history h set at = k2.created_at from public.tasks k2 where k2.id = h.task_id and k2.ref < 0 and k2.created_at < now() - interval '1 hour';   -- "made" on the day the task says
  update public.tasks set due_at = due_at + interval '1 day' where id = t[1];                                   -- Test Manager moves a date
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  insert into public.task_comments (task_id, author_id, body) values (t[2], stf, 'TEST still working on it'), (t[5], stf, 'TEST half done');
  update public.tasks set status = 'done', completion_note = 'TEST all sent', completed_at = now() where id = t[10];   -- Test Staff finishes a task
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  insert into public.task_comments (task_id, author_id, body) values (t[4], ldr, 'TEST any news?');

  -- after
  a := public.leader_day('all'); ai := public.leader_day('icharge'); as2 := public.leader_day('iscreen');
  select x into pe_a from jsonb_array_elements(a -> 'people') x where (x ->> 'id')::uuid = stf;

  -- N the numbers for the story (difference after - before)
  for k, m in select * from (values ('open', 13), ('due_today', 1), ('overdue', 2), ('stale', 5), ('waiting', 2), ('requested', 1), ('unack', 1), ('review', 1), ('follow', 11),
                                    ('done_today', 2), ('done_week', 2), ('projects', 5), ('projects_late', 1), ('projects_risk', 2), ('people', 0)) v(k, m) loop
    n := (a -> 'sum' ->> k)::int - (b -> 'sum' ->> k)::int;
    r := r || E'\nN ' || k || ': +' || n || case when n = m then '' else ' (BAD, want +' || m || ')' end;
  end loop;
  r := r || E'\nN stale after: ' || (a ->> 'stale_days') || ' working days' || case when (a ->> 'stale_days')::int = 3 then '' else ' (BAD, want 3)' end;
  n := (ai -> 'sum' ->> 'follow')::int - (bi -> 'sum' ->> 'follow')::int;
  r := r || E'\nN iCharge only, to follow up: +' || n || case when n = 10 then '' else ' (BAD, want +10)' end;
  n := (as2 -> 'sum' ->> 'follow')::int - (bs -> 'sum' ->> 'follow')::int;
  r := r || E'\nN iScreen only, to follow up: +' || n || case when n = 1 then '' else ' (BAD, want +1)' end;
  n := (as2 -> 'sum' ->> 'projects')::int - (bs -> 'sum' ->> 'projects')::int;
  r := r || E'\nN iScreen only, projects: +' || n || case when n = 0 then '' else ' (BAD, want +0)' end;

  -- F the follow-up list: which made-up tasks are on it, why, and in which order
  select coalesce(jsonb_agg(x order by ord), '[]'::jsonb) into mine from jsonb_array_elements(a -> 'follow') with ordinality q(x, ord) where (x ->> 'ref')::int < 0;
  select string_agg(x ->> 'ref', ' ' order by ord) into k from jsonb_array_elements(mine) with ordinality q(x, ord);
  r := r || E'\nF on the list, in order: ' || k;
  select string_agg(x ->> 'ref', ' ' order by (x ->> 'ref')::int desc) into k from jsonb_array_elements(mine) x;
  r := r || case when k = '-2 -3 -4 -6 -7 -8 -9 -11 -13 -14 -15' then '' else E'\nF the made-up tasks on the list: ' || k || ' (BAD, want -2 -3 -4 -6 -7 -8 -9 -11 -13 -14 -15)' end;
  r := r || E'\nF first two: ' || (mine -> 0 ->> 'ref') || ', ' || (mine -> 1 ->> 'ref') || case when (mine -> 0 ->> 'ref') = '-2' and (mine -> 1 ->> 'ref') = '-11' then '' else ' (BAD, want -2 then -11: most days late first)' end;
  r := r || E'\nF last: ' || (mine -> -1 ->> 'ref') || case when (mine -> -1 ->> 'ref') = '-9' then '' else ' (BAD, want -9, waiting for review)' end;
  for k, e in select * from (values ('-2', '["overdue"]'), ('-3', '["stale"]'), ('-4', '["stale"]'), ('-6', '["waiting"]'), ('-7', '["requested"]'), ('-8', '["unack"]'), ('-9', '["review"]'),
                                    ('-11', '["overdue", "stale"]'), ('-13', '["stale"]'), ('-14', '["waiting"]'), ('-15', '["stale"]')) v(k, e) loop
    select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = k;
    r := r || E'\nF task ' || k || ' why: ' || coalesce((j -> 'reasons')::text, 'not on the list') || case when j -> 'reasons' = e::jsonb then '' else ' (BAD, want ' || e || ')' end;
  end loop;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-2';
  r := r || E'\nF task -2: ' || (j ->> 'late_days') || ' days late, ask ' || coalesce(j ->> 'ask', '(nobody)') || case when (j ->> 'late_days')::int = 5 and j ->> 'ask' = (select name from public.profiles where id = stf) then '' else ' (BAD, want 5 days and Test Staff)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-11';
  r := r || E'\nF task -11: ' || (j ->> 'late_days') || ' days late' || case when (j ->> 'late_days')::int = 2 then '' else ' (BAD, want 2)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-13';
  r := r || E'\nF task -13: quiet for ' || (j ->> 'quiet_days') || ' working days' || case when (j ->> 'quiet_days')::int = 3 then '' else ' (BAD, want 3)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-6';
  r := r || E'\nF task -6 waits on: ' || coalesce(j ->> 'waiting_on', '(nothing)') || case when j ->> 'waiting_on' = 'Supplier quote' then '' else ' (BAD)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-7';
  r := r || E'\nF task -7 ask: ' || coalesce(j ->> 'ask', '(nobody)') || case when position((select name from public.profiles where id = mgr) in coalesce(j ->> 'ask', '')) > 0 then '' else ' (BAD, want the head, Test Manager)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-9';
  r := r || E'\nF task -9 ask: ' || coalesce(j ->> 'ask', '(nobody)') || case when j ->> 'ask' = (select name from public.profiles where id = mgr) then '' else ' (BAD, want Test Manager, who reviews)' end;
  select x into j from jsonb_array_elements(mine) x where x ->> 'ref' = '-15';
  r := r || E'\nF task -15 (the Leader''s own) ask: ' || coalesce(j ->> 'ask', '(nobody)') || case when j ->> 'ask' is null then '' else ' (BAD, want nobody)' end;

  -- P projects
  for k, e in select * from (values ('TEST P1 past its date', 'late'), ('TEST P2 has an overdue task', 'risk'), ('TEST P3 on track', 'ok'), ('TEST P4 no tasks', 'empty'), ('TEST P5 on hold', 'hold'),
                                    ('TEST P6 gone quiet', 'risk'), ('TEST P7 finished', null)) v(k, e) loop
    select x into j from jsonb_array_elements(a -> 'projects') x where x ->> 'name' = k;
    r := r || E'\nP ' || k || ': ' || coalesce(j ->> 'health', 'not listed') || case when j ->> 'health' is not distinct from e then '' else ' (BAD, want ' || coalesce(e, 'not listed') || ')' end;
  end loop;
  select x into j from jsonb_array_elements(a -> 'projects') x where x ->> 'name' = 'TEST P3 on track';
  r := r || E'\nP TEST P3: ' || (j ->> 'done') || ' of ' || (j ->> 'total') || ' done, ' || (j ->> 'open') || ' open' || case when (j ->> 'done')::int = 1 and (j ->> 'total')::int = 2 and (j ->> 'open')::int = 1 then '' else ' (BAD, want 1 of 2, 1 open)' end;
  select x into j from jsonb_array_elements(a -> 'projects') x where x ->> 'name' = 'TEST P2 has an overdue task';
  r := r || E'\nP TEST P2: ' || (j ->> 'overdue') || ' overdue' || case when (j ->> 'overdue')::int = 1 then '' else ' (BAD, want 1)' end;
  select x ->> 'name' into k from jsonb_array_elements(a -> 'projects') with ordinality q(x, ord) where x ->> 'name' like 'TEST P%' order by ord limit 1;
  r := r || E'\nP first of the made-up projects: ' || k || case when k = 'TEST P1 past its date' then '' else ' (BAD, want the late one first)' end;

  -- E people: Test Staff's line
  for k, m in select * from (values ('open', 12), ('overdue', 2), ('stale', 4), ('done_week', 2)) v(k, m) loop
    n := (pe_a ->> k)::int - (pe_b ->> k)::int;
    r := r || E'\nE Test Staff ' || k || ': +' || n || case when n = m then '' else ' (BAD, want +' || m || ')' end;
  end loop;
  r := r || E'\nE Test Staff last update today: ' || case when (pe_a ->> 'last_at')::timestamptz > now() - interval '1 hour' then 'yes' else 'no (BAD)' end;

  -- U latest updates of the made-up tasks
  -- "created" counts tasks made since the working day before today: the 7 made now, and task 8 (made one working day and an hour ago)
  -- whenever that moment falls on the working day before today, which depends on the time of day this test runs (seen 16 Dec 2026, LESSONS L-053).
  for k, m in select * from (values ('created', 7 + case when (ts_un at time zone 'Asia/Manila')::date >= (a ->> 'since')::date then 1 else 0 end), ('done', 1), ('comment', 3), ('moved', 1), ('started', 0), ('waiting', 0)) v(k, m) loop
    select count(*) into n from jsonb_array_elements(a -> 'updates') x where (x ->> 'ref')::int < 0 and x ->> 'kind' = k;
    r := r || E'\nU ' || k || ': ' || n || case when n = m then '' else ' (BAD, want ' || m || ')' end;
  end loop;
  select x into j from jsonb_array_elements(a -> 'updates') x where x ->> 'ref' = '-10' and x ->> 'kind' = 'done';
  r := r || E'\nU finished task shows its note and who: ' || coalesce(j ->> 'detail', '(none)') || ' / ' || coalesce(j ->> 'who', '(nobody)')
         || case when j ->> 'detail' = 'TEST all sent' and j ->> 'who' = (select name from public.profiles where id = stf) then '' else ' (BAD)' end;

  -- G the nudge
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.nudge_task(t[3]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG Staff sends a nudge: ' || e || case when e = 'Only a Leader sends a nudge.' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  begin perform public.nudge_task(t[3]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG Manager sends a nudge: ' || e || case when e = 'Only a Leader sends a nudge.' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  select count(*) into h1 from public.task_history where task_id = t[3];
  j := public.nudge_task(t[3]);
  select count(*) into n from public.notifications where kind = 'nudge' and entity_id = t[3] and profile_id = stf;
  r := r || E'\nG Leader nudges task -3: to ' || (j ->> 'to') || ', notifications ' || n || case when n = 1 and (j ->> 'again') = 'false' and j ->> 'to' = (select name from public.profiles where id = stf) then '' else ' (BAD, want 1 to Test Staff)' end;
  select title || ' | ' || body || ' | ' || url into k from public.notifications where kind = 'nudge' and entity_id = t[3];
  r := r || E'\nG the notification reads: ' || k || case when k = 'Update please: TEST 3 quiet | ' || (select name from public.profiles where id = ldr) || ' asks for an update on this task. | /tasks/' || t[3] then '' else ' (BAD)' end;
  j := public.nudge_task(t[3]);
  select count(*) into n from public.notifications where kind = 'nudge' and entity_id = t[3];
  r := r || E'\nG second tap the same day: again=' || (j ->> 'again') || ', notifications ' || n || case when n = 1 and (j ->> 'again') = 'true' then '' else ' (BAD, want again=true and still 1)' end;
  select count(*) into n from public.task_history where task_id = t[3];
  r := r || E'\nG a nudge writes nothing into the task: ' || case when n = h1 then 'right' else 'history grew (BAD)' end;
  a := public.leader_day('all');
  select x into j from jsonb_array_elements(a -> 'follow') x where x ->> 'ref' = '-3';
  r := r || E'\nG after the nudge task -3 is still quiet and marked asked: ' || coalesce((j -> 'reasons')::text, 'gone') || ' asked_today=' || coalesce(j ->> 'asked_today', '?') || ' by ' || coalesce(j ->> 'asked_by', '?')
         || case when j -> 'reasons' = '["stale"]'::jsonb and (j ->> 'asked_today') = 'true' and j ->> 'asked_by' = (select name from public.profiles where id = ldr) then '' else ' (BAD)' end;
  j := public.nudge_task(t[9]);
  select count(*) into n from public.notifications where kind = 'nudge' and entity_id = t[9] and profile_id = mgr;
  select count(*) into m from public.notifications where kind = 'nudge' and entity_id = t[9] and profile_id = stf;
  r := r || E'\nG finished work that waits for review: asks ' || (j ->> 'to') || case when n = 1 and m = 0 then '' else ' (BAD, want the reviewer only)' end;
  j := public.nudge_task(t[7]);
  select count(*) into n from public.notifications where kind = 'nudge' and entity_id = t[7] and profile_id = mgr;
  select count(*) into m from public.notifications where kind = 'nudge' and entity_id = t[7] and profile_id = stf;
  r := r || E'\nG an assignment that waits for the head: the head is asked ' || n || ', the owner ' || m || case when n = 1 and m = 0 then '' else ' (BAD, want 1 and 0)' end;
  begin perform public.nudge_task(t[10]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG a finished task: ' || e || case when e = 'This task is finished. It needs no nudge.' then '' else ' (BAD)' end;
  begin perform public.nudge_task(t[18]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG a cancelled task: ' || e || case when e = 'This task is finished. It needs no nudge.' then '' else ' (BAD)' end;
  begin perform public.nudge_task(t[16]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG a removed task: ' || e || case when e = 'This task is not there any more.' then '' else ' (BAD)' end;
  begin perform public.nudge_task(t[15]); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nG the Leader''s own task: ' || e || case when e = 'There is nobody else to ask about this task.' then '' else ' (BAD)' end;
  select count(*) into n from public.task_nudges where by_id = ldr;
  r := r || E'\nG nudges kept: ' || n || case when n = 3 then '' else ' (BAD, want 3)' end;

  -- Z no real task number was used up
  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nZ real task numbers used up: ' || case when s1 = s2 and c1 = c2 then '0' else 'some (BAD) ' || s1 || ' -> ' || s2 end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
