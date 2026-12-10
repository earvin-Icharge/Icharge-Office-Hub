-- Release 1.0.7: the owner's decisions of 10 Dec 2026 (working hours, "At work") and the What's new box shown once per version.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.7', now(),
'Attendance: time-in in the app is for monitoring only, mostly for field work. On a working day with no time-in and no leave, you count as at work.
Late, undertime and absences are no longer counted.
Working hours: HR types each person''s own hours (8:00 am to 8:00 pm) on the employee page. The shift list is gone.
This "What''s new" box now shows once for each version, not after every update.',
'考勤：应用内打卡仅用于了解情况，主要用于外勤。在工作日没有打卡也没有请假，即视为在岗。
不再计算迟到、早退和缺勤。
工作时间：由人事在员工页面填写每个人自己的工作时间（上午 8:00 至晚上 8:00）。班次列表已取消。
此“新功能”提示现在每个版本只显示一次，不再每次更新后都显示。');
