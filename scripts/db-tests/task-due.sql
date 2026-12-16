-- Database test for version 1.0.21 (the team's request and the owner's answer, 14 Dec 2026): the person doing a task can change
-- its due date; the one who assigned it is told; the task history keeps the old and the new date.
-- Run:  bash scripts/db-test.sh scripts/db-tests/task-due.sql   (before the migration is applied: PRE=supabase/migrations/20261214000066_owner_moves_due.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up tasks are numbers -1 to -4. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid(); t4 uuid := gen_random_uuid();
  r text := ''; e text; n int; m int; d0 timestamptz := date_trunc('minute', now()) + interval '5 days'; d1 timestamptz := date_trunc('minute', now()) + interval '9 days'; got timestamptz;
  s1 bigint; c1 boolean; s2 bigint; c2 boolean;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;

  -- the made-up tasks: 1 given by Test Manager to Test Staff; 2 the same but done; 3 Test Staff's own (given to themselves); 4 not yet accepted by the team head
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at) values
    (t1, -1, 'TEST due 1 open',          stf, mgr, 'icharge', d0, 'todo', null, 'accepted',  now(), now(), now(), null, false, 'none', null, null, null),
    (t2, -2, 'TEST due 2 done',          stf, mgr, 'icharge', d0, 'done', null, 'accepted',  now(), now(), now(), null, false, 'none', 'TEST finished', now(), null),
    (t3, -3, 'TEST due 3 own task',      stf, stf, 'icharge', d0, 'todo', null, 'accepted',  now(), now(), now(), null, false, 'none', null, null, null),
    (t4, -4, 'TEST due 4 not accepted',  stf, mgr, 'icharge', d0, 'todo', null, 'requested', null,  now(), now(), null, false, 'none', null, null, null);

  -- D1 the owner moves the due date: saved, the assigner is told once (old and new date in the notice), the history keeps both dates
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  perform public.set_task_due(t1, d1);
  select due_at into got from public.tasks where id = t1;
  r := r || E'\nD1 the owner moves the due date, saved: ' || (got = d1)::text || case when got = d1 then '' else ' (BAD)' end;
  select count(*) into m from public.notifications where entity_id = t1 and kind = 'task_due_changed';
  select count(*) into n from public.notifications where entity_id = t1 and kind = 'task_due_changed' and profile_id = mgr;
  r := r || E'\nD1 notices about the new date, all / to the one who assigned it: ' || m || ' / ' || n || case when m = 1 and n = 1 then '' else ' (BAD, want 1 / 1)' end;
  select (body = (select name from public.profiles where id = stf) || ' moved it from ' || public.fmt_due(d0) || ' to ' || public.fmt_due(d1) || '.')::text || ' / ' || (title = 'Due date changed: TEST due 1 open')::text || ' / ' || (url = '/tasks/' || t1)::text
    into e from public.notifications where entity_id = t1 and kind = 'task_due_changed';
  r := r || E'\nD1 the notice names who, the old and the new date / the task / opens the task: ' || e || case when e = 'true / true / true' then '' else ' (BAD)' end;
  select count(*) filter (where old_value::timestamptz = d0 and new_value::timestamptz = d1 and actor_id = stf), count(*) into n, m from public.task_history where task_id = t1 and field = 'due_at';
  r := r || E'\nD1 history lines for the due date, with old date, new date and who / all: ' || n || ' / ' || m || case when n = 1 and m = 1 then '' else ' (BAD, want 1 / 1)' end;

  -- D2 saving the same date again: nothing changes, nobody is told again
  perform public.set_task_due(t1, d1);
  select count(*) into n from public.notifications where entity_id = t1 and kind = 'task_due_changed';
  select count(*) into m from public.task_history where task_id = t1 and field = 'due_at';
  r := r || E'\nD2 the same date again, notices / history lines: ' || n || ' / ' || m || case when n = 1 and m = 1 then '' else ' (BAD, want 1 / 1)' end;

  -- D3 no date: refused
  begin perform public.set_task_due(t1, null); r := r || E'\nD3 no date: accepted (BAD)';
  exception when others then r := r || E'\nD3 no date is refused: ' || sqlerrm || case when sqlerrm = 'Pick the new due date and time.' then '' else ' (BAD)' end; end;

  -- D4 a closed task, and one the team head has not accepted yet: refused
  begin perform public.set_task_due(t2, d1); r := r || E'\nD4 a done task: accepted (BAD)';
  exception when others then r := r || E'\nD4 a done task is refused: ' || sqlerrm || case when sqlerrm like 'This task is closed%' then '' else ' (BAD)' end; end;
  begin perform public.set_task_due(t4, d1); r := r || E'\nD4 a task not yet accepted: accepted (BAD)';
  exception when others then r := r || E'\nD4 a task not yet accepted is refused: ' || sqlerrm || case when sqlerrm like 'This task is closed%' then '' else ' (BAD)' end; end;

  -- D5 the owner's own task (given to themselves): saved, and nobody is told
  perform public.set_task_due(t3, d1);
  select due_at into got from public.tasks where id = t3;
  select count(*) into n from public.notifications where entity_id = t3;
  r := r || E'\nD5 the owner''s own task, saved / notices: ' || (got = d1)::text || ' / ' || n || case when got = d1 and n = 0 then '' else ' (BAD, want true / 0)' end;

  -- D6 anyone who is not the owner is refused here: the one who assigned it and a Leader (they use Edit task), a stranger, a visitor
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  begin perform public.set_task_due(t1, d0); r := r || E'\nD6 the one who assigned it: accepted (BAD)';
  exception when others then r := r || E'\nD6 the one who assigned it is refused here: ' || sqlerrm || case when sqlerrm = 'Only the person the task is assigned to can change the due date here.' then '' else ' (BAD)' end; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  begin perform public.set_task_due(t1, d0); r := r || E'\nD6 a Leader: accepted (BAD)';
  exception when others then r := r || E'\nD6 a Leader is refused here: ' || sqlerrm || case when sqlerrm = 'Only the person the task is assigned to can change the due date here.' then '' else ' (BAD)' end; end;
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  begin perform public.set_task_due(t1, d0); r := r || E'\nD6 someone who is not on the task: accepted (BAD)';
  exception when others then r := r || E'\nD6 someone who is not on the task is refused: ' || sqlerrm || case when sqlerrm = 'Task not found.' then '' else ' (BAD)' end; end;
  select due_at into got from public.tasks where id = t1;
  r := r || E'\nD6 after three refusals the date is still the owner''s: ' || (got = d1)::text || case when got = d1 then '' else ' (BAD)' end;
  e := has_function_privilege('authenticated', 'public.set_task_due(uuid, timestamptz)', 'execute')::text || ' / ' || has_function_privilege('anon', 'public.set_task_due(uuid, timestamptz)', 'execute')::text;
  r := r || E'\nD6 may call it, signed-in person / visitor: ' || e || case when e = 'true / false' then '' else ' (BAD, want true / false)' end;

  -- D7 what stays as it was: the one who assigned it still changes the date with Edit task, and the owner still cannot edit the rest
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  perform public.update_task(t1, jsonb_build_object('due_at', d0));
  select due_at into got from public.tasks where id = t1;
  r := r || E'\nD7 the one who assigned it changes the date with Edit task: ' || (got = d0)::text || case when got = d0 then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.update_task(t1, jsonb_build_object('title', 'TEST renamed by the owner')); r := r || E'\nD7 the owner renaming the task with Edit task: accepted (BAD)';
  exception when others then r := r || E'\nD7 the owner still cannot edit the rest of the task: ' || sqlerrm || case when sqlerrm like 'Only the person who assigned it%' then '' else ' (BAD)' end; end;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
