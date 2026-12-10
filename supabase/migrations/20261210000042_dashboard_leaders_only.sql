-- Only Leaders can see the Dashboard (owner's strict rule, 10 Dec 2026). The monthly business figures are typed by Leaders only too.
-- Step 2 of 2: apply AFTER the 1.0.9 pages are live (the 1.0.8 Dashboard page still asked for these numbers for Managers, HR and Finance).
CREATE OR REPLACE FUNCTION public.dashboard_counts(p_business text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb; v_today date := public.manila_now()::date;
begin
  perform public.require(public.is_leader(), 'Only Leaders can see the Dashboard.');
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

CREATE OR REPLACE FUNCTION public.save_business_metric(p_month date, p_business business, p_metric text, p_value numeric, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform public.require(public.is_leader(), 'Only a Leader enters these figures.');
  insert into public.business_metrics (month, business, metric, value, note, entered_by)
  values (date_trunc('month', p_month)::date, p_business, p_metric, p_value, nullif(trim(coalesce(p_note, '')), ''), (select auth.uid()))
  on conflict (month, business, metric) do update set value = excluded.value, note = excluded.note, entered_by = excluded.entered_by, entered_at = now();
end;
$function$;

-- The figures shown on the Dashboard: read by Leaders only (before: Leaders, Finance and Managers).
drop policy if exists "metrics: dashboard viewers" on public.business_metrics;
create policy "metrics: leaders only" on public.business_metrics for select to authenticated using (public.is_leader());
