-- Version 1.0.24 (a teammate's request passed on by the owner, and the owner's answers of 16 Dec 2026).
-- 1. A switched-off account is no team head. Before, a department whose saved head was a switched-off account left a request to
--    that team waiting with nobody told (one real task waited six days). heads_of() now gives only active people, so the rule that
--    was already there takes over: no team head -> the Leaders accept the request and are told.
-- 2. A waiting request is followed up with the people who can accept it (team heads, or the Leaders when there is none): the nudge,
--    the Leader's My day and the morning digest now use request_approvers() like the request itself and its reminder.
-- 3. team_heads(): the team heads of the given people, for the task pages ("Team head: ...").
-- 4. Wording (owner's answer "Assigned by / Assigned to"): messages about tasks no longer say "owner".
-- Nothing is removed and no table changes.

create or replace function public.heads_of(p_profile uuid)
 returns setof uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  select h.id from public.profiles p join public.profiles h on h.id = p.supervisor_id and h.active where p.id = p_profile
  union
  select h.id from public.profiles p join public.departments d on d.id = p.department_id join public.profiles h on h.id = d.head_id and h.active
   where p.id = p_profile;
$function$;

-- The team heads of each given person: supervisor first, then the head of the department; never the person themself.
create or replace function public.team_heads(p_people uuid[])
 returns table (person_id uuid, head_id uuid, head_name text, pos int)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select p.id, h.id, h.name, case when h.id = p.supervisor_id then 1 else 2 end
    from public.profiles p
    cross join lateral public.heads_of(p.id) x(hid)
    join public.profiles h on h.id = x.hid
   where public.is_active_user() and p.id = any (p_people) and h.id <> p.id
   order by p.id, 4, h.name;
$function$;
revoke all on function public.team_heads(uuid[]) from public, anon;
grant execute on function public.team_heads(uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.nudge_task(p_task uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.tasks; v_me uuid := (select auth.uid()); v_name text; v_to uuid[]; v_body text; v_names text; v_new int; h uuid;
begin
  perform public.require(public.is_leader(), 'Only a Leader sends a nudge.');
  select * into t from public.tasks where id = p_task and deleted_at is null;
  perform public.require(t.id is not null, 'This task is not there any more.');
  select name into v_name from public.profiles where id = v_me;
  if t.status = 'done' and t.approval_state = 'pending' then
    v_to := array(select public.task_approvers(t.owner_id, t.assigned_by)); v_body := v_name || ' asks you to check and approve this finished task.';
  elsif t.status in ('todo', 'in_progress', 'waiting') and t.assign_state = 'requested' then
    v_to := array(select public.request_approvers(t.owner_id)); v_body := v_name || ' asks you to accept or decline this assignment.';
  elsif t.status in ('todo', 'in_progress', 'waiting') and t.assign_state = 'accepted' then
    v_to := array[t.owner_id]; v_body := v_name || ' asks for an update on this task.';
  else
    perform public.require(false, 'This task is finished. It needs no nudge.');
  end if;
  v_to := array(select p.id from public.profiles p where p.id = any (v_to) and p.active and p.id <> v_me order by p.name);
  perform public.require(coalesce(array_length(v_to, 1), 0) > 0, 'There is nobody else to ask about this task.');
  select string_agg(name, ', ' order by name) into v_names from public.profiles where id = any (v_to);
  insert into public.task_nudges (task_id, by_id, to_id, day) values (t.id, v_me, v_to[1], public.manila_now()::date)
    on conflict (task_id, by_id, day) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then return jsonb_build_object('to', v_names, 'again', true); end if;
  foreach h in array v_to loop
    perform public.notify(h, 'nudge', 'Update please: ' || t.title, v_body, '/tasks/' || t.id, 'task', t.id);
  end loop;
  return jsonb_build_object('to', v_names, 'again', false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.leader_day(p_business text DEFAULT 'all'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_biz text := case when p_business in ('icharge', 'iscreen') then p_business else 'all' end;
  v_day int := public.work_day_minutes();
  v_stale int := 3;                                                  -- working days without an update from the owner (owner decision)
  v_today date := public.manila_now()::date;
  v_week timestamptz := date_trunc('week', public.manila_now()) at time zone 'Asia/Manila';
  v_from date;
  v_since timestamptz;
  v jsonb;
begin
  perform public.require(public.is_leader(), 'Only Leaders see the follow-up page.');
  -- "Latest updates" go back to the start of the working day before today.
  v_from := v_today - 1;
  for i in 1..10 loop exit when public.is_working_day(v_from); v_from := v_from - 1; end loop;
  v_since := v_from::timestamp at time zone 'Asia/Manila';

  with tk as materialized (
    select t.* from public.tasks t where t.deleted_at is null and (v_biz = 'all' or t.business::text = v_biz)
  ),
  act as materialized (            -- each open task: when its owner last did something on it (a change, a comment), or when it became theirs
    select t.id, greatest(t.created_at,
        coalesce((select max(h.at) from public.task_history h where h.task_id = t.id and (h.actor_id = t.owner_id or h.field = 'owner_id')), t.created_at),
        coalesce((select max(c.created_at) from public.task_comments c where c.task_id = t.id and c.author_id = t.owner_id), t.created_at)) as last_at
      from tk t where t.status in ('todo', 'in_progress', 'waiting') and t.assign_state in ('accepted', 'requested')
  ),
  op as materialized (
    select t.id, t.ref, t.title, t.business::text as business, t.owner_id, t.assigned_by, t.project_id, t.due_at, t.status::text as status, t.priority::text as priority,
           t.waiting_on, t.assign_state, t.needs_approval, a.last_at,
           t.assign_state = 'accepted' and t.due_at < now() as is_overdue,
           t.assign_state = 'accepted' and a.last_at < now() - make_interval(days => v_stale - 1) and public.working_minutes(a.last_at, now()) >= v_stale * v_day as is_stale,
           t.assign_state = 'accepted' and t.status = 'waiting' as is_waiting,
           t.assign_state = 'requested' as is_requested,
           t.assign_state = 'accepted' and t.acknowledged_at is null and t.owner_id <> t.assigned_by and public.working_minutes(t.created_at, now()) >= v_day as is_unack
      from tk t join act a on a.id = t.id
  ),
  fl as (                          -- what needs follow-up: open tasks with a reason, and finished work that waits for review
    select o.id, o.ref, o.title, o.business, o.owner_id, o.assigned_by, o.project_id, o.due_at, o.status, o.priority, o.waiting_on, o.last_at, o.assign_state, o.needs_approval,
           array_remove(array[case when o.is_overdue then 'overdue' end, case when o.is_stale then 'stale' end, case when o.is_waiting then 'waiting' end,
                              case when o.is_requested then 'requested' end, case when o.is_unack then 'unack' end], null) as reasons
      from op o where o.is_overdue or o.is_stale or o.is_waiting or o.is_requested or o.is_unack
    union all
    select t.id, t.ref, t.title, t.business::text, t.owner_id, t.assigned_by, t.project_id, t.due_at, t.status::text, t.priority::text, t.waiting_on, coalesce(t.completed_at, t.updated_at), t.assign_state, t.needs_approval,
           array['review']
      from tk t where t.status = 'done' and t.approval_state = 'pending'
  ),
  fx as (
    select f.*, array_position(array['overdue', 'stale', 'waiting', 'requested', 'unack', 'review'], f.reasons[1]) as rank,
           case when 'overdue' = any (f.reasons) then greatest(0, v_today - (f.due_at at time zone 'Asia/Manila')::date) end as late_days,
           floor(public.working_minutes(f.last_at, now())::numeric / v_day)::int as quiet_days,
           case when f.reasons[1] = 'review' then array(select public.task_approvers(f.owner_id, f.assigned_by))
                when f.assign_state = 'requested' then array(select public.request_approvers(f.owner_id))
                else array[f.owner_id] end as to_ids
      from fl f
  ),
  pj as (                          -- running projects: progress from their tasks, and when anything last moved
    select p.id, p.name, p.business::text as business, p.status, p.due_date, p.owner_id, s.total, s.done, s.open, s.overdue,
           greatest(p.updated_at, coalesce(s.last_task, p.updated_at), coalesce(s.last_comment, p.updated_at)) as last_at
      from public.projects p
      cross join lateral (
        select count(*) filter (where t.status <> 'cancelled')::int as total, count(*) filter (where t.status = 'done')::int as done,
               count(*) filter (where t.status in ('todo', 'in_progress', 'waiting'))::int as open,
               count(*) filter (where t.status in ('todo', 'in_progress', 'waiting') and t.assign_state = 'accepted' and t.due_at < now())::int as overdue,
               max(t.updated_at) as last_task,
               (select max(c.created_at) from public.task_comments c join public.tasks t2 on t2.id = c.task_id where t2.project_id = p.id and t2.deleted_at is null) as last_comment
          from public.tasks t where t.project_id = p.id and t.deleted_at is null) s
     where p.deleted_at is null and p.status in ('planning', 'active', 'on_hold') and (v_biz = 'all' or p.business::text = v_biz)
  ),
  px as (
    select j.*, floor(public.working_minutes(j.last_at, now())::numeric / v_day)::int as quiet_days from pj j
  ),
  py as (
    select x.*, case when x.status = 'on_hold' then 'hold'
                     when x.due_date is not null and x.due_date < v_today then 'late'
                     when x.overdue > 0 or (x.open > 0 and x.quiet_days >= v_stale) then 'risk'
                     when x.total = 0 then 'empty'
                     else 'ok' end as health
      from px x
  ),
  pe as (                          -- every active person: their open work and when they last updated anything
    select p.id, p.name, p.access_level::text as level, d.name as dept,
           (select count(*) from op o where o.owner_id = p.id and o.assign_state = 'accepted')::int as open,
           (select count(*) from op o where o.owner_id = p.id and o.is_overdue)::int as overdue,
           (select count(*) from op o where o.owner_id = p.id and o.is_stale)::int as stale,
           (select count(*) from tk t where t.owner_id = p.id and t.status = 'done' and t.completed_at >= v_week)::int as done_week,
           nullif(greatest(coalesce((select max(h.at) from public.task_history h where h.actor_id = p.id), '-infinity'),
                           coalesce((select max(c.created_at) from public.task_comments c where c.author_id = p.id), '-infinity')), '-infinity') as last_at
      from public.profiles p left join public.departments d on d.id = p.department_id
     where p.active
  ),
  up as (                          -- what happened on tasks since the working day before today
    select h.at, h.actor_id, t.id as task_id, t.ref, t.title,
           case when h.field = 'created' then 'created'
                when h.field = 'status' and h.new_value = 'done' then 'done'
                when h.field = 'status' and h.new_value = 'in_progress' then 'started'
                when h.field = 'status' and h.new_value = 'waiting' then 'waiting'
                when h.field = 'status' and h.new_value = 'cancelled' then 'cancelled'
                when h.field = 'status' and h.new_value = 'todo' and h.old_value = 'done' then 'reopened'
                when h.field = 'due_at' then 'moved'
                when h.field = 'owner_id' then 'reassigned' end as kind,
           case when h.field = 'status' and h.new_value = 'done' then left(t.completion_note, 200)
                when h.field = 'status' and h.new_value = 'waiting' then left(t.waiting_on, 200)
                when h.field = 'owner_id' then (select name from public.profiles where id::text = h.new_value)
                when h.field = 'due_at' then h.new_value end as detail
      from public.task_history h join tk t on t.id = h.task_id
     where h.at >= v_since and h.field in ('created', 'status', 'due_at', 'owner_id')
    union all
    select c.created_at, c.author_id, t.id, t.ref, t.title, 'comment', left(c.body, 200)
      from public.task_comments c join tk t on t.id = c.task_id where c.created_at >= v_since
  )
  select jsonb_build_object(
    'as_of', now(), 'business', v_biz, 'stale_days', v_stale, 'since', v_from,
    'sum', jsonb_build_object(
      'people', (select count(*) from pe),
      'open', (select count(*) from op where assign_state = 'accepted'),
      'due_today', (select count(*) from op where assign_state = 'accepted' and (due_at at time zone 'Asia/Manila')::date = v_today),
      'overdue', (select count(*) from op where is_overdue),
      'stale', (select count(*) from op where is_stale),
      'waiting', (select count(*) from op where is_waiting),
      'requested', (select count(*) from op where is_requested),
      'unack', (select count(*) from op where is_unack),
      'review', (select count(*) from fl where reasons[1] = 'review'),
      'follow', (select count(*) from fl),
      'done_today', (select count(*) from tk where status = 'done' and (completed_at at time zone 'Asia/Manila')::date = v_today),
      'done_week', (select count(*) from tk where status = 'done' and completed_at >= v_week),
      'projects', (select count(*) from py where health <> 'hold'),
      'projects_late', (select count(*) from py where health = 'late'),
      'projects_risk', (select count(*) from py where health = 'risk')),
    'follow', (select coalesce(jsonb_agg(to_jsonb(x) order by x.rank, coalesce(x.late_days, 0) desc, x.quiet_days desc, x.due_at, x.ref), '[]'::jsonb) from (
      select f.id, f.ref, f.title, f.business, f.owner_id, o.name as owner, ab.name as assigner, f.project_id, p.name as project, f.due_at, f.status, f.priority, f.waiting_on, f.last_at,
             f.reasons, f.rank, f.late_days, f.quiet_days,
             -- who checks and approves it when done: nobody (a normal task), a Leader (the owner made it for themselves), or the one who assigned it
             case when not f.needs_approval then 'none' when f.owner_id = f.assigned_by then 'leader' else 'assigner' end as approval,
             f.reasons[1] = 'review' and f.owner_id <> v_me as can_approve,
             (select string_agg(q.name, ', ' order by q.name) from public.profiles q where q.id = any (f.to_ids) and q.id <> v_me) as ask,
             exists (select 1 from public.task_nudges n where n.task_id = f.id and n.by_id = v_me and n.day = v_today) as asked_today,
             n.at as asked_at, nb.name as asked_by
        from fx f
        left join public.profiles o on o.id = f.owner_id
        left join public.profiles ab on ab.id = f.assigned_by
        left join public.projects p on p.id = f.project_id
        left join lateral (select n.at, n.by_id from public.task_nudges n where n.task_id = f.id order by n.at desc limit 1) n on true
        left join public.profiles nb on nb.id = n.by_id
       order by f.rank, coalesce(f.late_days, 0) desc, f.quiet_days desc, f.due_at, f.ref limit 200) x),
    'projects', (select coalesce(jsonb_agg(to_jsonb(x) order by x.sort, x.due_date nulls last, x.name), '[]'::jsonb) from (
      select y.id, y.name, y.business, y.status, y.due_date, o.name as owner, y.total, y.done, y.open, y.overdue, y.last_at, y.quiet_days, y.health,
             array_position(array['late', 'risk', 'empty', 'ok', 'hold'], y.health) as sort
        from py y left join public.profiles o on o.id = y.owner_id) x),
    'people', (select coalesce(jsonb_agg(to_jsonb(e) order by e.overdue desc, e.stale desc, e.open desc, e.name), '[]'::jsonb) from pe e),
    'updates', (select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc), '[]'::jsonb) from (
      select u.at, coalesce(a.name, '') as who, u.kind, u.task_id, u.ref, u.title, u.detail
        from up u left join public.profiles a on a.id = u.actor_id where u.kind is not null order by u.at desc limit 60) x)
  ) into v;
  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_daily_digest()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p record;
  v_today date := public.manila_now()::date;
  n_today int; n_over int; n_appr int;
  parts text[];
begin
  if public.manila_now()::time < (public.setting('digest_time') #>> '{}')::time then return; end if;
  for p in select * from public.profiles where active loop
    if not public.once(p.id, 'digest', v_today::text) then continue; end if;
    select count(*) filter (where (due_at at time zone 'Asia/Manila')::date = v_today), count(*) filter (where due_at < now())
      into n_today, n_over
      from public.tasks where owner_id = p.id and deleted_at is null and assign_state = 'accepted' and status in ('todo', 'in_progress', 'waiting');
    select (select count(*) from public.tasks t where t.approval_state = 'pending' and t.status = 'done' and t.deleted_at is null and p.id in (select public.task_approvers(t.owner_id, t.assigned_by)))
         + (select count(*) from public.tasks t where t.assign_state = 'requested' and t.deleted_at is null and p.id in (select public.request_approvers(t.owner_id)))
         + (select count(*) from public.leave_requests where approver_id = p.id and status = 'pending')
         + case when p.access_level = 'leader' then (select count(*) from public.access_requests where status = 'proposed')
                                                   + (select count(*) from public.invites where status = 'proposed')
                                                   + (select count(*) from public.access_changes where status = 'proposed') else 0 end
         + case when p.hr_access then (select count(*) from public.access_requests where status in ('pending', 'sent_back')) else 0 end
      into n_appr;
    if n_today + n_over + n_appr = 0 then continue; end if;
    parts := array_remove(array[
      case when n_today > 0 then n_today || ' due today' end,
      case when n_over > 0 then n_over || ' overdue' end,
      case when n_appr > 0 then n_appr || ' waiting for your approval' end], null);
    insert into public.notifications (profile_id, kind, title, body, url)
    values (p.id, 'digest', 'Your day: ' || array_to_string(parts, ', '), 'Open My day for the details.', '/today');
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_task_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  t record;
  h uuid;
  v_now timestamp := public.manila_now();
  v_today date := public.manila_now()::date;
  v_ack_min int := (public.setting('ack_hours') #>> '{}')::int * 60;
  v_day_min int := extract(epoch from ((public.setting('work_end') #>> '{}')::time - (public.setting('work_start') #>> '{}')::time)) / 60;
  v_days int;
begin
  for t in
    select * from public.tasks
     where deleted_at is null and assign_state = 'accepted' and status in ('todo', 'in_progress', 'waiting')
  loop
    -- Acknowledge within 4 working hours; after 1 working day tell the Manager.
    if t.acknowledged_at is null and t.owner_id <> t.assigned_by then
      if public.working_minutes(t.created_at, now()) >= v_ack_min and public.once(t.id, 'ack_reminder') then
        perform public.notify(t.owner_id, 'ack_reminder', 'Please acknowledge: ' || t.title, 'Assigned to you and not acknowledged yet.', '/tasks/' || t.id, 'task', t.id);
      end if;
      if public.working_minutes(t.created_at, now()) >= v_day_min and public.once(t.id, 'escalation_ack') then
        for h in select public.heads_of(t.owner_id) loop
          perform public.notify(h, 'escalation_ack', 'Not acknowledged after 1 working day: ' || t.title,
            (select name from public.profiles where id = t.owner_id) || ' has not acknowledged this task.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end if;

    -- 1 day before due.
    if t.due_at > now() and t.due_at <= now() + interval '24 hours' and (t.due_at at time zone 'Asia/Manila')::date > v_today
       and public.once(t.id, 'due_tomorrow', to_char(t.due_at, 'YYYYMMDDHH24MI')) then
      perform public.notify(t.owner_id, 'due_tomorrow', 'Due tomorrow: ' || t.title, 'Due ' || public.fmt_due(t.due_at) || '.', '/tasks/' || t.id, 'task', t.id);
    end if;
    -- 9:00 am on the due date.
    if (t.due_at at time zone 'Asia/Manila')::date = v_today and v_now::time >= time '09:00'
       and public.once(t.id, 'due_today', v_today::text) then
      perform public.notify(t.owner_id, 'due_today', 'Due today: ' || t.title, 'Due ' || public.fmt_due(t.due_at) || '.', '/tasks/' || t.id, 'task', t.id, t.priority = 'urgent');
    end if;
    -- Daily while overdue (from 9:00 am).
    if t.due_at < now() and v_now::time >= time '09:00' and public.once(t.id, 'overdue_daily', v_today::text) then
      perform public.notify(t.owner_id, 'overdue', 'Overdue: ' || t.title, 'Was due ' || public.fmt_due(t.due_at) || '.', '/tasks/' || t.id, 'task', t.id, t.priority = 'urgent');
    end if;
    -- Overdue 2 working days -> Manager; 5 working days -> Leader.
    if t.due_at < now() then
      v_days := public.working_minutes(t.due_at, now()) / greatest(v_day_min, 1);
      if v_days >= 2 and public.once(t.id, 'escalation_overdue2', to_char(t.due_at, 'YYYYMMDDHH24MI')) then
        for h in select public.heads_of(t.owner_id) loop
          perform public.notify(h, 'escalation_overdue', 'Overdue 2 working days: ' || t.title,
            'Assigned to: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
      if v_days >= 5 and public.once(t.id, 'escalation_overdue5', to_char(t.due_at, 'YYYYMMDDHH24MI')) then
        for h in select public.leaders() loop
          perform public.notify(h, 'escalation_overdue', 'Overdue 5 working days: ' || t.title,
            'Assigned to: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end if;
    -- Follow-up date for the assigner.
    if t.follow_up_at is not null and t.follow_up_at <= now() and public.once(t.id, 'follow_up', to_char(t.follow_up_at, 'YYYYMMDDHH24MI')) then
      perform public.notify(t.assigned_by, 'follow_up', 'Follow up: ' || t.title, 'Assigned to: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
    end if;
  end loop;

  -- Waiting on someone's decision: one reminder a day from 9:00 am, starting the day after.
  if v_now::time >= time '09:00' and public.is_working_day(v_today) then
    -- Done tasks waiting for approval: by the one who assigned them, or by a Leader when the owner made the task for themselves.
    for t in select * from public.tasks where deleted_at is null and status = 'done' and approval_state = 'pending'
                and (coalesce(completed_at, updated_at) at time zone 'Asia/Manila')::date < v_today loop
      if public.once(t.id, 'review_reminder', v_today::text) then
        for h in select public.task_approvers(t.owner_id, t.assigned_by) loop
          perform public.notify(h, 'review_reminder', 'Waiting for your approval: ' || t.title,
            (select name from public.profiles where id = t.owner_id) || ' marked it done.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end loop;
    -- Requests to another team waiting for that team's head.
    for t in select * from public.tasks where deleted_at is null and assign_state = 'requested' and status in ('todo', 'in_progress', 'waiting')
                and (updated_at at time zone 'Asia/Manila')::date < v_today loop
      if public.once(t.id, 'request_reminder', v_today::text) then
        for h in select public.request_approvers(t.owner_id) loop
          perform public.notify(h, 'task_request', 'Task request still waiting: ' || t.title, 'Accept or decline it in Tasks.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end loop;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.acknowledge_task(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.tasks set acknowledged_at = now()
   where id = p_id and owner_id = (select auth.uid()) and acknowledged_at is null and deleted_at is null and assign_state = 'accepted';
  perform public.require(found, 'Only the person the task is assigned to can acknowledge it.');
end;
$function$;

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
  if v_project is not null then
    perform public.require(public.can_see_project(v_project), 'Project not found.');
    select business into v_business from public.projects where id = v_project;
  else
    v_business := nullif(p ->> 'business', '')::public.business;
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

CREATE OR REPLACE FUNCTION public.set_task_due(p_id uuid, p_due timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_me uuid := (select auth.uid()); t public.tasks; v_name text;
begin
  select * into t from public.tasks where id = p_id and deleted_at is null for update;
  perform public.require(found and public.can_see_task(p_id), 'Task not found.');
  perform public.require(t.owner_id = v_me, 'Only the person the task is assigned to can change the due date here.');
  perform public.require(t.assign_state = 'accepted' and t.status not in ('done', 'cancelled'), 'This task is closed. Its due date cannot be changed.');
  perform public.require(p_due is not null, 'Pick the new due date and time.');
  if p_due = t.due_at then return; end if;                                   -- the same date: nothing to save, nobody to tell
  update public.tasks set due_at = p_due where id = p_id;
  select name into v_name from public.profiles where id = v_me;
  -- notify() leaves out the person who made the change, so an owner who assigned the task to themselves is not told
  perform public.notify(t.assigned_by, 'task_due_changed', 'Due date changed: ' || t.title,
                        coalesce(v_name, 'The assigned person') || ' moved it from ' || public.fmt_due(t.due_at) || ' to ' || public.fmt_due(p_due) || '.', '/tasks/' || p_id, 'task', p_id);
end $function$;
