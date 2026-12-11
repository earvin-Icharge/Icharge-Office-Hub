-- Version 1.0.13: My day for Leaders is a follow-up page for everybody's work (owner's request and decisions, 11 Dec 2026):
--   * a task is "stale" when its owner has made no update for 3 working days;
--   * a Leader can nudge (one tap, the person gets a notification), at most once a day per task;
--   * Leaders only. Managers and staff keep their own My day.
-- Nothing the live pages use is changed or removed: one new table and three new functions.

-- Minutes in one working day, from the working hours in Settings.
create or replace function public.work_day_minutes()
returns int language sql stable security definer set search_path = '' as $$
  select greatest(1, (extract(epoch from ((public.setting('work_end') #>> '{}')::time - (public.setting('work_start') #>> '{}')::time)) / 60)::int);
$$;
revoke all on function public.work_day_minutes() from public, anon;
grant execute on function public.work_day_minutes() to authenticated, service_role;

-- ── Nudges ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create table public.task_nudges (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  by_id uuid not null references public.profiles (id),
  to_id uuid not null references public.profiles (id),
  day date not null,                                   -- Philippine date: one nudge a day per task and Leader
  at timestamptz not null default now(),
  unique (task_id, by_id, day)
);
create index task_nudges_task on public.task_nudges (task_id, at desc);
alter table public.task_nudges enable row level security;
create policy "task_nudges: leaders and the two people" on public.task_nudges for select to authenticated
  using (public.is_leader() or by_id = (select auth.uid()) or to_id = (select auth.uid()));
grant select on public.task_nudges to authenticated;
grant all on public.task_nudges to service_role;

-- A Leader asks for an update on a task. Who is asked: the owner; for finished work that waits for review, the person who reviews;
-- for an assignment that waits for the team head, the head. A second tap on the same day sends nothing.
create or replace function public.nudge_task(p_task uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.tasks; v_me uuid := (select auth.uid()); v_name text; v_to uuid[]; v_body text; v_names text; v_new int; h uuid;
begin
  perform public.require(public.is_leader(), 'Only a Leader sends a nudge.');
  select * into t from public.tasks where id = p_task and deleted_at is null;
  perform public.require(t.id is not null, 'This task is not there any more.');
  select name into v_name from public.profiles where id = v_me;
  if t.status = 'done' and t.approval_state = 'pending' then
    v_to := array[t.assigned_by]; v_body := v_name || ' asks you to review this finished task.';
  elsif t.status in ('todo', 'in_progress', 'waiting') and t.assign_state = 'requested' then
    v_to := array(select public.heads_of(t.owner_id)); v_body := v_name || ' asks you to accept or decline this assignment.';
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
$$;
revoke all on function public.nudge_task(uuid) from public, anon;
grant execute on function public.nudge_task(uuid) to authenticated;

-- ── The Leader's My day ─────────────────────────────────────────────────────────────────────────────────────────────
-- Everything the page shows, in one answer: the numbers for the story, the tasks that need follow-up (most urgent first),
-- the running projects with their progress and health, the people, and the latest updates. Leaders only.
create or replace function public.leader_day(p_business text default 'all')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
           t.waiting_on, t.assign_state, a.last_at,
           t.assign_state = 'accepted' and t.due_at < now() as is_overdue,
           t.assign_state = 'accepted' and a.last_at < now() - make_interval(days => v_stale - 1) and public.working_minutes(a.last_at, now()) >= v_stale * v_day as is_stale,
           t.assign_state = 'accepted' and t.status = 'waiting' as is_waiting,
           t.assign_state = 'requested' as is_requested,
           t.assign_state = 'accepted' and t.acknowledged_at is null and t.owner_id <> t.assigned_by and public.working_minutes(t.created_at, now()) >= v_day as is_unack
      from tk t join act a on a.id = t.id
  ),
  fl as (                          -- what needs follow-up: open tasks with a reason, and finished work that waits for review
    select o.id, o.ref, o.title, o.business, o.owner_id, o.assigned_by, o.project_id, o.due_at, o.status, o.priority, o.waiting_on, o.last_at, o.assign_state,
           array_remove(array[case when o.is_overdue then 'overdue' end, case when o.is_stale then 'stale' end, case when o.is_waiting then 'waiting' end,
                              case when o.is_requested then 'requested' end, case when o.is_unack then 'unack' end], null) as reasons
      from op o where o.is_overdue or o.is_stale or o.is_waiting or o.is_requested or o.is_unack
    union all
    select t.id, t.ref, t.title, t.business::text, t.owner_id, t.assigned_by, t.project_id, t.due_at, t.status::text, t.priority::text, t.waiting_on, coalesce(t.completed_at, t.updated_at), t.assign_state,
           array['review']
      from tk t where t.status = 'done' and t.approval_state = 'pending'
  ),
  fx as (
    select f.*, array_position(array['overdue', 'stale', 'waiting', 'requested', 'unack', 'review'], f.reasons[1]) as rank,
           case when 'overdue' = any (f.reasons) then greatest(0, v_today - (f.due_at at time zone 'Asia/Manila')::date) end as late_days,
           floor(public.working_minutes(f.last_at, now())::numeric / v_day)::int as quiet_days,
           case when f.reasons[1] = 'review' then array[f.assigned_by]
                when f.assign_state = 'requested' then array(select public.heads_of(f.owner_id))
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
$$;
revoke all on function public.leader_day(text) from public, anon;
grant execute on function public.leader_day(text) to authenticated;
