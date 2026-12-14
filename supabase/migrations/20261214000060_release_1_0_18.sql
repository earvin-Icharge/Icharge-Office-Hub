-- Release 1.0.18 (owner's requests, 14 Dec 2026): "Move to Trash" asks first; small project list by owner on a Leader's My day;
-- the Customer service list as a table with filters and a search by customer UID.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.18', now(),
'"Move to Trash" now asks first. On a task, a project or a meeting, and for "Delete permanently" in the Trash, a box asks once more and names the item. "Cancel" changes nothing.
My day (Leaders): the Projects part is small now: one short line per project (title and status), filed under each project owner.
Customer service: on a computer screen the case list is a table (Customer UID, case, status, due date, last update, notes) with filters on top and a search by customer UID (also case number, order number or Kiosk ID). A new case has a Customer UID box, and the list marks cases "Overdue" or "Done" by itself.',
'“移到回收站”现在会先询问。在任务、项目或会议上，以及回收站里的“永久删除”，都会再问一次并显示名称。点“取消”不会有任何更改。
我的一天（领导）：项目部分变小了：每个项目只显示一行（标题和状态），并按项目负责人归类。
客服：在电脑屏幕上，工单列表是一张表（客户 UID、工单、状态、截止时间、最近更新、备注），上方有筛选条件，并可按客户 UID 搜索（也可按工单号、订单号或设备编号）。新建工单有“客户 UID”一栏，列表会自动标出“已逾期”或“已完成”。');
