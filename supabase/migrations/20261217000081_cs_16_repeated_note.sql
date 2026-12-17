-- Owner's request, 17 Dec 2026: "remove the duplicate maybe due the internet thats why it was sent many times".
-- On customer service case 16 one internal note was saved three times within one second (3:21 pm Manila; the button was
-- pressed again while the first save was still on its way). This removes the two later copies and keeps the first one.
-- Only exact repeats go: same case, same person, same kind, same text, saved within 5 seconds after an earlier copy.
-- The case trail is locked against changes; the lock is opened for this one statement only and closes with it.
-- Safe to run twice: the second run finds nothing to remove. The cause is fixed in version 1.0.28 (a save cannot be sent twice).
do $$
begin
  perform set_config('oh.anonymizing', 'on', true);
  delete from public.cs_case_events e
   using public.cs_cases c
   where c.id = e.case_id and c.ref = 16 and e.kind = 'note'
     and e.at >= '2026-12-17 07:21:05+00' and e.at < '2026-12-17 07:21:08+00'
     and exists (select 1 from public.cs_case_events f
                  where f.case_id = e.case_id and f.kind = e.kind and f.actor_id is not distinct from e.actor_id
                    and f.text = e.text and f.id < e.id and e.at - f.at < interval '5 seconds');
  perform set_config('oh.anonymizing', 'off', true);
end $$;
