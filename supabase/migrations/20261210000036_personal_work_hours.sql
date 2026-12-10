-- 20261210000036: working hours are typed per person by HR (owner decisions, 10 Dec 2026).
--   1. HR types each person's start time, end time, working days and grace minutes on the employee page.
--      Times must be from 8:00 am to 8:00 pm. The list of named shifts is gone.
--   2. A person whose hours are not set gets no late and no undertime minutes.
-- Before: everyone without a shift was treated as the first shift in the list
--   ("Day shift 8:00 am – 5:00 pm, Mon–Fri", grace 0), the only row the list ever had. Nobody was assigned to it.

alter table public.hr_records
  add column shift_start time,
  add column shift_end time,
  add column shift_days int[],
  add column shift_grace int not null default 0;

-- Anyone who had a shift chosen keeps those hours (when they fit 8 am – 8 pm).
update public.hr_records h
   set shift_start = s.start_time, shift_end = s.end_time, shift_days = s.days, shift_grace = s.grace_minutes
  from public.shifts s
 where s.id = h.shift_id and s.start_time >= time '08:00' and s.end_time <= time '20:00' and s.start_time < s.end_time
   and cardinality(s.days) > 0;

alter table public.hr_records
  add constraint hr_records_shift_all_or_none check ((shift_start is null) = (shift_end is null) and (shift_start is null) = (shift_days is null)),
  add constraint hr_records_shift_window check (shift_start is null or (shift_start >= time '08:00' and shift_end <= time '20:00' and shift_start < shift_end)),
  add constraint hr_records_shift_days check (shift_days is null or (cardinality(shift_days) between 1 and 7 and shift_days <@ array[1, 2, 3, 4, 5, 6, 7])),
  add constraint hr_records_shift_grace check (shift_grace between 0 and 120 and (shift_start is not null or shift_grace = 0));

-- Late and undertime now read the person's own hours. Not set = 0.
create or replace function public.late_minutes_for(p_profile uuid, p_day date, p_time timestamptz)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare h public.hr_records;
begin
  select * into h from public.hr_records where profile_id = p_profile;
  if p_time is null or h.shift_start is null or not (extract(isodow from p_day)::int = any (h.shift_days)) or public.no_lateness_day(p_profile, p_day) then return 0; end if;
  return greatest(0, (extract(epoch from (p_time at time zone 'Asia/Manila') - (p_day + h.shift_start)) / 60)::int - h.shift_grace);
end;
$$;

create or replace function public.undertime_minutes_for(p_profile uuid, p_day date, p_time timestamptz)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare h public.hr_records;
begin
  select * into h from public.hr_records where profile_id = p_profile;
  if p_time is null or h.shift_start is null or not (extract(isodow from p_day)::int = any (h.shift_days)) or public.no_lateness_day(p_profile, p_day) then return 0; end if;
  return greatest(0, (extract(epoch from (p_day + h.shift_end) - (p_time at time zone 'Asia/Manila')) / 60)::int);
end;
$$;

-- HR saves the employee record, now with the person's own hours.
create or replace function public.save_employee(p_profile uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_start time := nullif(p ->> 'shift_start', '')::time;
  v_end time := nullif(p ->> 'shift_end', '')::time;
  v_days int[] := case when jsonb_typeof(p -> 'shift_days') = 'array' then array(select distinct x::int from jsonb_array_elements_text(p -> 'shift_days') x order by 1) end;
  v_grace int := coalesce(nullif(p ->> 'shift_grace', '')::int, 0);
begin
  perform public.require(public.can_edit_hr(p_profile), 'Only HR (or a Leader for HR''s own record) can edit employee records.');
  perform public.require((v_start is null) = (v_end is null), 'Enter both a start time and an end time, or leave both empty.');
  if v_start is null then
    v_days := null; v_grace := 0;
  else
    perform public.require(v_start >= time '08:00' and v_end <= time '20:00', 'Working hours must be from 8:00 am to 8:00 pm.');
    perform public.require(v_start < v_end, 'The end time must be after the start time.');
    perform public.require(coalesce(cardinality(v_days), 0) > 0 and v_days <@ array[1, 2, 3, 4, 5, 6, 7], 'Choose at least one working day.');
    perform public.require(v_grace between 0 and 120, 'Grace must be from 0 to 120 minutes.');
  end if;
  update public.profiles set
    name = coalesce(nullif(trim(p ->> 'name'), ''), name), employee_id = nullif(trim(coalesce(p ->> 'employee_id', '')), ''),
    position = nullif(trim(coalesce(p ->> 'position', '')), ''), phone = nullif(trim(coalesce(p ->> 'phone', '')), ''),
    department_id = nullif(p ->> 'department_id', '')::uuid, supervisor_id = nullif(p ->> 'supervisor_id', '')::uuid,
    backup_approver_id = nullif(p ->> 'backup_approver_id', '')::uuid
  where id = p_profile;
  insert into public.hr_records (profile_id, employment_status, start_date, regularization_date, end_date, work_setup,
                                 shift_start, shift_end, shift_days, shift_grace, updated_by)
  values (p_profile, coalesce(nullif(p ->> 'employment_status', ''), 'probationary'), nullif(p ->> 'start_date', '')::date, nullif(p ->> 'regularization_date', '')::date,
          nullif(p ->> 'end_date', '')::date, coalesce(nullif(p ->> 'work_setup', ''), 'office'), v_start, v_end, v_days, v_grace, (select auth.uid()))
  on conflict (profile_id) do update set employment_status = excluded.employment_status, start_date = excluded.start_date, regularization_date = excluded.regularization_date,
    end_date = excluded.end_date, work_setup = excluded.work_setup, shift_start = excluded.shift_start, shift_end = excluded.shift_end,
    shift_days = excluded.shift_days, shift_grace = excluded.shift_grace, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

-- time_in and time_out: unchanged, except the unused "v_shift public.shifts" variable is removed so the list can be dropped.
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
$function$;

-- The list of named shifts and its helpers are no longer used anywhere.
drop function public.save_shift(uuid, text, time, time, int[], int);
drop function public.my_shift(uuid);
alter table public.hr_records drop column shift_id;
drop table public.shifts;
