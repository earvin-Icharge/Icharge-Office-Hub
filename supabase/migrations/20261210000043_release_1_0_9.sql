-- Release 1.0.9: new department names, Business Development as two departments, and the Dashboard for Leaders only.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.9', now(),
'Departments: Admin / HR and Operations are now one department, "Business Operations and Administrations".
Business Development is now two departments, "Business Development – iCharge" and "Business Development – iScreen". Each Head sees their own department''s clients. "BD" is now spelled in whole.
Dashboard: only Leaders can open the Dashboard and type the monthly business figures.',
'部门：行政/人事与运营现合并为一个部门"Business Operations and Administrations"（业务运营与行政）。
商务拓展现分为两个部门："Business Development – iCharge"和"Business Development – iScreen"。各部门主管只能看到本部门的客户。"BD"现在一律写全称。
仪表板：只有领导可以打开仪表板并填写每月业务数据。');
