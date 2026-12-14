-- Database test for version 1.0.19 (owner's choice, 14 Dec 2026): a new version of an uploaded file takes the place of the file,
-- older versions are kept.
-- Run:  bash scripts/db-test.sh scripts/db-tests/file-versions.sql   (before the migration is applied: PRE=supabase/migrations/20261214000062_file_versions.sql)
-- It runs inside a trial that is always undone, so live data, real files and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up task is number -1. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; v_task uuid := gen_random_uuid(); a1 uuid; a2 uuid; a3 uuid; a9 uuid; k1 uuid; r text := ''; e text; n int; m int;
  folder text; s1 bigint; c1 boolean; s2 bigint; c2 boolean; real_before int;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;
  select count(*) into real_before from public.attachments;

  -- F0 the files that were there before: each is version 1, the current one, with a key of its own
  select count(*), count(distinct file_key) into n, m from public.attachments where version = 1 and superseded_at is null;
  r := r || E'\nF0 files from before / version 1 and current / keys of their own: ' || real_before || ' / ' || n || ' / ' || m
         || case when n = real_before and m = real_before then '' else ' (BAD, want all three equal)' end;

  -- the made-up task (made by Test Manager for Test Staff) and its first upload, written the way the app's server writes it
  perform set_config('request.jwt.claims', json_build_object('sub', mgr, 'role', 'authenticated')::text, true);
  insert into public.tasks (id, ref, title, owner_id, assigned_by, business, due_at, status, waiting_on, assign_state, acknowledged_at, created_at, updated_at, project_id,
                            needs_approval, approval_state, completion_note, completed_at, deleted_at)
  values (v_task, -1, 'TEST file versions', stf, mgr, 'icharge', now() + interval '5 days', 'todo', null, 'accepted', now(), now(), now(), null, false, 'none', null, null, null);
  folder := 'task/' || v_task || '/';
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by)
  values ('task', v_task, folder || 'TEST-v1.xlsx', 'TEST plan.xlsx', 1000, 'application/test', stf) returning id, file_key into a1, k1;
  select version into n from public.attachments where id = a1;
  r := r || E'\nF1 a new upload is version: ' || n || case when n = 1 then '' else ' (BAD, want 1)' end;

  -- F2 a new version takes the file's place: version 2, same key, the old one is kept and marked as replaced
  insert into storage.objects (bucket_id, name) values ('attachments', folder || 'TEST-v2.xlsx');
  a2 := public.replace_attachment(a1, folder || 'TEST-v2.xlsx', '  TEST plan (edited).xlsx ', 2000, 'application/test', ldr);
  select version, name || ' / ' || (file_key = k1)::text || ' / ' || (superseded_at is null)::text || ' / ' || (uploaded_by = ldr)::text into n, e from public.attachments where id = a2;
  r := r || E'\nF2 the new one, version / name / same key / current / uploader kept: ' || n || ' / ' || e
         || case when n = 2 and e = 'TEST plan (edited).xlsx / true / true / true' then '' else ' (BAD)' end;
  select (superseded_at is not null)::text || ' / ' || (deleted_at is null)::text || ' / ' || name into e from public.attachments where id = a1;
  r := r || E'\nF2 the old one, marked replaced / still kept / name: ' || e || case when e = 'true / true / TEST plan.xlsx' then '' else ' (BAD)' end;
  select count(*) filter (where superseded_at is null), count(*) into n, m from public.attachments where file_key = k1;
  r := r || E'\nF2 current versions / all versions of the file: ' || n || ' / ' || m || case when n = 1 and m = 2 then '' else ' (BAD, want 1 / 2)' end;

  -- F3 the replaced version cannot be replaced again (two people on the same file: the second is told to reload)
  insert into storage.objects (bucket_id, name) values ('attachments', folder || 'TEST-v3.xlsx');
  begin
    perform public.replace_attachment(a1, folder || 'TEST-v3.xlsx', 'TEST late.xlsx', 2000, 'application/test', stf);
    r := r || E'\nF3 replacing the old version again: accepted (BAD)';
  exception when others then r := r || E'\nF3 replacing the old version again is refused: ' || sqlerrm || case when sqlerrm like 'This file already has a newer version%' then '' else ' (BAD)' end; end;

  -- F4 a file from another record's folder is refused
  insert into storage.objects (bucket_id, name) values ('attachments', 'task/' || gen_random_uuid() || '/TEST-other.xlsx') returning name into e;
  begin
    perform public.replace_attachment(a2, e, 'TEST other.xlsx', 2000, 'application/test', stf);
    r := r || E'\nF4 a file from another folder: accepted (BAD)';
  exception when others then r := r || E'\nF4 a file from another folder is refused: ' || sqlerrm || case when sqlerrm = 'Not allowed.' then '' else ' (BAD)' end; end;

  -- F5 a file that never arrived in storage is refused
  begin
    perform public.replace_attachment(a2, folder || 'TEST-never-uploaded.xlsx', 'TEST ghost.xlsx', 2000, 'application/test', stf);
    r := r || E'\nF5 a file that is not in storage: accepted (BAD)';
  exception when others then r := r || E'\nF5 a file that is not in storage is refused: ' || sqlerrm || case when sqlerrm like 'The upload did not finish%' then '' else ' (BAD)' end; end;

  -- F6 too large, empty, or without a name: refused
  begin
    perform public.replace_attachment(a2, folder || 'TEST-v3.xlsx', 'TEST big.xlsx', 20971521, 'application/test', stf);
    r := r || E'\nF6 a file over 20 MB: accepted (BAD)';
  exception when others then r := r || E'\nF6 a file over 20 MB is refused: ' || sqlerrm || case when sqlerrm like 'File too large%' then '' else ' (BAD)' end; end;
  begin
    perform public.replace_attachment(a2, folder || 'TEST-v3.xlsx', '   ', 2000, 'application/test', stf);
    r := r || E'\nF6 a file without a name: accepted (BAD)';
  exception when others then r := r || E'\nF6 a file without a name is refused: ' || sqlerrm || case when sqlerrm = 'The file has no name.' then '' else ' (BAD)' end; end;
  select count(*) filter (where superseded_at is null), count(*) into n, m from public.attachments where file_key = k1;
  r := r || E'\nF6 after five refusals, current / all versions: ' || n || ' / ' || m || case when n = 1 and m = 2 then '' else ' (BAD, want 1 / 2)' end;

  -- F7 a third version: versions 1 and 2 are kept, 3 is the current one
  a3 := public.replace_attachment(a2, folder || 'TEST-v3.xlsx', 'TEST plan v3.xlsx', 3000, '', stf);
  select string_agg(version || case when superseded_at is null then ' current' else ' kept' end, ', ' order by version) into e from public.attachments where file_key = k1;
  r := r || E'\nF7 after a third version: ' || e || case when e = '1 kept, 2 kept, 3 current' then '' else ' (BAD)' end;

  -- F8 the table itself never holds two current versions, or the same version number twice
  begin
    insert into public.attachments (entity, entity_id, path, name, size_bytes, uploaded_by, file_key, version) values ('task', v_task, folder || 'TEST-x.xlsx', 'TEST x', 1, stf, k1, 4);
    r := r || E'\nF8 a second current version, written straight to the table: accepted (BAD)';
  exception when unique_violation then r := r || E'\nF8 a second current version is refused by the table: yes'; end;
  begin
    insert into public.attachments (entity, entity_id, path, name, size_bytes, uploaded_by, file_key, version, superseded_at) values ('task', v_task, folder || 'TEST-y.xlsx', 'TEST y', 1, stf, k1, 2, now());
    r := r || E'\nF8 version number 2 a second time: accepted (BAD)';
  exception when unique_violation then r := r || E'\nF8 the same version number twice is refused by the table: yes'; end;

  -- F9 a file that was removed cannot be replaced
  insert into public.attachments (entity, entity_id, path, name, size_bytes, uploaded_by, deleted_at) values ('task', v_task, folder || 'TEST-gone.xlsx', 'TEST gone', 1, stf, now()) returning id into a9;
  insert into storage.objects (bucket_id, name) values ('attachments', folder || 'TEST-v4.xlsx');
  begin
    perform public.replace_attachment(a9, folder || 'TEST-v4.xlsx', 'TEST again.xlsx', 2000, 'application/test', stf);
    r := r || E'\nF9 replacing a removed file: accepted (BAD)';
  exception when others then r := r || E'\nF9 replacing a removed file is refused: ' || sqlerrm || case when sqlerrm like 'This file is not there any more%' then '' else ' (BAD)' end; end;
  begin
    perform public.replace_attachment(gen_random_uuid(), folder || 'TEST-v4.xlsx', 'TEST again.xlsx', 2000, 'application/test', stf);
    r := r || E'\nF9 replacing a file that does not exist: accepted (BAD)';
  exception when others then r := r || E'\nF9 replacing a file that does not exist is refused: ' || sqlerrm || case when sqlerrm like 'This file is not there any more%' then '' else ' (BAD)' end; end;

  -- F10 only the app's server may call it; a signed-in person or a visitor cannot
  e := has_function_privilege('authenticated', 'public.replace_attachment(uuid, text, text, int, text, uuid)', 'execute')::text || ' / '
    || has_function_privilege('anon', 'public.replace_attachment(uuid, text, text, int, text, uuid)', 'execute')::text || ' / '
    || has_function_privilege('service_role', 'public.replace_attachment(uuid, text, text, int, text, uuid)', 'execute')::text;
  r := r || E'\nF10 may call it, signed-in person / visitor / the app''s server: ' || e || case when e = 'false / false / true' then '' else ' (BAD, want false / false / true)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', stf, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    perform public.replace_attachment(a3, folder || 'TEST-v4.xlsx', 'TEST direct.xlsx', 2000, 'application/test', stf);
    execute 'reset role';
    r := r || E'\nF10 the task''s owner calling it directly: accepted (BAD)';
  exception when insufficient_privilege then execute 'reset role'; r := r || E'\nF10 the task''s owner calling it directly is refused: yes'; end;

  -- F11 who sees the versions: the same people who see the record (all 3 versions for them, none for anyone else); nobody can change a row
  execute 'set local role authenticated';
  select count(*) into n from public.attachments where file_key = k1;
  begin update public.attachments set name = 'TEST hacked' where file_key = k1; get diagnostics m = row_count;
  exception when insufficient_privilege then m := -1; end;
  execute 'reset role';
  r := r || E'\nF11 the task''s owner sees versions: ' || n || case when n = 3 then '' else ' (BAD, want 3)' end;
  r := r || E'\nF11 the task''s owner changing a file row by hand: ' || case when m = -1 then 'refused' when m = 0 then '0 rows changed' else m || ' rows changed (BAD)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', cs, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.attachments where file_key = k1;
  execute 'reset role';
  r := r || E'\nF11 someone who is not on the task sees versions: ' || n || case when n = 0 then '' else ' (BAD, want 0)' end;
  perform set_config('request.jwt.claims', json_build_object('sub', ldr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.attachments where file_key = k1;
  execute 'reset role';
  r := r || E'\nF11 a Leader sees versions: ' || n || case when n = 3 then '' else ' (BAD, want 3)' end;

  -- F12 the files that were there before are untouched
  select count(*) into n from public.attachments where entity_id <> v_task and version = 1 and superseded_at is null;
  r := r || E'\nF12 files from before, still version 1 and current: ' || n || case when n = real_before then '' else ' (BAD, want ' || real_before || ')' end;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
