-- Owner's request, 17 Dec 2026: "please retract my action since i am not the one to approve this."
-- He accepted the task request T-52 at 10:38 am (Manila) that day. This puts the request back to "waiting for a decision"
-- and takes away the two notices his Accept had made (to the assigned person and to the assigner), but only while nobody
-- has read them. Nothing else about the task changes; the task's history keeps both steps.
-- Safe to run twice: the second run finds nothing to change.
update public.tasks
   set assign_state = 'requested'
 where ref = 52 and assign_state = 'accepted' and acknowledged_at is null
   and status in ('todo', 'in_progress', 'waiting') and deleted_at is null;

delete from public.notifications n
 using public.tasks t
 where t.ref = 52 and t.assign_state = 'requested' and n.entity = 'task' and n.entity_id = t.id
   and n.kind in ('task_request_decided', 'task_assigned') and n.read_at is null
   and n.created_at >= '2026-12-17 02:38:03+00' and n.created_at < '2026-12-17 02:38:04+00';
