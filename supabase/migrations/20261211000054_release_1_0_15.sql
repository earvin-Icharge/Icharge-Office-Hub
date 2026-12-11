-- Release 1.0.15: a kiosk gone quiet goes to its account manager as a task to check it (owner's request and decisions, 11 Dec 2026).
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.15', now(),
'Kiosks gone quiet (Rentals page, Leaders): Send now goes to the kiosk''s account manager, the owner of the client the kiosk belongs to, as a task to find out why. The task is due in 3 working days and the result is written in its note.
A kiosk with no account manager yet: the Leader picks the person before sending. Add each kiosk to its client on the Clients page and it goes to the right person by itself.
The list shows who has each kiosk, and the result once it is checked.',
'变安静的设备（租借页面，领导）：“发送”现在会发给该设备的客户负责人（设备所属客户的负责人），生成一项任务，请其查明原因。任务在 3 个工作日内到期，结果写在任务的备注中。
尚无客户负责人的设备：领导在发送前选择人员。在客户页面把每台设备加入对应客户后，就会自动发给正确的人。
列表会显示每台设备由谁处理，以及检查后的结果。');
