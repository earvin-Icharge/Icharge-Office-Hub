-- Database test for version 1.0.22 (owner's answer "Any Leader", 16 Dec 2026): who checks and approves a finished task that has the
-- approval tick. A task given to someone else: the one who gave it. A task made for oneself: any Leader, never the owner.
-- Run:  bash scripts/db-test.sh scripts/db-tests/who-approves.sql   (before the migration is applied: PRE=supabase/migrations/20261216000068_who_approves.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up tasks are numbers -1 to -8. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; n_ldr int;
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid(); t4 uuid := gen_random_uuid();
  t5 uuid := gen_random_uuid(); t6 uuid := gen_random_uuid(); t7 uuid := gen_random_uuid(); t8 uuid := gen_random_uuid();
  r text := ''; e text; n int; m int; k int; got text; j jsonb; d0 timestamptz := date_trunc('minute', now()) + interval '5 days'; late timestamptz := date_trunc('minute', now()) - interval '2 days';
  s1 bigint; c1 boolean; s2 bigint; c2 boolean;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select count(*) into n_ldr from public.leaders();                                            -- read here, never typed (L-017): the real Leaders and Test Leader
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;

  -- the made-up tasks. "own" = made by the owner for themselves. The tick = needs_approval.
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at) values
    (t1, -1, 'TEST approve 1 own, tick',            stf, stf, 'icharge', d0,   'todo', null, 'accepted', now(), now(), now(), null, true,  'none', null, null, null),
    (t2, -2, 'TEST approve 2 given, tick',          stf, mgr, 'icharge', d0,   'todo', null, 'accepted', now(), now(), now(), null, true,  'none', null, null, null),
    (t3, -3, 'TEST approve 3 own, normal',          stf, stf, 'icharge', d0,   'todo', null, 'accepted', now(), now(), now(), null, false, 'none', null, null, null),
    (t4, -4, 'TEST approve 4 Leader own, tick',     ldr, ldr, 'icharge', d0,   'todo', null, 'accepted', now(), now(), now(), null, true,  'none', null, null, null),
    (t5, -5, 'TEST approve 5 own, tick, finished',  stf, stf, 'icharge', d0,   'done', null, 'accepted', now(), now() - interval '2 days', now(), null, true, 'pending', 'TEST finished', now() - interval '1 day', null),
    (t6, -6, 'TEST approve 6 own, tick, late',      stf, stf, 'icharge', late, 'todo', null, 'accepted', now(), now(), now(), null, true,  'none', null, null, null),
    (t7, -7, 'TEST approve 7 own, normal, late',    stf, stf, 'icharge', late, 'todo', null, 'accepted', now(), now(), now(), null, false, 'none', null, null, null),
    (t8, -8, 'TEST approve 8 given, tick, late',    stf, mgr, 'icharge', late, 'todo', null, 'accepted', now(), now(), now(), null, true,  'none', null, null, null);

  -- A0 the rule itself
  select count(*), count(*) filter (where a = mgr) into n, m from public.task_approvers(stf, mgr) a;
  r := r || E'\nA0 a task given by Test Manager, approvers / of them Test Manager: ' || n || ' / ' || m || case when n = 1 and m = 1 then '' else ' (BAD, want 1 / 1)' end;
  select count(*), count(*) filter (where a = ldr), count(*) filter (where a = stf) into n, m, k from public.task_approvers(stf, stf) a;
  r := r || E'\nA0 Test Staff''s own task, approvers = all Leaders / Test Leader among them / the owner among them: ' || (n = n_ldr)::text || ' / ' || m || ' / ' || k || case when n = n_ldr and n_ldr >= 1 and m = 1 and k = 0 then '' else ' (BAD, want true / 1 / 0)' end;
  select count(*), count(*) filter (where a = ldr) into n, m from public.task_approvers(ldr, ldr) a;
  r := r || E'\nA0 Test Leader''s own task, approvers = the other Leaders / Test Leader among them: ' || (n = n_ldr - 1)::text || ' / ' || m || case when n = n_ldr - 1 and m = 0 then '' else ' (BAD, want true / 0)' end;
  e := has_function_privilege('authenticated', 'public.task_approvers(uuid, uuid)', 'execute')::text || ' / ' || has_function_privilege('anon', 'public.task_approvers(uuid, uuid)', 'execute')::text;
  r := r || E'\nA0 may call the rule directly, signed-in person / visitor: ' || e || case when e = 'false / false' then '' else ' (BAD, want false / false)' end;

  -- A1 an own task with the tick is finished: it waits for approval, and every Leader is asked once; the owner is not asked
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.set_task_status(t1, 'done', 'TEST finished');
  select approval_state into got from public.tasks where id = t1;
  r := r || E'\nA1 own task with the tick, finished, approval: ' || got || case when got = 'pending' then '' else ' (BAD, want pending)' end;
  select count(*), count(distinct profile_id), count(*) filter (where profile_id = ldr), count(*) filter (where profile_id = stf) into n, m, k, s2
    from public.notifications where entity_id = t1 and kind = 'task_review';
  r := r || E'\nA1 "please check and approve" notices = one for each Leader / to Test Leader / to the owner: ' || (n = n_ldr and m = n_ldr)::text || ' / ' || k || ' / ' || s2 || case when n = n_ldr and m = n_ldr and k = 1 and s2 = 0 then '' else ' (BAD, want true / 1 / 0)' end;
  select title into got from public.notifications where entity_id = t1 and kind = 'task_review' and profile_id = ldr;
  r := r || E'\nA1 the notice says: ' || got || case when got = 'Please check and approve: TEST approve 1 own, tick' then '' else ' (BAD)' end;
  select count(*) into n from public.notifications where entity_id = t1 and kind = 'task_done';
  r := r || E'\nA1 plain "done" notices for it: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;

  -- A2 the owner cannot approve their own task; somebody who is neither the assigner nor a Leader cannot either
  begin perform public.review_task(t1, true); r := r || E'\nA2 the owner approving their own task: accepted (BAD)';
  exception when others then r := r || E'\nA2 the owner approving their own task is refused: ' || sqlerrm || case when sqlerrm = 'You cannot approve your own task. A Leader checks it.' then '' else ' (BAD)' end; end;
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  begin perform public.review_task(t1, true); r := r || E'\nA2 a Manager who did not assign it: accepted (BAD)';
  exception when others then r := r || E'\nA2 a Manager who did not assign it is refused: ' || sqlerrm || case when sqlerrm like 'Only the person who assigned it, or a Leader%' then '' else ' (BAD)' end; end;
  select approval_state into got from public.tasks where id = t1;
  r := r || E'\nA2 after two refusals it still waits: ' || got || case when got = 'pending' then '' else ' (BAD)' end;

  -- A3 a Leader approves: approved, and the owner is told once
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  perform public.review_task(t1, true);
  select approval_state || ' / ' || status::text into got from public.tasks where id = t1;
  select count(*) filter (where profile_id = stf and title = 'Approved: TEST approve 1 own, tick'), count(*) into n, m from public.notifications where entity_id = t1 and kind = 'task_accepted';
  r := r || E'\nA3 a Leader approves, approval / status / notices to the owner / all: ' || got || ' / ' || n || ' / ' || m || case when got = 'accepted / done' and n = 1 and m = 1 then '' else ' (BAD, want accepted / done / 1 / 1)' end;

  -- A4 a Leader reopens another finished own task with a reason: it is open again and the owner is told
  perform public.review_task(t5, false, 'TEST not complete yet');
  select approval_state || ' / ' || status::text into got from public.tasks where id = t5;
  select count(*) into n from public.notifications where entity_id = t5 and kind = 'task_reopened' and profile_id = stf;
  r := r || E'\nA4 a Leader reopens, approval / status / notices to the owner: ' || got || ' / ' || n || case when got = 'none / in_progress' and n = 1 then '' else ' (BAD, want none / in_progress / 1)' end;

  -- A5 a task given by somebody else stays as it was: only the one who gave it is asked, and they approve
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.set_task_status(t2, 'done', 'TEST finished');
  select count(*), count(*) filter (where profile_id = mgr) into n, m from public.notifications where entity_id = t2 and kind = 'task_review';
  r := r || E'\nA5 a given task with the tick, finished, notices all / to the one who gave it: ' || n || ' / ' || m || case when n = 1 and m = 1 then '' else ' (BAD, want 1 / 1)' end;
  begin perform public.review_task(t2, true); r := r || E'\nA5 the owner approving it: accepted (BAD)';
  exception when others then r := r || E'\nA5 the owner approving it is refused: ' || sqlerrm || case when sqlerrm = 'You cannot approve your own task. The one who assigned it checks it.' then '' else ' (BAD)' end; end;
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  perform public.review_task(t2, true);
  select approval_state into got from public.tasks where id = t2;
  r := r || E'\nA5 the one who gave it approves: ' || got || case when got = 'accepted' then '' else ' (BAD, want accepted)' end;

  -- A6 a normal task (no tick) is finished: no approval, nobody is asked to approve
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.set_task_status(t3, 'done', 'TEST finished');
  select approval_state into got from public.tasks where id = t3;
  select count(*) into n from public.notifications where entity_id = t3;
  r := r || E'\nA6 a normal own task, finished, approval / notices: ' || got || ' / ' || n || case when got = 'none' and n = 0 then '' else ' (BAD, want none / 0)' end;

  -- A7 a Leader's own task with the tick: the other Leaders are asked, and the Leader cannot approve it themselves
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  perform public.set_task_status(t4, 'done', 'TEST finished');
  select approval_state into got from public.tasks where id = t4;
  select count(*), count(*) filter (where profile_id = ldr) into n, m from public.notifications where entity_id = t4 and kind = 'task_review';
  r := r || E'\nA7 a Leader''s own task with the tick, approval / notices = the other Leaders / to themselves: ' || got || ' / ' || (n = n_ldr - 1)::text || ' / ' || m
    || case when got = case when n_ldr > 1 then 'pending' else 'none' end and n = n_ldr - 1 and m = 0 then '' else ' (BAD)' end;
  begin perform public.review_task(t4, true); r := r || E'\nA7 the Leader approving their own task: accepted (BAD)';
  exception when others then r := r || E'\nA7 the Leader approving their own task is refused: ' || sqlerrm || case when sqlerrm like 'You cannot approve your own task.%' or n_ldr = 1 then '' else ' (BAD)' end; end;

  -- A8 the Leader's follow-up page says for each task who approves it. First put task 5 back to "finished, waiting" (line A4 reopened it).
  update public.tasks set status = 'done', approval_state = 'pending', completion_note = 'TEST finished again', completed_at = now() - interval '1 day' where id = t5;
  j := public.leader_day('all') -> 'follow';
  select string_agg((x ->> 'ref') || '=' || (x ->> 'approval') || ',' || (x ->> 'can_approve') || ',' || (x -> 'reasons' ->> 0), ' ' order by (x ->> 'ref')::int desc) into got
    from jsonb_array_elements(j) x where (x ->> 'ref')::int in (-4, -5, -6, -7, -8);
  e := '-4=leader,false,review -5=leader,true,review -6=leader,false,overdue -7=none,false,overdue -8=assigner,false,overdue';
  r := r || E'\nA8 follow-up rows (task=who approves, can I approve now, why listed): ' || coalesce(got, 'none') || case when got = e then '' else ' (BAD, want ' || e || ')' end;
  select x ->> 'ask' into got from jsonb_array_elements(j) x where (x ->> 'ref')::int = -5;
  select string_agg(p.name, ', ' order by p.name) into e from public.profiles p where p.id in (select public.leaders()) and p.id <> ldr;
  r := r || E'\nA8 a nudge for task 5 would go to the other Leaders, not to the owner: ' || (got is not distinct from e)::text || case when got is not distinct from e then '' else ' (BAD)' end;

  -- A9 the nudge for a finished own task goes to the other Leaders (not to the owner, who cannot approve)
  if n_ldr > 1 then
    perform public.nudge_task(t5);
    select count(*), count(*) filter (where profile_id in (stf, ldr)) into n, m from public.notifications where entity_id = t5 and kind = 'nudge';
    r := r || E'\nA9 nudge notices = the other Leaders / to the owner or the sender: ' || (n = n_ldr - 1)::text || ' / ' || m || case when n = n_ldr - 1 and m = 0 then '' else ' (BAD, want true / 0)' end;
  else r := r || E'\nA9 nudge: not run (Test Leader is the only Leader)'; end if;

  -- A10 the daily reminder for a task finished before today goes to each Leader, run as somebody who is not a receiver (L-017)
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  if public.manila_now()::time >= time '09:00' and public.is_working_day(public.manila_now()::date) then
    perform public.run_task_reminders();
    select count(*), count(*) filter (where profile_id = stf), count(*) filter (where title = 'Waiting for your approval: TEST approve 5 own, tick, finished') into n, m, k
      from public.notifications where entity_id = t5 and kind = 'review_reminder';
    r := r || E'\nA10 reminder notices = one for each Leader / to the owner / with the new wording: ' || (n = n_ldr)::text || ' / ' || m || ' / ' || (k = n)::text || case when n = n_ldr and m = 0 and k = n then '' else ' (BAD, want true / 0 / true)' end;
  else r := r || E'\nA10 reminder: not run (before 9:00 am or not a working day)'; end if;

  -- A11 the morning digest counts it for a Leader and no longer for the owner
  if public.manila_now()::time >= (public.setting('digest_time') #>> '{}')::time then
    perform public.run_daily_digest();
    select title into got from public.notifications where profile_id = stf and kind = 'digest' order by created_at desc limit 1;
    r := r || E'\nA11 the owner''s digest has no "waiting for your approval": ' || (coalesce(got, '') not like '%waiting for your approval%')::text || case when coalesce(got, '') not like '%waiting for your approval%' then '' else ' (BAD)' end;
    select title into got from public.notifications where profile_id = ldr and kind = 'digest' order by created_at desc limit 1;
    r := r || E'\nA11 Test Leader''s digest has "waiting for your approval": ' || (coalesce(got, '') like '%waiting for your approval%')::text || case when coalesce(got, '') like '%waiting for your approval%' then '' else ' (BAD)' end;
  else r := r || E'\nA11 digest: not run (before the digest time)'; end if;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
