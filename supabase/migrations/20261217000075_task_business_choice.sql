-- Version 1.0.25 (owner's report and answer "Task choice wins", 17 Dec 2026): a task keeps the business chosen for it.
-- Before: a task inside a project always took the project's business, and the Business box of the New task form was ignored
-- without a word; "Edit task" could not change the business at all. Now the chosen business wins (with none given, the task
-- still takes its project's business), and "Edit task" can change it; the task history keeps the old and the new business
-- (the history rule already follows this field).
-- Only these lines of the two rules change; everything else is the live rule, copied unchanged.

CREATE OR REPLACE FUNCTION public.create_task(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_owner uuid := nullif(p ->> 'owner_id', '')::uuid;
  v_project uuid := nullif(p ->> 'project_id', '')::uuid;
  v_meeting uuid := nullif(p ->> 'meeting_id', '')::uuid;
  v_business public.business;
  v_check text;
  v_id uuid;
  v_line text;
  v_pos int := 0;
  w uuid;
  h uuid;
  v_title text := trim(coalesce(p ->> 'title', ''));
begin
  perform public.require(public.is_active_user(), 'Not allowed.');
  perform public.require(v_owner is not null, 'Choose who the task is assigned to.');
  perform public.require(nullif(p ->> 'due_at', '') is not null, 'A task needs a due date.');
  perform public.require(length(v_title) >= 2, 'Give the task a title.');
  -- The task's own Business choice wins, also inside a project (owner's answer "Task choice wins", 17 Dec 2026, version 1.0.25).
  -- With no choice given, the task takes its project's business.
  v_business := nullif(p ->> 'business', '')::public.business;
  if v_project is not null then
    perform public.require(public.can_see_project(v_project), 'Project not found.');
    if v_business is null then
      select business into v_business from public.projects where id = v_project;
    end if;
  end if;
  perform public.require(v_business is not null, 'Choose a business: iCharge, iScreen or Company.');
  if v_meeting is not null and public.in_meeting(v_meeting) and public.in_meeting(v_meeting, v_owner) then
    v_check := 'ok';
  else
    v_check := public.assign_check(v_owner, v_project);
  end if;
  perform public.require(v_check <> 'no', 'You can only assign tasks to yourself or people in your projects.');

  insert into public.tasks (project_id, parent_task_id, title, description, owner_id, assigned_by, due_at, priority, needs_approval,
                            follow_up_at, recurrence_rule, meeting_id, issue_id, business, assign_state, acknowledged_at)
  values (v_project, nullif(p ->> 'parent_task_id', '')::uuid, v_title, nullif(trim(coalesce(p ->> 'description', '')), ''), v_owner, v_me,
          (p ->> 'due_at')::timestamptz, coalesce(nullif(p ->> 'priority', '')::public.task_priority, 'normal'),
          coalesce((p ->> 'needs_approval')::boolean, false), nullif(p ->> 'follow_up_at', '')::timestamptz,
          nullif(p ->> 'recurrence_rule', ''), v_meeting, nullif(p ->> 'issue_id', '')::uuid, v_business,
          case when v_check = 'request' then 'requested' else 'accepted' end,
          case when v_owner = v_me then now() end)
  returning id into v_id;

  for w in select (jsonb_array_elements_text(coalesce(p -> 'watchers', '[]'::jsonb)))::uuid loop
    insert into public.task_watchers (task_id, profile_id) values (v_id, w) on conflict do nothing;
  end loop;
  for v_line in select trim(x) from jsonb_array_elements_text(coalesce(p -> 'checklist', '[]'::jsonb)) x loop
    if v_line <> '' then
      v_pos := v_pos + 1;
      insert into public.task_checklist (task_id, text, position) values (v_id, v_line, v_pos);
    end if;
  end loop;

  if v_check = 'request' then
    for h in select public.request_approvers(v_owner) loop
      perform public.notify(h, 'task_request', 'Task request for your team', v_title, '/tasks/' || v_id, 'task', v_id);
    end loop;
  else
    perform public.notify(v_owner, 'task_assigned', 'New task: ' || v_title, 'Due ' || public.fmt_due((p ->> 'due_at')::timestamptz) || '. Please acknowledge.',
                          '/tasks/' || v_id, 'task', v_id, coalesce(p ->> 'priority', '') = 'urgent');
  end if;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_task(p_id uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  t public.tasks;
  v_owner uuid;
  v_check text;
  h uuid;
begin
  select * into t from public.tasks where id = p_id and deleted_at is null for update;
  perform public.require(found and public.can_see_task(p_id), 'Task not found.');
  perform public.require(t.assigned_by = v_me or public.is_leader() or (t.owner_id = v_me and t.assigned_by = v_me), 'Only the person who assigned it (or a Leader) can edit this task.');
  v_owner := coalesce(nullif(p ->> 'owner_id', '')::uuid, t.owner_id);
  if v_owner <> t.owner_id then
    v_check := public.assign_check(v_owner, t.project_id);
    perform public.require(v_check <> 'no', 'You cannot assign this task to that person.');
  end if;
  update public.tasks set
    title = coalesce(nullif(trim(p ->> 'title'), ''), title),
    description = case when p ? 'description' then nullif(trim(p ->> 'description'), '') else description end,
    due_at = coalesce(nullif(p ->> 'due_at', '')::timestamptz, due_at),
    priority = coalesce(nullif(p ->> 'priority', '')::public.task_priority, priority),
    business = coalesce(nullif(p ->> 'business', '')::public.business, business),
    needs_approval = coalesce((p ->> 'needs_approval')::boolean, needs_approval),
    follow_up_at = case when p ? 'follow_up_at' then nullif(p ->> 'follow_up_at', '')::timestamptz else follow_up_at end,
    recurrence_rule = case when p ? 'recurrence_rule' then nullif(p ->> 'recurrence_rule', '') else recurrence_rule end,
    owner_id = v_owner,
    acknowledged_at = case when v_owner <> t.owner_id then (case when v_owner = v_me then now() end) else acknowledged_at end,
    assign_state = case when v_owner <> t.owner_id then (case when v_check = 'request' then 'requested' else 'accepted' end) else assign_state end
  where id = p_id;
  if v_owner <> t.owner_id then
    if v_check = 'request' then
      -- Another team: their head accepts first (same as a new task), so tell the head.
      for h in select public.request_approvers(v_owner) loop
        perform public.notify(h, 'task_request', 'Task request for your team', t.title, '/tasks/' || p_id, 'task', p_id);
      end loop;
    else
      perform public.notify(v_owner, 'task_assigned', 'Task reassigned to you: ' || t.title, 'Please acknowledge.', '/tasks/' || p_id, 'task', p_id);
    end if;
    perform public.notify(t.owner_id, 'task_reassigned', 'Task moved to someone else: ' || t.title, null, '/tasks', 'task', p_id);
  end if;
end;
$function$;

-- The task the owner reported (number 89): iScreen was chosen on the form and iCharge was saved. Set to iScreen at the owner's word.
update public.tasks set business = 'iscreen' where ref = 89 and business = 'icharge' and deleted_at is null;
