-- Database test for version 1.0.27 (owner's request, 17 Dec 2026): files uploaded on a project's tasks show on the project.
-- Run:  bash scripts/db-test.sh scripts/db-tests/project-task-files.sql   (before the migration is applied: PRE=supabase/migrations/20261217000079_project_task_files.sql)
-- It runs inside a trial that is always undone, so live data, real files and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up tasks are numbers -1 to -5. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; pr uuid := gen_random_uuid(); px uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid(); t4 uuid := gen_random_uuid(); t5 uuid := gen_random_uuid();
  a1 uuid; a2 uuid; r text := ''; e text; n int; m int; folder text; s1 bigint; c1 boolean; s2 bigint; c2 boolean; fp1 text; fp2 text;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;
  -- the real files, to compare with themselves at the end (LESSONS L-053)
  select md5(coalesce(string_agg(id::text || ':' || entity || ':' || entity_id::text || ':' || version || ':' || coalesce(superseded_at::text, '-') || ':' || coalesce(deleted_at::text, '-'), ',' order by id), '')) into fp1 from public.attachments;

  -- the made-up projects (Test Manager's; nobody else is a member yet) and tasks
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  insert into public.projects (id, name, business, owner_id, created_by, status, priority, kind, created_at, updated_at) values
    (pr, 'TEST task files project', 'icharge', mgr, mgr, 'active', 'normal', 'normal', now(), now()),
    (px, 'TEST task files other project', 'icharge', mgr, mgr, 'active', 'normal', 'normal', now(), now());
  insert into public.project_members (project_id, profile_id) values (pr, mgr), (px, mgr) on conflict do nothing;
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at) values
    (t1, -1, 'TEST files: Staff''s task in the project',  stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), pr,   false, 'none', null, null, null),
    (t2, -2, 'TEST files: Manager''s task in the project', mgr, mgr, 'icharge', now() + interval '6 days', 'todo', null, 'accepted', now(), now(), now(), pr,   false, 'none', null, null, null),
    (t3, -3, 'TEST files: a task in no project',           stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), null, false, 'none', null, null, null),
    (t4, -4, 'TEST files: a task in the Trash',            stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), pr,   false, 'none', null, null, now()),
    (t5, -5, 'TEST files: a task of the other project',    mgr, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), px,   false, 'none', null, null, null);

  -- the files: on task 1 one file with two versions and one removed file; one file each on the other tasks; one on the project itself
  folder := 'task/' || t1 || '/';
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by)
  values ('task', t1, folder || 'TEST-v1.xlsx', 'TEST one.xlsx', 1000, 'application/test', stf) returning id into a1;
  insert into storage.objects (bucket_id, name) values ('attachments', folder || 'TEST-v2.xlsx');
  a2 := public.replace_attachment(a1, folder || 'TEST-v2.xlsx', 'TEST one (edited).xlsx', 2000, 'application/test', stf);
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by, deleted_at) values
    ('task', t1, folder || 'TEST-removed.pdf', 'TEST removed.pdf', 1000, 'application/test', stf, now());
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by) values
    ('task',    t2, 'task/' || t2 || '/TEST-two.pdf',     'TEST two.pdf',           1000, 'application/test', mgr),
    ('task',    t3, 'task/' || t3 || '/TEST-loose.pdf',   'TEST loose.pdf',         1000, 'application/test', stf),
    ('task',    t4, 'task/' || t4 || '/TEST-trash.pdf',   'TEST in the trash.pdf',  1000, 'application/test', stf),
    ('task',    t5, 'task/' || t5 || '/TEST-other.pdf',   'TEST other project.pdf', 1000, 'application/test', mgr),
    ('project', pr, 'project/' || pr || '/TEST-proj.pdf', 'TEST project file.pdf',  1000, 'application/test', mgr);

  -- P1 a Leader sees the files of both tasks of the project, every version, each with its task; nothing else
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*), string_agg(name || '@' || case task_id when t1 then '1' when t2 then '2' else '?' end || ' v' || version || case when superseded_at is null then '' else ' old' end, ', ' order by name)
    into n, e from public.project_task_files(pr);
  execute 'reset role';
  r := r || E'\nP1 Leader, files of the project''s tasks: ' || n || ' [' || coalesce(e, '') || ']'
         || case when n = 3 and e = 'TEST one (edited).xlsx@1 v2, TEST one.xlsx@1 v1 old, TEST two.pdf@2 v1' then '' else ' (BAD, want the 2 versions on task 1 and the file on task 2)' end;

  -- P2 Test Staff, not a member of the project, sees only the files of the own task (the same as on the Tasks page)
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*), count(*) filter (where task_id = t1) into n, m from public.project_task_files(pr);
  execute 'reset role';
  r := r || E'\nP2 Staff, not a member, files / of them on the own task: ' || n || ' / ' || m || case when n = 2 and m = 2 then '' else ' (BAD, want 2 / 2)' end;

  -- P3 as a member of the project, Test Staff sees the files of every task of the project
  insert into public.project_members (project_id, profile_id) values (pr, stf);
  execute 'set local role authenticated';
  select count(*) into n from public.project_task_files(pr);
  execute 'reset role';
  r := r || E'\nP3 Staff, now a member, files: ' || n || case when n = 3 then '' else ' (BAD, want 3)' end;

  -- P4 somebody who sees none of the tasks gets nothing
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.project_task_files(pr);
  execute 'reset role';
  r := r || E'\nP4 Test CS (sees none of the tasks), files: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;

  -- P5 the other project gives its own file only
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*), max(name) into n, e from public.project_task_files(px);
  execute 'reset role';
  r := r || E'\nP5 the other project: ' || n || ' [' || coalesce(e, '') || ']' || case when n = 1 and e = 'TEST other project.pdf' then '' else ' (BAD, want its 1 file)' end;

  -- P6 who may call the reader, and with whose rights it runs
  select has_function_privilege('authenticated', 'public.project_task_files(uuid)', 'execute')::text || ' / '
      || has_function_privilege('anon', 'public.project_task_files(uuid)', 'execute')::text || ' / ' || (not prosecdef)::text
    into e from pg_proc where oid = 'public.project_task_files(uuid)'::regprocedure;
  r := r || E'\nP6 may call it, signed-in person / visitor / runs with the asker''s rights: ' || e || case when e = 'true / false / true' then '' else ' (BAD, want true / false / true)' end;

  -- P7 the real files are as before (the made-up ones left out), and no real task number was used
  select md5(coalesce(string_agg(id::text || ':' || entity || ':' || entity_id::text || ':' || version || ':' || coalesce(superseded_at::text, '-') || ':' || coalesce(deleted_at::text, '-'), ',' order by id), '')) into fp2
    from public.attachments where entity_id not in (t1, t2, t3, t4, t5, pr);
  r := r || E'\nP7 the real files are as before: ' || (fp1 = fp2)::text || case when fp1 = fp2 then '' else ' (BAD)' end;
  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
