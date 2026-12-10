-- "Send to Ops" names the department in full (owner's request, 10 Dec 2026).
-- The line written into a case's history takes the department's name from the department list,
-- so it follows a later rename in Settings. Safe to apply before or after the pages.
CREATE OR REPLACE FUNCTION public.send_case_to_ops(p_case uuid, p_issue uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.cs_cases;
  t public.cs_case_types;
  v_issue uuid := p_issue;
  v_count int;
  h uuid;
begin
  select * into c from public.cs_cases where id = p_case and deleted_at is null for update;
  perform public.require(found and public.can_work_case(p_case), 'Only the case owner or the CS lead can do this.');
  select * into t from public.cs_case_types where code = c.type_code;
  if v_issue is null then
    v_issue := public.report_issue(jsonb_build_object('type_id', coalesce(t.issue_type_id, (select id from public.issue_types where name like 'Kiosk offline%')),
      'title', 'Case #' || c.ref || ': ' || t.name_en, 'source', 'customer_service', 'kiosk_id', coalesce(c.kiosk_id, ''), 'location', coalesce(c.location, ''),
      'notes', 'From customer service case #' || c.ref || '.'));
  end if;
  update public.cs_cases set issue_id = v_issue, status = 'sent_to_ops' where id = p_case;
  perform public.cs_event(p_case, 'handoff', 'Sent to ' || coalesce((select name from public.departments where code = 'ops'), 'the department') || ' as issue ISS-' || (select ref from public.issues where id = v_issue));
  if c.kiosk_id is not null then
    select count(*) into v_count from public.cs_cases where kiosk_id = c.kiosk_id and created_at > now() - interval '30 days' and deleted_at is null;
    if v_count >= 3 and public.once(p_case, 'cs_repeat', c.kiosk_id) then
      for h in select head_id from public.departments where code in ('cs', 'ops') and head_id is not null loop
        perform public.notify(h, 'repeat_problem', 'Repeat problem at kiosk ' || c.kiosk_id, v_count || ' customer cases in 30 days.', '/cs?kiosk=' || c.kiosk_id, 'cs_case', p_case);
      end loop;
    end if;
  end if;
  return v_issue;
end;
$function$;
