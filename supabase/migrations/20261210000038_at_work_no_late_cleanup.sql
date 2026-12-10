-- Step 2 of 2 for the owner decisions of 10 Dec 2026 (see 20261210000037): remove what the old pages still read.
-- Apply only after the new pages are live (LESSONS L-027).
alter table public.attendance drop column late_minutes, drop column undertime_minutes;
alter table public.hr_records drop constraint hr_records_shift_grace, drop column shift_grace;

CREATE OR REPLACE FUNCTION public.performance_snapshot(p_profile uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m0 date := date_trunc('month', p_month)::date;
  m1 date := (date_trunc('month', p_month) + interval '1 month')::date;
  t0 timestamptz := m0::timestamp at time zone 'Asia/Manila';
  t1 timestamptz := m1::timestamp at time zone 'Asia/Manila';
  r jsonb;
  v_cs jsonb := null;
begin
  perform public.require(public.can_see_performance(p_profile), 'Not allowed.');
  if exists (select 1 from public.profiles p join public.departments d on d.id = p.department_id where p.id = p_profile and d.code = 'cs') then
    -- CS KPIs computed here for the person (the snapshot's own access rule already applies).
    with c as (select x.*, ty.fix_minutes from public.cs_cases x join public.cs_case_types ty on ty.code = x.type_code where x.owner_id = p_profile and x.deleted_at is null),
         created as (select * from c where created_at >= t0 and created_at < t1),
         solved as (select *, greatest(0, extract(epoch from solved_at - created_at) / 60 - waiting_clock_minutes) as solve_clock from c where solved_at >= t0 and solved_at < t1)
    select jsonb_build_object(
      'reply_15', (select round(100.0 * count(*) filter (where first_reply_at is not null and public.cs_working_minutes(created_at, first_reply_at) <= case when channel = 'email' then 240 else 15 end) / nullif(count(*), 0), 1) from created),
      'solved_in_target', (select round(100.0 * count(*) filter (where solve_clock <= fix_minutes) / nullif(count(*), 0), 1) from solved),
      'rating', (select round(avg(rating), 2) from solved where rating is not null),
      'handled', (select count(*) from solved),
      'quality', (select round(avg(score), 2) from public.cs_quality_reviews where profile_id = p_profile and month = m0)) into v_cs;
  end if;
  select jsonb_build_object(
    'tasks_completed', (select count(*) from public.tasks where owner_id = p_profile and deleted_at is null and status = 'done' and completed_at >= t0 and completed_at < t1),
    'on_time_pct', (select round(100.0 * count(*) filter (where completed_at <= due_at) / nullif(count(*), 0), 1) from public.tasks
                     where owner_id = p_profile and deleted_at is null and status = 'done' and completed_at >= t0 and completed_at < t1),
    'overdue', (select count(*) from public.tasks where owner_id = p_profile and deleted_at is null and status in ('todo', 'in_progress', 'waiting') and due_at < least(now(), t1)),
    'reopened', (select coalesce(sum(reopen_count), 0) from public.tasks where owner_id = p_profile and deleted_at is null and completed_at >= t0 and completed_at < t1),
    'issues_in_target_pct', (select round(100.0 * count(*) filter (where resolved_at <= fix_due) / nullif(count(*), 0), 1) from public.issues
                              where owner_id = p_profile and deleted_at is null and resolved_at >= t0 and resolved_at < t1),
    'issues_handled', (select count(*) from public.issues where owner_id = p_profile and deleted_at is null and resolved_at >= t0 and resolved_at < t1),
    'outside_location', (select count(*) from public.attendance where profile_id = p_profile and day >= m0 and day < m1 and 'outside_radius' = any (flags)),
    'cs', v_cs
  ) into r;
  return r;
end;
$function$;

CREATE OR REPLACE FUNCTION public.dashboard_counts(p_business text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb; v_today date := public.manila_now()::date;
begin
  perform public.require(public.is_leader() or public.has_hr() or public.has_finance()
    or exists (select 1 from public.profiles where id = (select auth.uid()) and access_level = 'manager' and active), 'Not allowed.');
  select jsonb_build_object(
    'by_department', (select jsonb_agg(x order by x ->> 'name') from (
        select jsonb_build_object('id', d.id, 'name', d.name,
          'open', count(t.id) filter (where t.status in ('todo', 'in_progress', 'waiting')),
          'overdue', count(t.id) filter (where t.status in ('todo', 'in_progress', 'waiting') and t.due_at < now()),
          'done_month', count(t.id) filter (where t.status = 'done' and t.completed_at >= date_trunc('month', now())),
          'on_time_month', count(t.id) filter (where t.status = 'done' and t.completed_at >= date_trunc('month', now()) and t.completed_at <= t.due_at)) x
        from public.departments d left join public.profiles p on p.department_id = d.id
        left join public.tasks t on t.owner_id = p.id and t.deleted_at is null and t.assign_state = 'accepted' and (p_business = 'all' or t.business::text = p_business)
        group by d.id, d.name) s),
    'projects', (select jsonb_object_agg(status, n) from (select status, count(*) n from public.projects where deleted_at is null and (p_business = 'all' or business::text = p_business) group by status) s),
    'issues_late_by_type', (select jsonb_agg(jsonb_build_object('name', it.name, 'n', s.n) order by s.n desc) from
        (select type_id, count(*) n from public.issues where deleted_at is null and status not in ('resolved', 'closed') and fix_due < now() and (p_business = 'all' or business::text = p_business) group by type_id) s
        join public.issue_types it on it.id = s.type_id),
    'open_issues', (select jsonb_object_agg(business, n) from (select business, count(*) n from public.issues where deleted_at is null and status not in ('resolved', 'closed') group by business) s),
    'attendance', jsonb_build_object(
        'office', (select count(*) from public.attendance where day = v_today and mode = 'office'),
        'wfh', (select count(*) from public.attendance where day = v_today and mode = 'wfh'),
        'field', (select count(*) from public.attendance where day = v_today and mode = 'field'),
        'leave', (select count(distinct profile_id) from public.leave_requests where status = 'approved' and v_today between start_date and end_date),
        'at_work', (select count(*) from public.profiles p where public.expected_at_work(p.id, v_today) and not exists (select 1 from public.attendance a where a.profile_id = p.id and a.day = v_today)),
        'flags', (select count(*) from public.attendance where reviewed_at is null and flags <> '{}')),
    'pending', jsonb_build_object(
        'leave', (select count(*) from public.leave_requests where status = 'pending'),
        'access', (select count(*) from public.access_requests where status in ('pending', 'proposed', 'sent_back')),
        'refunds', (select count(*) from public.cs_refund_requests where status in ('requested', 'approved')),
        'reviews_to_sign', (select count(*) from public.reviews where hr_signed_at is null)),
    'probation_due', (select count(*) from public.hr_records h join public.profiles p on p.id = h.profile_id
        where p.active and h.employment_status = 'probationary' and h.start_date + make_interval(months => (public.setting('probation_months') #>> '{}')::int) between v_today and v_today + 30)
  ) into r;
  return r;
end;
$function$;
