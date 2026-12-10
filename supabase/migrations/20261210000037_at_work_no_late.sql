-- Owner decisions 10 Dec 2026: time-in in the app is for monitoring (mostly field work), not the official timing system.
--  1. A person with no time-in and no approved leave on one of their working days counts as at work. Nothing is saved for
--     that day; lists show "At work". Absences are no longer counted.
--  2. Late and undertime are never counted. The working hours HR types on the employee page stay as information.
-- Step 1 of 2 (LESSONS L-027): nothing the live pages read is removed here. Step 2 (20261210000038) removes the leftovers
-- after the new pages are live.

-- A working day for this person: their own working days if HR typed them, else the company's working week; never a holiday;
-- within their start and end dates; and not on approved leave.
create or replace function public.expected_at_work(p_profile uuid, p_day date)
 returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.profiles p left join public.hr_records h on h.profile_id = p.id
     where p.id = p_profile and p.active
       and (h.start_date is null or h.start_date <= p_day)
       and (h.end_date is null or h.end_date >= p_day)
       and not exists (select 1 from public.holidays x where x.day = p_day)
       and case when h.shift_days is not null then extract(isodow from p_day)::int = any (h.shift_days) else public.is_working_day(p_day) end)
   and not public.on_leave(p_profile, p_day);
$function$;
revoke execute on function public.expected_at_work(uuid, date) from public, anon, authenticated;

-- Who counts as at work on a day without a time-in. A Leader and HR see everyone, a Manager their own team, anyone themselves.
create or replace function public.at_work_without_time_in(p_day date)
 returns setof uuid language sql stable security definer set search_path to '' as $function$
  select p.id from public.profiles p
   where public.is_active_user()
     and public.expected_at_work(p.id, p_day)
     and not exists (select 1 from public.attendance a where a.profile_id = p.id and a.day = p_day)
     and (public.is_leader() or public.has_hr() or public.is_manager_of(p.id) or p.id = (select auth.uid()));
$function$;
revoke execute on function public.at_work_without_time_in(date) from public, anon;
grant execute on function public.at_work_without_time_in(date) to authenticated;

-- Time in, time out and HR corrections no longer work out late or undertime (otherwise unchanged).
CREATE OR REPLACE FUNCTION public.time_in(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_mode text := p ->> 'mode';
  v_site uuid := nullif(p ->> 'field_site_id', '')::uuid;
  v_other text := nullif(trim(coalesce(p ->> 'field_other_reason', '')), '');
  v_lat double precision := nullif(p ->> 'lat', '')::double precision;
  v_lng double precision := nullif(p ->> 'lng', '')::double precision;
  v_device timestamptz := nullif(p ->> 'device_time', '')::timestamptz;
  v_time timestamptz;
  v_queued boolean;
  v_day date;
  v_pin record;
  v_dist int;
  v_ok boolean;
  v_flags text[] := '{}';
  v_id uuid;
  v_selfie text := nullif(p ->> 'selfie_path', '');
begin
  perform public.require(public.is_active_user(), 'Not allowed.');
  perform public.require(v_mode in ('office', 'wfh', 'field'), 'Choose Office, WFH or Field.');
  perform public.require(v_mode = 'office' or (v_lat is not null and v_lng is not null), 'Turn on location to time in from home or the field.');
  perform public.require(v_mode <> 'field' or v_site is not null or v_other is not null, 'Choose the site, or Other with a reason.');
  perform public.require(not (public.setting('selfie_required') #>> '{}')::boolean
                         or (v_selfie is not null and v_selfie like v_me::text || '/%'
                             and exists (select 1 from storage.objects o where o.bucket_id = 'selfies' and o.name = v_selfie)),
                         'A live selfie is needed to time in.');
  -- Online: our own clock is the official time. Only a record saved without signal keeps the phone's time, and HR sees it flagged.
  v_queued := v_device is not null and (coalesce((p ->> 'queued')::boolean, false) or abs(extract(epoch from now() - v_device)) > (public.setting('offline_gap_minutes') #>> '{}')::int * 60);
  v_time := case when v_queued then v_device else now() end;
  perform public.require(v_time <= now() + interval '2 minutes' and v_time > now() - interval '3 days', 'The phone''s time is not valid.');
  v_day := (v_time at time zone 'Asia/Manila')::date;
  perform public.require(not exists (select 1 from public.attendance where profile_id = v_me and day = v_day), 'You already timed in today.');

  select * into v_pin from public.expected_pin(v_me, v_mode, v_site) limit 1;
  v_dist := public.distance_m(v_lat, v_lng, v_pin.lat, v_pin.lng);
  v_ok := v_dist is not null and v_dist <= coalesce(v_pin.radius, 200);
  if v_lat is null then v_flags := array_append(v_flags, 'no_gps'); end if;
  if v_dist is null and v_lat is not null then v_flags := array_append(v_flags, 'no_registered_pin'); end if;
  if v_dist is not null and not v_ok then v_flags := array_append(v_flags, 'outside_radius'); end if;
  if v_mode = 'field' and v_site is null then v_flags := array_append(v_flags, 'field_other'); v_ok := false; end if;
  if v_queued then v_flags := array_append(v_flags, 'sent_late'); end if;

  insert into public.attendance (profile_id, day, mode, field_site_id, field_other_reason, time_in, device_time_in, received_at_in, sent_late,
                                 in_distance_m, location_ok, employee_reason, flags)
  values (v_me, v_day, v_mode, v_site, v_other, v_time, v_device, now(), 'sent_late' = any (v_flags), v_dist, v_ok,
          nullif(trim(coalesce(p ->> 'reason', '')), ''), v_flags)
  returning id into v_id;
  insert into public.attendance_location (attendance_id, in_lat, in_lng, in_accuracy_m, selfie_path, selfie_taken_at)
  values (v_id, v_lat, v_lng, nullif(p ->> 'accuracy', '')::numeric::int, v_selfie, v_time);
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.time_out(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_lat double precision := nullif(p ->> 'lat', '')::double precision;
  v_lng double precision := nullif(p ->> 'lng', '')::double precision;
  v_device timestamptz := nullif(p ->> 'device_time', '')::timestamptz;
  v_time timestamptz;
  v_queued boolean;
  a public.attendance;
  v_pin record;
  v_dist int;
begin
  v_queued := v_device is not null and (coalesce((p ->> 'queued')::boolean, false) or abs(extract(epoch from now() - v_device)) > (public.setting('offline_gap_minutes') #>> '{}')::int * 60);
  v_time := case when v_queued then v_device else now() end;
  perform public.require(v_time <= now() + interval '2 minutes' and v_time > now() - interval '3 days', 'The phone''s time is not valid.');
  select * into a from public.attendance where profile_id = v_me and time_out is null and time_in <= v_time
     and (day = (v_time at time zone 'Asia/Manila')::date or (day = (v_time at time zone 'Asia/Manila')::date - 1 and (v_time at time zone 'Asia/Manila')::time < time '05:00'))
   order by time_in desc limit 1 for update;
  perform public.require(found, 'No open time in for today. If you forgot to time out on an earlier day, ask HR to correct it.');
  select * into v_pin from public.expected_pin(v_me, a.mode, a.field_site_id) limit 1;
  v_dist := public.distance_m(v_lat, v_lng, v_pin.lat, v_pin.lng);
  update public.attendance set time_out = v_time, device_time_out = v_device, received_at_out = now(), out_distance_m = v_dist,
         out_location_ok = v_dist is not null and v_dist <= coalesce(v_pin.radius, 200),
         flags = array_remove(flags, 'missing_time_out') ||
                 case when v_dist is not null and v_dist > coalesce(v_pin.radius, 200) and not ('outside_radius_out' = any (flags)) then array['outside_radius_out'] else '{}' end ||
                 case when v_queued and not ('sent_late' = any (flags)) then array['sent_late'] else '{}' end
   where id = a.id;
  update public.attendance_location set out_lat = v_lat, out_lng = v_lng, out_accuracy_m = nullif(p ->> 'accuracy', '')::numeric::int where attendance_id = a.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.correct_attendance(p_id uuid, p jsonb, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.attendance;
  v_in timestamptz;
  v_out timestamptz;
begin
  select * into a from public.attendance where id = p_id for update;
  perform public.require(found and public.can_edit_hr(a.profile_id), 'Only HR (or a Leader for HR''s own record) can correct attendance.');
  perform public.require(length(trim(coalesce(p_reason, ''))) >= 3, 'Give a reason for the correction.');
  v_in := coalesce(nullif(p ->> 'time_in', '')::timestamptz, a.time_in);
  v_out := case when p ? 'time_out' then nullif(p ->> 'time_out', '')::timestamptz else a.time_out end;
  perform public.require(v_out is null or v_out > v_in, 'Time out must be after time in.');
  update public.attendance set
    time_in = v_in, time_out = v_out,
    flags = case when v_out is not null then array_remove(flags, 'missing_time_out') else flags end,
    corrected = true, review_note = trim(p_reason), reviewed_by = (select auth.uid()), reviewed_at = now()
   where id = p_id;
end;
$function$;

-- Employee save: working hours are start, end and working days. Grace minutes are gone (nothing counts late any more).
CREATE OR REPLACE FUNCTION public.save_employee(p_profile uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_start time := nullif(p ->> 'shift_start', '')::time;
  v_end time := nullif(p ->> 'shift_end', '')::time;
  v_days int[] := case when jsonb_typeof(p -> 'shift_days') = 'array' then array(select distinct x::int from jsonb_array_elements_text(p -> 'shift_days') x order by 1) end;
begin
  perform public.require(public.can_edit_hr(p_profile), 'Only HR (or a Leader for HR''s own record) can edit employee records.');
  perform public.require((v_start is null) = (v_end is null), 'Enter both a start time and an end time, or leave both empty.');
  if v_start is null then
    v_days := null;
  else
    perform public.require(v_start >= time '08:00' and v_end <= time '20:00', 'Working hours must be from 8:00 am to 8:00 pm.');
    perform public.require(v_start < v_end, 'The end time must be after the start time.');
    perform public.require(coalesce(cardinality(v_days), 0) > 0 and v_days <@ array[1, 2, 3, 4, 5, 6, 7], 'Choose at least one working day.');
  end if;
  update public.profiles set
    name = coalesce(nullif(trim(p ->> 'name'), ''), name), employee_id = nullif(trim(coalesce(p ->> 'employee_id', '')), ''),
    position = nullif(trim(coalesce(p ->> 'position', '')), ''), phone = nullif(trim(coalesce(p ->> 'phone', '')), ''),
    department_id = nullif(p ->> 'department_id', '')::uuid, supervisor_id = nullif(p ->> 'supervisor_id', '')::uuid,
    backup_approver_id = nullif(p ->> 'backup_approver_id', '')::uuid
  where id = p_profile;
  insert into public.hr_records (profile_id, employment_status, start_date, regularization_date, end_date, work_setup,
                                 shift_start, shift_end, shift_days, updated_by)
  values (p_profile, coalesce(nullif(p ->> 'employment_status', ''), 'probationary'), nullif(p ->> 'start_date', '')::date, nullif(p ->> 'regularization_date', '')::date,
          nullif(p ->> 'end_date', '')::date, coalesce(nullif(p ->> 'work_setup', ''), 'office'), v_start, v_end, v_days, (select auth.uid()))
  on conflict (profile_id) do update set employment_status = excluded.employment_status, start_date = excluded.start_date, regularization_date = excluded.regularization_date,
    end_date = excluded.end_date, work_setup = excluded.work_setup, shift_start = excluded.shift_start, shift_end = excluded.shift_end,
    shift_days = excluded.shift_days, updated_by = excluded.updated_by, updated_at = now();
end;
$function$;

-- Performance: no late, undertime or absence counts.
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
    -- Kept at 0 until the new pages are live (removed in 20261210000038): late, undertime and absences are no longer counted.
    'lates', 0, 'late_minutes', 0, 'undertime_minutes', 0, 'absences', 0,
    'outside_location', (select count(*) from public.attendance where profile_id = p_profile and day >= m0 and day < m1 and 'outside_radius' = any (flags)),
    'cs', v_cs
  ) into r;
  return r;
end;
$function$;

-- Dashboard, attendance today: "at work" = expected at work today with no time-in.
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
        -- Same number under the old name until the new pages are live (removed in 20261210000038).
        'not_in', (select count(*) from public.profiles p where public.expected_at_work(p.id, v_today) and not exists (select 1 from public.attendance a where a.profile_id = p.id and a.day = v_today)),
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

drop function public.late_minutes_for(uuid, date, timestamptz);
drop function public.undertime_minutes_for(uuid, date, timestamptz);
drop function public.no_lateness_day(uuid, date);
