-- Database test for version 1.0.25 (owner's report and answer "Task choice wins", 17 Dec 2026): a task keeps the business
-- chosen for it, also inside a project; with none chosen it takes its project's business; "Edit task" can change it and the
-- history keeps the old and the new business.
-- Run:  bash scripts/db-test.sh scripts/db-tests/task-business.sql   (before the migration is applied: PRE=supabase/migrations/20261217000075_task_business_choice.sql)
-- It runs inside a trial that is always undone, so live data and real inboxes are untouched. TEST- accounts only; the made-up
-- project exists only inside the trial, and every made-up task is made by Test Manager for Test Manager, so nobody is told.
-- Number counters are NOT undone with a trial (LESSONS L-037): inside the trial new tasks take their numbers from a trial
-- counter (-100, -101, ...). Line N1 proves no real task number was used.
do $$
declare mgr uuid; stf uuid; pr uuid := gen_random_uuid(); px uuid := gen_random_uuid();
  a uuid; b uuid; c uuid; d uuid;
  r text := ''; e text; f text; n int; d0 timestamptz := date_trunc('minute', now()) + interval '5 days';
  s1 bigint; c1 boolean; s2 bigint; c2 boolean;
begin
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  update public.profiles set active = true where id in (mgr, stf);                              -- only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;
  create sequence public.zz_trial_task_numbers increment by -1 minvalue -100000 maxvalue -100 start with -100;
  alter table public.tasks alter column ref set default nextval('public.zz_trial_task_numbers');

  -- The made-up projects: one iCharge project of Test Manager, and one Test Staff cannot see.
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  insert into public.projects (id, name, business, owner_id, created_by, status, priority, kind, created_at, updated_at) values
    (pr, 'TEST business iCharge project', 'icharge', mgr, mgr, 'active', 'normal', 'normal', now(), now()),
    (px, 'TEST business hidden project',  'icharge', mgr, mgr, 'active', 'normal', 'normal', now(), now());
  insert into public.project_members (project_id, profile_id) values (pr, mgr), (px, mgr) on conflict do nothing;

  -- B1 inside an iCharge project, iScreen is chosen: the task is an iScreen task (before 1.0.25 it was saved as iCharge)
  a := public.create_task(jsonb_build_object('title', 'TEST business A', 'owner_id', mgr, 'due_at', d0, 'project_id', pr, 'business', 'iscreen'));
  select business::text into e from public.tasks where id = a;
  r := r || E'\nB1 iCharge project, iScreen chosen, saved as: ' || e || case when e = 'iscreen' then '' else ' (BAD, want iscreen)' end;
  -- B2 inside a project with nothing chosen: the task takes the project's business
  b := public.create_task(jsonb_build_object('title', 'TEST business B', 'owner_id', mgr, 'due_at', d0, 'project_id', pr));
  select business::text into e from public.tasks where id = b;
  r := r || E'\nB2 iCharge project, nothing chosen, saved as: ' || e || case when e = 'icharge' then '' else ' (BAD, want icharge)' end;
  c := public.create_task(jsonb_build_object('title', 'TEST business C', 'owner_id', mgr, 'due_at', d0, 'project_id', pr, 'business', ''));
  select business::text into e from public.tasks where id = c;
  r := r || E'\nB2 iCharge project, the box left empty, saved as: ' || e || case when e = 'icharge' then '' else ' (BAD, want icharge)' end;
  -- B3 inside a project, Company is chosen
  d := public.create_task(jsonb_build_object('title', 'TEST business D', 'owner_id', mgr, 'due_at', d0, 'project_id', pr, 'business', 'company'));
  select business::text into e from public.tasks where id = d;
  r := r || E'\nB3 iCharge project, Company chosen, saved as: ' || e || case when e = 'company' then '' else ' (BAD, want company)' end;
  -- B4 the tasks stay in the project, and the project keeps its own business
  select count(*) into n from public.tasks where project_id = pr and id in (a, b, c, d);
  select business::text into e from public.projects where id = pr;
  r := r || E'\nB4 tasks still in the project / the project''s business: ' || n || ' / ' || e || case when n = 4 and e = 'icharge' then '' else ' (BAD, want 4 / icharge)' end;
  -- B5 without a project nothing changes: the choice is saved, and no choice is refused
  a := public.create_task(jsonb_build_object('title', 'TEST business E', 'owner_id', mgr, 'due_at', d0, 'business', 'iscreen'));
  select business::text into e from public.tasks where id = a;
  r := r || E'\nB5 no project, iScreen chosen, saved as: ' || e || case when e = 'iscreen' then '' else ' (BAD, want iscreen)' end;
  begin perform public.create_task(jsonb_build_object('title', 'TEST business F', 'owner_id', mgr, 'due_at', d0)); e := 'saved';
  exception when others then e := sqlerrm; end;
  r := r || E'\nB5 no project, nothing chosen: ' || e || case when e = 'Choose a business: iCharge, iScreen or Company.' then '' else ' (BAD)' end;
  -- B6 a chosen business opens no door: a project the person cannot see is still refused
  delete from public.project_members where project_id = px and profile_id = stf;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.create_task(jsonb_build_object('title', 'TEST business G', 'owner_id', stf, 'due_at', d0, 'project_id', px, 'business', 'iscreen')); e := 'saved';
  exception when others then e := sqlerrm; end;
  r := r || E'\nB6 a project the person cannot see, with a business chosen: ' || e || case when e = 'Project not found.' then '' else ' (BAD, want Project not found.)' end;

  -- B7 "Edit task" changes the business; the history keeps the old and the new one, and who changed it
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  perform public.update_task(b, jsonb_build_object('business', 'iscreen'));
  select business::text into e from public.tasks where id = b;
  r := r || E'\nB7 Edit task, iCharge to iScreen, saved as: ' || e || case when e = 'iscreen' then '' else ' (BAD, want iscreen)' end;
  select count(*), max(old_value || ' > ' || new_value || case when actor_id = mgr then ' by Test Manager' else ' by someone else' end) into n, e
    from public.task_history where task_id = b and field = 'business';
  r := r || E'\nB7 history lines about the business / what it says: ' || n || ' / ' || coalesce(e, '(none)')
         || case when n = 1 and e = 'icharge > iscreen by Test Manager' then '' else ' (BAD, want 1 / icharge > iscreen by Test Manager)' end;
  -- B8 an edit that names no business, or an empty one, leaves it alone
  perform public.update_task(b, jsonb_build_object('title', 'TEST business B renamed'));
  perform public.update_task(b, jsonb_build_object('business', ''));
  select business::text into e from public.tasks where id = b;
  select count(*) into n from public.task_history where task_id = b and field = 'business';
  r := r || E'\nB8 edits without a business, saved as / history lines about the business: ' || e || ' / ' || n || case when e = 'iscreen' and n = 1 then '' else ' (BAD, want iscreen / 1)' end;
  -- B9 the rest of the task is as before the edit of B7
  select count(*) into n from public.tasks where id = b and project_id = pr and owner_id = mgr and assigned_by = mgr and due_at = d0 and status = 'todo' and assign_state = 'accepted';
  r := r || E'\nB9 project, people, due date and status untouched by the business change: ' || n || case when n = 1 then '' else ' (BAD, want 1)' end;
  -- B10 someone who did not give the task and is no Leader cannot change its business
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  begin perform public.update_task(b, jsonb_build_object('business', 'company')); e := 'saved';
  exception when others then e := sqlerrm; end;
  select business::text into f from public.tasks where id = b;
  r := r || E'\nB10 Test Staff tries to change it / the task stays: ' || e || ' / ' || f
         || case when e in ('Task not found.', 'Only the person who assigned it (or a Leader) can edit this task.') and f = 'iscreen' then '' else ' (BAD, want a refusal / iscreen)' end;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
