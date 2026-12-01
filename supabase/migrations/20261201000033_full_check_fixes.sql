-- Full check, 1 Dec 2026: fixes for the bugs found and the owner's decisions of that day.
-- Owner decisions: key accounts are set by a Leader; payouts use the month's rate (app code); time in uses our clock when online;
-- HR or a Leader can cancel approved leave; the 5 incentive leave days start at regularization; leave types are locked;
-- no late or undertime on a holiday or an approved leave day; a new email code every 90 days.

--------------------------------------------------------------------
-- 1. Attendance
--------------------------------------------------------------------
create or replace function public.no_lateness_day(p_profile uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.holidays h where h.day = p_day)
      or exists (select 1 from public.leave_requests r where r.profile_id = p_profile and r.status = 'approved' and p_day between r.start_date and r.end_date);
$$;

create or replace function public.late_minutes_for(p_profile uuid, p_day date, p_time timestamptz)
returns int language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts := public.my_shift(p_profile);
begin
  if p_time is null or s.id is null or not (extract(isodow from p_day)::int = any (s.days)) or public.no_lateness_day(p_profile, p_day) then return 0; end if;
  return greatest(0, (extract(epoch from (p_time at time zone 'Asia/Manila') - (p_day + s.start_time)) / 60)::int - s.grace_minutes);
end;
$$;

create or replace function public.undertime_minutes_for(p_profile uuid, p_day date, p_time timestamptz)
returns int language plpgsql stable security definer set search_path = '' as $$
declare s public.shifts := public.my_shift(p_profile);
begin
  if p_time is null or s.id is null or not (extract(isodow from p_day)::int = any (s.days)) or public.no_lateness_day(p_profile, p_day) then return 0; end if;
  return greatest(0, (extract(epoch from (p_day + s.end_time) - (p_time at time zone 'Asia/Manila')) / 60)::int);
end;
$$;
revoke execute on function public.no_lateness_day(uuid, date) from public, anon, authenticated;
revoke execute on function public.late_minutes_for(uuid, date, timestamptz) from public, anon, authenticated;
revoke execute on function public.undertime_minutes_for(uuid, date, timestamptz) from public, anon, authenticated;

create or replace function public.time_in(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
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
  v_shift public.shifts;
  v_late int := 0;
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

  v_late := public.late_minutes_for(v_me, v_day, v_time);

  insert into public.attendance (profile_id, day, mode, field_site_id, field_other_reason, time_in, device_time_in, received_at_in, sent_late,
                                 late_minutes, in_distance_m, location_ok, employee_reason, flags)
  values (v_me, v_day, v_mode, v_site, v_other, v_time, v_device, now(), 'sent_late' = any (v_flags), v_late, v_dist, v_ok,
          nullif(trim(coalesce(p ->> 'reason', '')), ''), v_flags)
  returning id into v_id;
  insert into public.attendance_location (attendance_id, in_lat, in_lng, in_accuracy_m, selfie_path, selfie_taken_at)
  values (v_id, v_lat, v_lng, nullif(p ->> 'accuracy', '')::numeric::int, v_selfie, v_time);
  return v_id;
end;
$$;

create or replace function public.time_out(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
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
  v_shift public.shifts;
  v_under int := 0;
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
  v_under := public.undertime_minutes_for(v_me, a.day, v_time);
  update public.attendance set time_out = v_time, device_time_out = v_device, received_at_out = now(), out_distance_m = v_dist,
         out_location_ok = v_dist is not null and v_dist <= coalesce(v_pin.radius, 200), undertime_minutes = v_under,
         flags = array_remove(flags, 'missing_time_out') ||
                 case when v_dist is not null and v_dist > coalesce(v_pin.radius, 200) and not ('outside_radius_out' = any (flags)) then array['outside_radius_out'] else '{}' end ||
                 case when v_queued and not ('sent_late' = any (flags)) then array['sent_late'] else '{}' end
   where id = a.id;
  update public.attendance_location set out_lat = v_lat, out_lng = v_lng, out_accuracy_m = nullif(p ->> 'accuracy', '')::numeric::int where attendance_id = a.id;
end;
$$;

-- HR correction: late and undertime follow the corrected times (unless HR types other numbers), and a time out clears "missing time out".
create or replace function public.correct_attendance(p_id uuid, p jsonb, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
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
    late_minutes = coalesce(nullif(p ->> 'late_minutes', '')::int, public.late_minutes_for(a.profile_id, a.day, v_in)),
    undertime_minutes = coalesce(nullif(p ->> 'undertime_minutes', '')::int, public.undertime_minutes_for(a.profile_id, a.day, v_out)),
    flags = case when v_out is not null then array_remove(flags, 'missing_time_out') else flags end,
    corrected = true, review_note = trim(p_reason), reviewed_by = (select auth.uid()), reviewed_at = now()
   where id = p_id;
end;
$$;

--------------------------------------------------------------------
-- 2. Leave
--------------------------------------------------------------------
-- Incentive leave days a person has in a year: 5 once regular (from the year of regularization), 0 before that.
create or replace function public.sil_entitled(p_profile uuid, p_year int)
returns numeric language sql stable security definer set search_path = '' as $$
  select case when h.employment_status = 'regular' and coalesce(h.regularization_date, make_date(p_year, 1, 1)) <= make_date(p_year, 12, 31)
              then coalesce(b.entitled, t.yearly_days) else 0 end
    from public.leave_types t
    left join public.hr_records h on h.profile_id = p_profile
    left join public.leave_balances b on b.type_id = t.id and b.profile_id = p_profile and b.year = p_year
   where t.code = 'sil';
$$;
revoke execute on function public.sil_entitled(uuid, int) from public, anon, authenticated;

create or replace function public.file_leave(p_type uuid, p_start date, p_end date, p_half boolean, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_days numeric;
  v_approver uuid;
  v_id uuid;
  v_name text;
  v_code text;
  v_left numeric;
  v_reg date;
  v_status text;
begin
  perform public.require(public.is_active_user(), 'Not allowed.');
  perform public.require(p_end >= p_start, 'The end date is before the start date.');
  -- One request at a time per person, so two requests sent together cannot both pass the balance check.
  perform 1 from public.profiles where id = v_me for update;
  perform public.require(not coalesce(p_half, false) or (p_start = p_end and public.is_working_day(p_start)), 'A half day must be one working day.');
  select code into v_code from public.leave_types where id = p_type and active;
  perform public.require(v_code is not null, 'This leave type is not available.');
  perform public.require(not exists (select 1 from public.leave_requests where profile_id = v_me and status in ('pending', 'approved')
                                     and daterange(start_date, end_date, '[]') && daterange(p_start, p_end, '[]')), 'You already have leave on some of these days.');
  v_days := public.leave_days(p_start, p_end, coalesce(p_half, false));
  perform public.require(v_days > 0, 'These dates are all non-working days.');
  if v_code = 'sil' then
    -- Owner decision (1 Dec 2026): the 5 incentive leave days start once the person is a regular employee.
    select employment_status, regularization_date into v_status, v_reg from public.hr_records where profile_id = v_me;
    perform public.require(coalesce(v_status, '') = 'regular', 'Incentive leave starts once you are a regular employee. Ask HR if your record needs updating.');
    perform public.require(v_reg is null or p_start >= v_reg, 'Incentive leave can be used from your regularization date.');
    perform public.require(extract(year from p_start) >= extract(year from public.manila_now()), 'Leave for a past year cannot be filed.');
    perform public.require(extract(year from p_start) = extract(year from p_end), 'Incentive leave cannot cross into the next year. File it as two requests.');
    select public.sil_entitled(v_me, extract(year from p_start)::int) + coalesce(b.adjustment, 0)
           - coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = v_me and r.type_id = t.id
                         and r.status in ('approved', 'pending') and extract(year from r.start_date) = extract(year from p_start)), 0)
      into v_left
      from public.leave_types t left join public.leave_balances b on b.type_id = t.id and b.profile_id = v_me and b.year = extract(year from p_start)::int
     where t.id = p_type;
    perform public.require(v_days <= v_left, 'You have ' || v_left || ' incentive leave days left this year.');
  end if;
  v_approver := public.leave_approver(v_me, p_start);
  select name into v_name from public.profiles where id = v_me;
  insert into public.leave_requests (profile_id, type_id, start_date, end_date, half_day, days, reason, approver_id, status, decided_at)
  values (v_me, p_type, p_start, p_end, coalesce(p_half, false), v_days, nullif(trim(coalesce(p_reason, '')), ''), v_approver,
          case when v_approver is null then 'approved' else 'pending' end, case when v_approver is null then now() end)
  returning id into v_id;
  if v_approver is not null then
    perform public.notify(v_approver, 'leave_request', 'Leave request: ' || v_name,
      to_char(p_start, 'DD Mon') || case when p_end <> p_start then ' – ' || to_char(p_end, 'DD Mon') else '' end || ' (' || v_days || ' days)', '/hr/leave', 'leave', v_id);
  end if;
  return v_id;
end;
$$;

create or replace function public.leave_summary(p_profile uuid, p_year int)
returns table (type_id uuid, code text, name text, entitled numeric, adjustment numeric, used numeric, pending numeric, available numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require(p_profile = (select auth.uid()) or public.is_leader() or public.has_hr() or public.has_finance() or public.is_manager_of(p_profile), 'Not allowed.');
  return query
    select t.id, t.code, t.name, case when t.code = 'sil' then public.sil_entitled(p_profile, p_year) else coalesce(b.entitled, t.yearly_days) end, coalesce(b.adjustment, 0),
           coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p_profile and r.type_id = t.id and r.status = 'approved' and extract(year from r.start_date) = p_year), 0),
           coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p_profile and r.type_id = t.id and r.status = 'pending' and extract(year from r.start_date) = p_year), 0),
           case when t.code = 'sil' then public.sil_entitled(p_profile, p_year) else coalesce(b.entitled, t.yearly_days) end + coalesce(b.adjustment, 0)
             - coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p_profile and r.type_id = t.id and r.status = 'approved' and extract(year from r.start_date) = p_year), 0)
      from public.leave_types t left join public.leave_balances b on b.type_id = t.id and b.profile_id = p_profile and b.year = p_year
     where t.active order by t.position;
end;
$$;

create or replace function public.unused_incentive_leave(p_year int)
returns table (profile_id uuid, employee_id text, name text, department text, entitled numeric, used numeric, pending numeric, unused numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require(public.is_leader() or public.has_hr() or public.has_finance(), 'Only HR, Finance or a Leader can see this list.');
  return query
    select p.id, p.employee_id, p.name, d.name,
           public.sil_entitled(p.id, p_year) + coalesce(b.adjustment, 0),
           coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p.id and r.type_id = t.id and r.status = 'approved' and extract(year from r.start_date) = p_year), 0),
           coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p.id and r.type_id = t.id and r.status = 'pending' and extract(year from r.start_date) = p_year), 0),
           greatest(public.sil_entitled(p.id, p_year) + coalesce(b.adjustment, 0)
             - coalesce((select sum(r.days) from public.leave_requests r where r.profile_id = p.id and r.type_id = t.id and r.status = 'approved' and extract(year from r.start_date) = p_year), 0), 0)
      from public.profiles p
      cross join public.leave_types t
      left join public.departments d on d.id = p.department_id
      left join public.leave_balances b on b.profile_id = p.id and b.type_id = t.id and b.year = p_year
     where p.active and t.code = 'sil'
     order by p.name;
end;
$$;

-- Cancel: your own pending request; HR or a Leader can also cancel approved leave (the days go back to the person).
create or replace function public.cancel_leave(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.leave_requests;
  v_me uuid := (select auth.uid());
begin
  select * into r from public.leave_requests where id = p_id for update;
  perform public.require(found and public.is_active_user(), 'Request not found.');
  if r.profile_id = v_me and r.status = 'pending' then
    update public.leave_requests set status = 'cancelled' where id = p_id;
  elsif r.status in ('pending', 'approved') and public.can_edit_hr(r.profile_id) then
    update public.leave_requests set status = 'cancelled', decided_by = v_me, decided_at = now() where id = p_id;
    perform public.notify(r.profile_id, 'leave_decided', 'Your leave was cancelled',
      to_char(r.start_date, 'DD Mon') || case when r.end_date <> r.start_date then ' – ' || to_char(r.end_date, 'DD Mon') else '' end || '. The days are back in your balance.', '/hr/leave', 'leave', p_id);
  else
    perform public.require(false, 'You can cancel your own pending request. HR or a Leader can cancel approved leave.');
  end if;
end;
$$;

-- Leave types are locked (owner decision): 5 incentive leave days plus the legal leaves. Nobody edits them in the app.
create or replace function public.save_leave_type(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require(false, 'Leave types are fixed: 5 incentive leave days and the legal leaves.');
end;
$$;
update public.leave_types set yearly_days = 5, active = true where code = 'sil';
update public.leave_types set active = false where not legal and code <> 'sil';

--------------------------------------------------------------------
-- 3. Tasks: a cancelled repeating task stops; a reassign to another team tells that team's head; reminders for things waiting on a decision.
--------------------------------------------------------------------
create or replace function public.run_recurring_tasks()
returns void language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_next timestamptz;
  v_id uuid;
begin
  for t in
    select * from public.tasks
     where recurrence_rule is not null and deleted_at is null and assign_state = 'accepted'
       and status <> 'cancelled' and (status = 'done' or due_at < now())
       and not exists (select 1 from public.tasks n where n.recurrence_source_id = tasks.id)
  loop
    v_next := t.due_at + case t.recurrence_rule when 'daily' then interval '1 day' when 'weekly' then interval '7 days' else interval '1 month' end;
    while v_next < now() loop
      v_next := v_next + case t.recurrence_rule when 'daily' then interval '1 day' when 'weekly' then interval '7 days' else interval '1 month' end;
    end loop;
    insert into public.tasks (project_id, title, description, owner_id, assigned_by, due_at, priority, needs_approval, recurrence_rule,
                              recurrence_source_id, business, acknowledged_at)
    values (t.project_id, t.title, t.description, t.owner_id, t.assigned_by, v_next, t.priority, t.needs_approval, t.recurrence_rule,
            t.id, t.business, case when t.owner_id = t.assigned_by then now() end)
    returning id into v_id;
    insert into public.task_checklist (task_id, text, position) select v_id, text, position from public.task_checklist where task_id = t.id;
    insert into public.task_watchers (task_id, profile_id) select v_id, profile_id from public.task_watchers where task_id = t.id;
    -- the old one stops repeating
    update public.tasks set recurrence_rule = null where id = t.id;
    perform public.notify(t.owner_id, 'task_assigned', 'Repeating task: ' || t.title, 'Due ' || public.fmt_due(v_next) || '.', '/tasks/' || v_id, 'task', v_id);
  end loop;
end;
$$;

create or replace function public.update_task(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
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
      for h in select public.heads_of(v_owner) loop
        perform public.notify(h, 'task_request', 'Task request for your team', t.title, '/tasks/' || p_id, 'task', p_id);
      end loop;
    else
      perform public.notify(v_owner, 'task_assigned', 'Task reassigned to you: ' || t.title, 'Please acknowledge.', '/tasks/' || p_id, 'task', p_id);
    end if;
    perform public.notify(t.owner_id, 'task_reassigned', 'Task moved to someone else: ' || t.title, null, '/tasks', 'task', p_id);
  end if;
end;
$$;

create or replace function public.run_task_reminders()
returns void language plpgsql security definer set search_path = '' as $$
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
            'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
      if v_days >= 5 and public.once(t.id, 'escalation_overdue5', to_char(t.due_at, 'YYYYMMDDHH24MI')) then
        for h in select public.leaders() loop
          perform public.notify(h, 'escalation_overdue', 'Overdue 5 working days: ' || t.title,
            'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end if;
    -- Follow-up date for the assigner.
    if t.follow_up_at is not null and t.follow_up_at <= now() and public.once(t.id, 'follow_up', to_char(t.follow_up_at, 'YYYYMMDDHH24MI')) then
      perform public.notify(t.assigned_by, 'follow_up', 'Follow up: ' || t.title, 'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
    end if;
  end loop;

  -- Waiting on someone's decision: one reminder a day from 9:00 am, starting the day after.
  if v_now::time >= time '09:00' and public.is_working_day(v_today) then
    -- Done tasks waiting for the assigner's review.
    for t in select * from public.tasks where deleted_at is null and status = 'done' and approval_state = 'pending'
                and (coalesce(completed_at, updated_at) at time zone 'Asia/Manila')::date < v_today loop
      if public.once(t.id, 'review_reminder', v_today::text) then
        perform public.notify(t.assigned_by, 'review_reminder', 'Waiting for your review: ' || t.title,
          (select name from public.profiles where id = t.owner_id) || ' marked it done.', '/tasks/' || t.id, 'task', t.id);
      end if;
    end loop;
    -- Requests to another team waiting for that team's head.
    for t in select * from public.tasks where deleted_at is null and assign_state = 'requested' and status in ('todo', 'in_progress', 'waiting')
                and (updated_at at time zone 'Asia/Manila')::date < v_today loop
      if public.once(t.id, 'request_reminder', v_today::text) then
        for h in select public.heads_of(t.owner_id) loop
          perform public.notify(h, 'task_request', 'Task request still waiting: ' || t.title, 'Accept or decline it in Tasks.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end loop;
  end if;
end;
$$;

--------------------------------------------------------------------
-- 4. Clients and customer service
--------------------------------------------------------------------
-- Only a Leader marks a client as a key account (it decides the 10% plan rate). A BD share goes straight through only at the plan rate, in percent, on the plan's basis.
create or replace function public.save_client(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_id uuid := p_id;
  v_owner uuid;
  c public.clients;
  k text;
begin
  -- Finance reads clients but never edits them.
  perform public.require(public.is_leader() or public.is_bd_head()
                         or exists (select 1 from public.profiles p join public.departments d on d.id = p.department_id where p.id = v_me and p.active and d.code = 'bd'),
                         'Only BD and Leaders can add or edit clients.');
  if v_id is null then
    -- The BD person who first registers a client owns it (same rule as the commission plan).
    v_owner := case when (public.is_leader() or public.is_bd_head()) and nullif(p ->> 'owner_id', '') is not null then (p ->> 'owner_id')::uuid else v_me end;
    insert into public.clients (name, type, business, owner_id, contact_name, contact_phone, status, is_key_account, created_by)
    values (trim(p ->> 'name'), p ->> 'type', (p ->> 'business')::public.business, v_owner, nullif(trim(coalesce(p ->> 'contact_name', '')), ''),
            nullif(trim(coalesce(p ->> 'contact_phone', '')), ''), coalesce(nullif(p ->> 'status', ''), 'prospect'), public.is_leader() and coalesce((p ->> 'is_key_account')::boolean, false), v_me)
    returning id into v_id;
  else
    select * into c from public.clients where id = v_id;
    perform public.require(public.can_edit_client(v_id), 'Only the client owner, the BD head or a Leader can edit this client.');
    v_owner := coalesce(nullif(p ->> 'owner_id', '')::uuid, c.owner_id);
    perform public.require(v_owner = c.owner_id or public.is_bd_head() or public.is_leader(), 'Only the BD head can change the owner.');
    update public.clients set name = trim(p ->> 'name'), type = p ->> 'type', business = (p ->> 'business')::public.business, owner_id = v_owner,
           contact_name = nullif(trim(coalesce(p ->> 'contact_name', '')), ''), contact_phone = nullif(trim(coalesce(p ->> 'contact_phone', '')), ''),
           status = coalesce(nullif(p ->> 'status', ''), status), is_key_account = case when public.is_leader() then coalesce((p ->> 'is_key_account')::boolean, is_key_account) else is_key_account end
     where id = v_id;
    if v_owner <> c.owner_id then
      perform public.notify(v_owner, 'client_owner', 'You now own client: ' || c.name, null, '/clients/' || v_id, 'client', v_id);
    end if;
  end if;
  if p ? 'kiosks' then
    delete from public.client_kiosks where client_id = v_id;
    for k in select distinct upper(trim(x)) from jsonb_array_elements_text(p -> 'kiosks') x where trim(x) <> '' loop
      insert into public.client_kiosks (client_id, kiosk_id) values (v_id, k);
    end loop;
  end if;
  return v_id;
end;
$$;

create or replace function public.set_client_term(p_client uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := p ->> 'kind';
  v_value numeric := (p ->> 'value')::numeric;
  v_plan numeric;
  v_has_prev boolean;
  v_id uuid;
  h uuid;
  v_name text;
begin
  perform public.require(public.can_edit_client(p_client), 'Only the client owner, the BD head or a Leader can change terms.');
  -- BD share: only the BD person who owns the client, or a Leader.
  perform public.require(v_kind <> 'bd_share' or public.can_see_bd_share(p_client), 'Only the BD person and a Leader can set the BD share.');
  select exists (select 1 from public.client_terms where client_id = p_client and kind = v_kind and status = 'active') into v_has_prev;
  perform public.require(not v_has_prev or length(trim(coalesce(p ->> 'reason', ''))) >= 3, 'Say why the term changes.');
  insert into public.client_terms (client_id, kind, value, unit, basis, payout_timing, term_text, status, set_by, reason)
  values (p_client, v_kind, v_value, coalesce(nullif(p ->> 'unit', ''), 'percent'), nullif(p ->> 'basis', ''), nullif(trim(coalesce(p ->> 'payout_timing', '')), ''),
          nullif(trim(coalesce(p ->> 'term_text', '')), ''), 'pending', (select auth.uid()), nullif(trim(coalesce(p ->> 'reason', '')), ''))
  returning id into v_id;
  if v_kind = 'bd_share' and not public.is_leader() then
    v_plan := public.bd_plan_rate(p_client);
    if v_plan is null or v_value <> v_plan or coalesce(nullif(p ->> 'unit', ''), 'percent') <> 'percent'
       or coalesce(nullif(p ->> 'basis', ''), '') not in ('gross_operating_profit', 'ad_contract_first_3_months') then
      -- A rate outside the commission plan needs a Leader (notification without the rate).
      select name into v_name from public.clients where id = p_client;
      for h in select public.leaders() loop
        perform public.notify(h, 'client_term_approval', 'BD share needs approval: ' || v_name, 'A rate outside the commission plan was proposed.', '/clients/' || p_client, 'client', p_client);
      end loop;
      return v_id;
    end if;
  end if;
  perform public.activate_client_term(v_id);
  return v_id;
end;
$$;

-- Refunds: one open request per case; Finance sees the case number.
alter table public.cs_refund_requests add column if not exists case_ref text;
update public.cs_refund_requests r set case_ref = c.ref::text from public.cs_cases c where c.id = r.case_id and r.case_ref is null;
grant select (case_ref) on public.cs_refund_requests to authenticated;
create or replace function public.request_refund(p_case uuid, p_amount numeric, p_method text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.cs_cases; v_id uuid; f uuid;
begin
  select * into c from public.cs_cases where id = p_case and deleted_at is null for update;
  perform public.require(found and public.can_work_case(p_case), 'Only the case owner or the CS lead can do this.');
  perform public.require(coalesce(p_amount, 0) > 0, 'Enter the refund amount.');
  perform public.require(not exists (select 1 from public.cs_refund_requests r where r.case_id = p_case and r.status in ('requested', 'approved')), 'A refund for this case is already with Finance.');
  insert into public.cs_refund_requests (case_id, case_ref, amount, payment_method, order_no, requested_by)
  values (p_case, c.ref::text, p_amount, trim(p_method), c.order_no, (select auth.uid())) returning id into v_id;
  update public.cs_cases set status = 'waiting_finance' where id = p_case;
  perform public.cs_event(p_case, 'handoff', 'Refund requested from Finance: ₱' || p_amount || ' via ' || trim(p_method));
  for f in select id from public.profiles where active and finance_access loop
    perform public.notify(f, 'refund_request', 'Refund request: case #' || c.ref, 'Order ' || coalesce(c.order_no, '—') || '.', '/cs/refunds', 'cs_refund', v_id);
  end loop;
  return v_id;
end;
$$;

--------------------------------------------------------------------
-- 5. Trash: permanent delete also works for items that have tasks; issues are purged after 30 days too.
--------------------------------------------------------------------
create or replace function public.trash_action(p_kind text, p_id uuid, p_restore boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_table text := case p_kind when 'task' then 'tasks' when 'project' then 'projects' when 'meeting' then 'meetings' when 'issue' then 'issues'
                                    when 'client' then 'clients' when 'file' then 'attachments' end;
        v_gone boolean;
begin
  perform public.require(public.is_leader(), 'Only a Leader restores or deletes permanently.');
  perform public.require(v_table is not null, 'Unknown item.');
  if p_restore then
    execute format('update public.%I set deleted_at = null where id = $1 and deleted_at is not null', v_table) using p_id;
  else
    execute format('select exists (select 1 from public.%I where id = $1 and deleted_at is not null)', v_table) using p_id into v_gone;
    perform public.require(v_gone, 'This item is not in the trash.');
    -- Tasks stay (they have their own life); only the link to the deleted item is removed.
    if p_kind = 'task' then
      delete from public.tasks where recurrence_source_id = p_id and deleted_at is not null;
      update public.tasks set recurrence_source_id = null where recurrence_source_id = p_id;
      update public.tasks set parent_task_id = null where parent_task_id = p_id;
    elsif p_kind = 'project' then update public.tasks set project_id = null where project_id = p_id;
    elsif p_kind = 'meeting' then update public.tasks set meeting_id = null where meeting_id = p_id;
    elsif p_kind = 'issue' then
      update public.tasks set issue_id = null where issue_id = p_id;
      update public.cs_cases set issue_id = null where issue_id = p_id;
    end if;
    execute format('delete from public.%I where id = $1 and deleted_at is not null', v_table) using p_id;
  end if;
  insert into public.audit_log (actor_id, action, table_name, record_id, new) values ((select auth.uid()), case when p_restore then 'restore' else 'delete_permanently' end, v_table, p_id::text, '{}'::jsonb);
end;
$$;

create or replace function public.run_trash_purge()
returns void language plpgsql security definer set search_path = '' as $$
declare v_old timestamptz := now() - interval '30 days';
begin
  update public.tasks set recurrence_source_id = null where recurrence_source_id in (select id from public.tasks where deleted_at < v_old);
  update public.tasks set parent_task_id = null where parent_task_id in (select id from public.tasks where deleted_at < v_old);
  delete from public.tasks where deleted_at < v_old;
  update public.tasks set meeting_id = null where meeting_id in (select id from public.meetings where deleted_at < v_old);
  delete from public.meetings where deleted_at < v_old;
  update public.tasks set project_id = null where project_id in (select id from public.projects where deleted_at < v_old);
  delete from public.projects where deleted_at < v_old;
  update public.tasks set issue_id = null where issue_id in (select id from public.issues where deleted_at < v_old);
  update public.cs_cases set issue_id = null where issue_id in (select id from public.issues where deleted_at < v_old);
  delete from public.issues where deleted_at < v_old;
  delete from public.attachments where deleted_at < v_old;
end;
$$;
revoke execute on function public.run_trash_purge() from public, anon, authenticated;

--------------------------------------------------------------------
-- 6. Security: HR reads the audit trail of a disciplinary case only when HR may see that case (not cases about HR people).
--------------------------------------------------------------------
drop policy "audit: hr read hr changes" on public.audit_log;
create policy "audit: hr read hr changes" on public.audit_log for select to authenticated
  using (public.has_hr() and case when table_name = 'disciplinary_cases' then public.can_see_discipline(nullif(record_id, '')::uuid)
    else table_name = any (array['profiles', 'access_requests', 'invites', 'access_changes', 'hr_records', 'hr_private', 'documents', 'attendance', 'leave_requests', 'leave_balances']) end);

--------------------------------------------------------------------
-- 7. Alerts and email: retries, digest at any chosen time, 90 days signed in.
--------------------------------------------------------------------
alter table public.outbound_emails add column if not exists tries int not null default 0;
alter table public.outbound_emails add column if not exists last_try_at timestamptz;
update public.outbound_emails set error = null where sent_at is null;  -- the invite that failed while email was not set up is tried again
alter table public.notifications add column if not exists email_tries int not null default 0;
-- The digest job now runs all day; it still sends once a day, at or after the time in Settings.
select cron.schedule('oh-digest', '*/10 * * * *', 'select public.run_daily_digest(); select public.run_monday_summary();');
-- Owner decision: stay signed in 90 days on the same device (was 30).
update public.app_settings set value = '90' where key = 'session_days';

--------------------------------------------------------------------
-- 8. Leave balance edits: the yearly incentive leave days are fixed; HR only adds or removes days for one person, with a note.
--------------------------------------------------------------------
create or replace function public.set_leave_balance(p_profile uuid, p_type uuid, p_year int, p_entitled numeric, p_adjustment numeric, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_entitled numeric := (select case when code = 'sil' then yearly_days else coalesce(p_entitled, yearly_days) end from public.leave_types where id = p_type);
begin
  perform public.require(public.can_edit_hr(p_profile), 'Only HR (or a Leader for HR''s own balance) can edit balances.');
  insert into public.leave_balances (profile_id, type_id, year, entitled, adjustment, note, updated_by)
  values (p_profile, p_type, p_year, v_entitled, coalesce(p_adjustment, 0), nullif(trim(coalesce(p_note, '')), ''), (select auth.uid()))
  on conflict (profile_id, type_id, year) do update set entitled = excluded.entitled, adjustment = excluded.adjustment, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

--------------------------------------------------------------------
-- 9. Task requests to another team: when that person has no head or supervisor, the Leaders get the request (so it cannot sit unseen).
--------------------------------------------------------------------
create or replace function public.request_approvers(p_owner uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select h from public.heads_of(p_owner) h where h <> p_owner
  union
  select l from public.leaders() l where not exists (select 1 from public.heads_of(p_owner) h where h <> p_owner);
$$;
revoke execute on function public.request_approvers(uuid) from public, anon, authenticated;

create or replace function public.create_task(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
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
  perform public.require(v_owner is not null, 'A task needs one owner.');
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
$$;

create or replace function public.update_task(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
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
$$;

create or replace function public.run_task_reminders()
returns void language plpgsql security definer set search_path = '' as $$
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
            'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
      if v_days >= 5 and public.once(t.id, 'escalation_overdue5', to_char(t.due_at, 'YYYYMMDDHH24MI')) then
        for h in select public.leaders() loop
          perform public.notify(h, 'escalation_overdue', 'Overdue 5 working days: ' || t.title,
            'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
        end loop;
      end if;
    end if;
    -- Follow-up date for the assigner.
    if t.follow_up_at is not null and t.follow_up_at <= now() and public.once(t.id, 'follow_up', to_char(t.follow_up_at, 'YYYYMMDDHH24MI')) then
      perform public.notify(t.assigned_by, 'follow_up', 'Follow up: ' || t.title, 'Owner: ' || (select name from public.profiles where id = t.owner_id) || '.', '/tasks/' || t.id, 'task', t.id);
    end if;
  end loop;

  -- Waiting on someone's decision: one reminder a day from 9:00 am, starting the day after.
  if v_now::time >= time '09:00' and public.is_working_day(v_today) then
    -- Done tasks waiting for the assigner's review.
    for t in select * from public.tasks where deleted_at is null and status = 'done' and approval_state = 'pending'
                and (coalesce(completed_at, updated_at) at time zone 'Asia/Manila')::date < v_today loop
      if public.once(t.id, 'review_reminder', v_today::text) then
        perform public.notify(t.assigned_by, 'review_reminder', 'Waiting for your review: ' || t.title,
          (select name from public.profiles where id = t.owner_id) || ' marked it done.', '/tasks/' || t.id, 'task', t.id);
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
$$;

