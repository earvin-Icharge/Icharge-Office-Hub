-- Database test for version 1.0.24 (a teammate's request passed on by the owner, 16 Dec 2026): who a person's team head is,
-- a switched-off account is no team head, and the Leaders step in when there is none.
-- Run:  bash scripts/db-test.sh scripts/db-tests/team-heads.sql   (before the migration is applied: PRE=supabase/migrations/20261216000073_task_team_heads.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only; the made-up
-- department and the made-up supervisor exist only inside the trial.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up tasks are numbers -1 to -3. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; hr uuid; dep uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid();
  r text := ''; e text; n int; m int; k int; j jsonb; d0 timestamptz := date_trunc('minute', now()) + interval '5 days';
  n_ldr text; n_mgr text; n_leaders int; n_other_leaders int;
  s1 bigint; c1 boolean; s2 bigint; c2 boolean;
begin
  select id, name into ldr, n_ldr from public.profiles where employee_id = 'TEST-LDR';
  select id, name into mgr, n_mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  select id into hr from public.profiles where employee_id = 'TEST-HR';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run (Test HR stays switched off)
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;

  -- The made-up team: a department whose head is Test Manager; Test Staff and Test CS are in it; Test Staff's supervisor is Test Leader.
  insert into public.departments (id, code, name, head_id) values (dep, 'test-heads', 'TEST heads department', mgr);
  update public.profiles set department_id = dep, supervisor_id = ldr where id = stf;
  update public.profiles set department_id = dep, supervisor_id = null where id = cs;
  update public.profiles set department_id = dep, supervisor_id = null where id = mgr;                 -- the head sits in the own department

  -- H0 the list of team heads may be read by a signed-in person, not by a visitor
  e := has_function_privilege('authenticated', 'public.team_heads(uuid[])', 'execute')::text || ' / ' || has_function_privilege('anon', 'public.team_heads(uuid[])', 'execute')::text;
  r := r || E'\nH0 may read the team heads, signed-in person / visitor: ' || e || case when e = 'true / false' then '' else ' (BAD, want true / false)' end;

  -- H1 two team heads: the supervisor first, then the head of the department
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  select string_agg(head_name, ', ' order by pos, head_name), count(*) into e, n from public.team_heads(array[stf]);
  r := r || E'\nH1 Test Staff has a supervisor and a department head, shown: ' || coalesce(e, '(nobody)') || case when n = 2 and e = n_ldr || ', ' || n_mgr then '' else ' (BAD, want Test Leader, Test Manager)' end;
  -- H2 one team head; and several people asked for at once keep their own heads
  select string_agg(head_name, ', ' order by pos, head_name), count(*) into e, n from public.team_heads(array[cs]);
  r := r || E'\nH2 Test CS has only the department head, shown: ' || coalesce(e, '(nobody)') || case when n = 1 and e = n_mgr then '' else ' (BAD, want Test Manager)' end;
  select count(*) filter (where person_id = stf), count(*) filter (where person_id = cs), count(*) into n, m, k from public.team_heads(array[stf, cs, stf]);
  r := r || E'\nH2 asked for two people at once, heads of Test Staff / of Test CS / lines: ' || n || ' / ' || m || ' / ' || k || case when n = 2 and m = 1 and k = 3 then '' else ' (BAD, want 2 / 1 / 3)' end;
  -- H3 nobody is their own team head
  select count(*) into n from public.team_heads(array[mgr]);
  select count(*) into m from public.request_approvers(mgr) x(h) where x.h = mgr;
  r := r || E'\nH3 the department head as their own team head, shown / asked to accept: ' || n || ' / ' || m || case when n = 0 and m = 0 then '' else ' (BAD, want 0 / 0)' end;
  -- H4 a person who is switched off reads nothing
  perform set_config('request.jwt.claims', json_build_object('sub', hr, 'role', 'authenticated')::text, true);
  select count(*) into n from public.team_heads(array[stf, cs]);
  r := r || E'\nH4 a switched-off account reading the team heads, lines: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;

  -- the made-up tasks, all waiting for the team head: 1 for Test Staff, 2 and 3 for Test CS (given by Test Leader, who is no head of Test CS)
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at) values
    (t1, -1, 'TEST heads 1 request', stf, ldr, 'icharge', d0, 'todo', null, 'requested', null, now(), now(), null, false, 'none', null, null, null),
    (t2, -2, 'TEST heads 2 request', cs,  ldr, 'icharge', d0, 'todo', null, 'requested', null, now(), now(), null, false, 'none', null, null, null),
    (t3, -3, 'TEST heads 3 open',    cs,  ldr, 'icharge', d0, 'todo', null, 'accepted',  null, now(), now(), null, false, 'none', null, null, null);

  -- H5 with an active head: the request goes to the head, not to the Leaders
  select count(*), count(*) filter (where h = mgr) into n, m from public.request_approvers(cs) x(h);
  r := r || E'\nH5 Test CS, the head is switched on, asked to accept / of them the head: ' || n || ' / ' || m || case when n = 1 and m = 1 then '' else ' (BAD, want 1 / 1)' end;
  j := public.nudge_task(t2);
  r := r || E'\nH5 a Leader''s nudge on the waiting request goes to: ' || coalesce(j ->> 'to', '(nobody)') || case when j ->> 'to' = n_mgr then '' else ' (BAD, want Test Manager)' end;

  -- H6 the head's account is switched off: it is no team head any more, and the Leaders accept instead (and are told)
  update public.profiles set active = false where id = mgr;
  select count(*) into n_leaders from public.profiles where active and access_level = 'leader';
  n_other_leaders := n_leaders - 1;                                                       -- without Test Leader, who is the one asking
  select count(*) into n from public.heads_of(cs);
  select count(*) into m from public.team_heads(array[cs]);
  r := r || E'\nH6 the head is switched off, team heads of Test CS by the rule / shown: ' || n || ' / ' || m || case when n = 0 and m = 0 then '' else ' (BAD, want 0 / 0)' end;
  select count(*), count(*) filter (where p.access_level = 'leader' and p.active) into n, m from public.request_approvers(cs) x(h) join public.profiles p on p.id = x.h;
  r := r || E'\nH6 asked to accept instead / of them active Leaders / all active Leaders: ' || n || ' / ' || m || ' / ' || n_leaders || case when n = n_leaders and m = n_leaders and n_leaders >= 2 then '' else ' (BAD, want all three the same, 2 or more)' end;
  select string_agg(head_name, ', ' order by pos, head_name), count(*) into e, n from public.team_heads(array[stf]);
  r := r || E'\nH6 Test Staff keeps the supervisor, shown: ' || coalesce(e, '(nobody)') || case when n = 1 and e = n_ldr then '' else ' (BAD, want Test Leader)' end;
  select count(*) into n from public.request_approvers(stf) x(h);
  r := r || E'\nH6 Test Staff still has a head, asked to accept: ' || n || case when n = 1 then '' else ' (BAD, want 1: the supervisor, not the Leaders)' end;

  -- H7 the nudge and the Leader's My day follow the same people (the Leaders, without the one who asks)
  delete from public.task_nudges where task_id = t2;                                       -- the nudge of H5: one a day per task and Leader
  begin
    j := public.nudge_task(t2);
    select count(*) into n from public.notifications where entity_id = t2 and kind = 'nudge' and created_at >= now() and profile_id in (select public.leaders());
    r := r || E'\nH7 the nudge on the waiting request now reaches the other Leaders: ' || n || ' of ' || n_other_leaders || case when n = n_other_leaders and n >= 1 then '' else ' (BAD)' end;
  exception when others then r := r || E'\nH7 the nudge on the waiting request: ' || sqlerrm || ' (BAD, want it sent to the other Leaders)'; end;
  select x into j from jsonb_array_elements(public.leader_day('all') -> 'follow') x where x ->> 'ref' = '-2';
  select count(*) into n from regexp_split_to_table(coalesce(j ->> 'ask', ''), ', ') s where s <> '';
  r := r || E'\nH7 My day, the waiting request, people to ask: ' || n || ' of ' || n_other_leaders || case when n = n_other_leaders and n >= 1 then '' else ' (BAD)' end;

  -- H8 the Leaders can accept it; the task is then with Test CS
  perform public.decide_task_request(t2, true);
  select assign_state into e from public.tasks where id = t2;
  r := r || E'\nH8 a Leader accepts the request: ' || e || case when e = 'accepted' then '' else ' (BAD, want accepted)' end;

  -- H9 the words of the messages: no "owner" on tasks
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.acknowledge_task(t3); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nH9 acknowledging someone else''s task: ' || e || case when e = 'Only the person the task is assigned to can acknowledge it.' then '' else ' (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  begin perform public.set_task_due(t3, d0 + interval '1 day'); e := 'allowed'; exception when others then e := sqlerrm; end;
  r := r || E'\nH9 moving the due date of someone else''s task: ' || e || case when e = 'Only the person the task is assigned to can change the due date here.' then '' else ' (BAD)' end;
  begin perform public.create_task(jsonb_build_object('title', 'TEST heads nobody', 'due_at', d0, 'business', 'icharge')); e := 'saved';
  exception when others then e := sqlerrm; end;
  r := r || E'\nH9 a new task with nobody chosen: ' || e || case when e = 'Choose who the task is assigned to.' then '' else ' (BAD)' end;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
