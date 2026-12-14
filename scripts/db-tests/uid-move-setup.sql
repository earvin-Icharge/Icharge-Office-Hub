-- First half of the trial for migration 061 (see uid-move.sql): made-up cases and the counts before, made inside the trial only.
create temp table zz_before as select (select count(*) from public.cs_case_events) as trail, (select last_value from public.cs_cases_ref_seq) as seq, (select count(*) from public.cs_cases) as cases;
insert into public.cs_cases (ref, channel, type_code, owner_id, customer_name, customer_mobile, customer_uid, status)
select x.ref, 'hotline', 'question', (select id from public.profiles where employee_id = 'TEST-CS'), x.name, null, x.uid, 'open'
  from (values (-1, ' u00099001 ', null), (-2, 'TEST Juan dela Cruz', null), (-3, 'U00099003', 'U00011111'), (-4, 'U123', null), (-5, 'U00099005 TEST Maria', null)) as x(ref, name, uid);
