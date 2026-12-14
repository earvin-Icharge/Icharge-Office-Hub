-- Release 1.0.21 (the team's request, owner's answer "Owner changes it freely", 14 Dec 2026): the person doing a task can change its due date.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.21', now(),
'Tasks: the person doing a task can now change its due date. Open the task and tap "Change due date", pick the new date and time, then "Save new due date". The one who assigned the task gets a notice with the old and the new date, and the task history keeps both.',
'任务：任务负责人现在可以自己更改截止时间。打开任务，点“更改截止时间”，选择新的日期和时间，再点“保存新的截止时间”。分配任务的人会收到通知（含原来和新的截止时间），任务记录中也会保留这两个时间。');
