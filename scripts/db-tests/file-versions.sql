-- Database test for version 1.0.19 (owner's choice, 14 Dec 2026): a new version of an uploaded file takes the place of the file,
-- older versions are kept.
-- Run:  bash scripts/db-test.sh scripts/db-tests/file-versions.sql   (before a migration is applied: PRE=supabase/migrations/<that file>)
-- Lines U1 to U3 (version 1.0.20): an ordinary upload is listed only when the file really arrived in storage.
-- It runs inside a trial that is always undone, so live data, real files and real inboxes are untouched. TEST- accounts only.
-- Number counters are NOT undone with a trial (LESSONS L-037): the made-up task is number -1. Line N1 proves no real number was used.
do $$
declare ldr uuid; stf uuid; mgr uuid; cs uuid; v_task uuid := gen_random_uuid(); a1 uuid; a2 uuid; a3 uuid; a9 uuid; k1 uuid; r text := ''; e text; n int; m int;
  folder text; s1 bigint; c1 boolean; s2 bigint; c2 boolean; real_before int; fp1 text; fp2 text;
begin
  select id into ldr from public.profiles where employee_id = 'TEST-LDR';
  select id into stf from public.profiles where employee_id = 'TEST-STF';
  select id into mgr from public.profiles where employee_id = 'TEST-MGR';
  select id into cs from public.profiles where employee_id = 'TEST-CS';
  update public.profiles set active = true where id in (ldr, stf, mgr, cs);                    -- only inside this trial run
  select last_value, is_called into s1, c1 from public.tasks_ref_seq;
  select count(*) into real_before from public.attachments;

  -- F0 the files that were there before: every file (by its key) has exactly one current version. Real people upload new versions
  -- since 1.0.19, so the trial no longer expects every real file to be "version 1" (LESSONS L-053: never depend on the real data's state).
  select count(*), count(*) filter (where cur = 1) into n, m from (select file_key, count(*) filter (where superseded_at is null) as cur from public.attachments group by file_key) k;
  r := r || E'\nF0 files from before, kinds of file / of them with exactly one current version: ' || n || ' / ' || m
         || case when n = m and n > 0 then '' else ' (BAD, want both equal)' end;
  select md5(coalesce(string_agg(id::text || ':' || file_key::text || ':' || version || ':' || coalesce(superseded_at::text, '-') || ':' || coalesce(deleted_at::text, '-'), ',' order by id), '')) into fp1 from public.attachments;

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
  select count(*), md5(coalesce(string_agg(id::text || ':' || file_key::text || ':' || version || ':' || coalesce(superseded_at::text, '-') || ':' || coalesce(deleted_at::text, '-'), ',' order by id), ''))
    into n, fp2 from public.attachments where entity_id <> v_task;
  r := r || E'\nF12 files from before, how many / each one as it was (version, current or older, in the Trash or not): ' || n || ' / ' || case when fp2 = fp1 then 'unchanged' else 'changed' end
         || case when n = real_before and fp2 = fp1 then '' else ' (BAD, want ' || real_before || ' / unchanged)' end;

  -- U1 an ordinary upload (version 1.0.20): listed only when the file really arrived in storage, in that record's own folder
  begin
    perform public.add_attachment('task', v_task, folder || 'TEST-u-never-uploaded.pdf', 'TEST ghost.pdf', 500, 'application/test', stf);
    r := r || E'\nU1 an upload that is not in storage: listed (BAD)';
  exception when others then r := r || E'\nU1 an upload that is not in storage is refused: ' || sqlerrm || case when sqlerrm like 'The upload did not finish%' then '' else ' (BAD)' end; end;
  begin
    insert into storage.objects (bucket_id, name) values ('attachments', 'task/' || gen_random_uuid() || '/TEST-u-other.pdf') returning name into e;   -- a stored file, but in another task's folder
    perform public.add_attachment('task', v_task, e, 'TEST other.pdf', 500, 'application/test', stf);
    r := r || E'\nU1 an upload from another folder: listed (BAD)';
  exception when others then r := r || E'\nU1 an upload from another folder (a stored file: ' || (e like 'task/%/TEST-u-other.pdf' and e not like folder || '%')::text || ') is refused: ' || sqlerrm
         || case when sqlerrm = 'Not allowed.' and e like 'task/%/TEST-u-other.pdf' and e not like folder || '%' then '' else ' (BAD)' end; end;
  begin
    perform public.add_attachment('cs_case', v_task, 'cs_case/' || v_task || '/TEST.pdf', 'TEST.pdf', 500, 'application/test', stf);
    r := r || E'\nU1 an upload to a kind of record the app has no uploads for: listed (BAD)';
  exception when others then r := r || E'\nU1 an upload to a kind of record the app has no uploads for is refused: ' || sqlerrm || case when sqlerrm = 'Not allowed.' then '' else ' (BAD)' end; end;
  select count(*) into n from public.attachments where entity_id = v_task;
  insert into storage.objects (bucket_id, name) values ('attachments', folder || 'TEST-u-arrived.pdf');
  a9 := public.add_attachment('task', v_task, folder || 'TEST-u-arrived.pdf', ' TEST arrived.pdf ', 500, '', stf);
  select version || ' / ' || name || ' / ' || (superseded_at is null)::text || ' / ' || (mime is null)::text || ' / ' || (uploaded_by = stf)::text into e from public.attachments where id = a9;
  select count(*) into m from public.attachments where entity_id = v_task;
  r := r || E'\nU2 an upload that arrived, version / name / current / no type kept as nothing / uploader: ' || e || case when e = '1 / TEST arrived.pdf / true / true / true' then '' else ' (BAD)' end;
  r := r || E'\nU2 file rows added by 3 refusals and 1 upload: ' || (m - n) || case when m - n = 1 then '' else ' (BAD, want 1)' end;
  begin
    perform public.add_attachment('task', v_task, folder || 'TEST-u-arrived.pdf', 'TEST twice.pdf', 500, '', stf);
    r := r || E'\nU2 the same stored file listed a second time: accepted (BAD)';
  exception when unique_violation then r := r || E'\nU2 the same stored file cannot be listed twice: yes'; end;
  e := has_function_privilege('authenticated', 'public.add_attachment(text, uuid, text, text, int, text, uuid)', 'execute')::text || ' / '
    || has_function_privilege('anon', 'public.add_attachment(text, uuid, text, text, int, text, uuid)', 'execute')::text || ' / '
    || has_function_privilege('service_role', 'public.add_attachment(text, uuid, text, text, int, text, uuid)', 'execute')::text;
  r := r || E'\nU3 may call it, signed-in person / visitor / the app''s server: ' || e || case when e = 'false / false / true' then '' else ' (BAD, want false / false / true)' end;

  select last_value, is_called into s2, c2 from public.tasks_ref_seq;
  r := r || E'\nN1 real task numbers used up: ' || (s2 - s1) || case when s2 = s1 and c1 = c2 then '' else ' (BAD, want 0)' end;
  raise exception 'ROLLBACK-TEST-RESULTS%', r;
end $$;
