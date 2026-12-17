-- Version 1.0.27 (owner's request, 17 Dec 2026): "Uploaded items in the tasks should automatically reflect in its project
-- umbrella and no need to reupload."
-- A reader for the project page: every file (every version) uploaded on the tasks of one project, with the task it sits on.
-- It runs with the rights of the person who asks (security invoker), so the existing rules decide what comes back:
-- a person gets a task's files only if that person can see the task. Nothing is copied, nothing is stored twice.
-- Files of tasks in the Trash and files that were removed are left out.
create or replace function public.project_task_files(p_project uuid)
returns table (id uuid, name text, size_bytes integer, created_at timestamptz, file_key uuid, version integer,
               superseded_at timestamptz, uploaded_by uuid, task_id uuid)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.name, a.size_bytes, a.created_at, a.file_key, a.version, a.superseded_at, a.uploaded_by, t.id
  from public.tasks t
  join public.attachments a on a.entity = 'task' and a.entity_id = t.id
  where t.project_id = p_project and t.deleted_at is null and a.deleted_at is null
  order by a.created_at, a.id;
$$;
revoke all on function public.project_task_files(uuid) from public, anon;
grant execute on function public.project_task_files(uuid) to authenticated, service_role;
