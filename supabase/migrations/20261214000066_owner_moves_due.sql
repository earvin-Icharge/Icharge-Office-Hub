-- Version 1.0.21 (the team's request and the owner's answer, 14 Dec 2026: "Owner changes it freely"): the person doing a task can
-- change its due date. Until now only the person who assigned it, or a Leader, could (Edit task). The one who assigned it is told,
-- and the task history keeps the old and the new date (the history trigger on tasks does that for every change).
-- Adds only: the live pages do not call this until the new pages are published.

create or replace function public.set_task_due(p_id uuid, p_due timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.tasks; v_name text;
begin
  select * into t from public.tasks where id = p_id and deleted_at is null for update;
  perform public.require(found and public.can_see_task(p_id), 'Task not found.');
  perform public.require(t.owner_id = v_me, 'Only the task''s owner can change the due date here.');
  perform public.require(t.assign_state = 'accepted' and t.status not in ('done', 'cancelled'), 'This task is closed. Its due date cannot be changed.');
  perform public.require(p_due is not null, 'Pick the new due date and time.');
  if p_due = t.due_at then return; end if;                                   -- the same date: nothing to save, nobody to tell
  update public.tasks set due_at = p_due where id = p_id;
  select name into v_name from public.profiles where id = v_me;
  -- notify() leaves out the person who made the change, so an owner who assigned the task to themselves is not told
  perform public.notify(t.assigned_by, 'task_due_changed', 'Due date changed: ' || t.title,
                        coalesce(v_name, 'The owner') || ' moved it from ' || public.fmt_due(t.due_at) || ' to ' || public.fmt_due(p_due) || '.', '/tasks/' || p_id, 'task', p_id);
end $$;
revoke all on function public.set_task_due(uuid, timestamptz) from public, anon;
grant execute on function public.set_task_due(uuid, timestamptz) to authenticated;
