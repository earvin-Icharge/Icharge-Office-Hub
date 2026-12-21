-- Owner's decision, 21 Dec 2026 ("Remove the two orders"): two rental orders of 8 Dec 2026 were in the app (loaded with the file of
-- 10 Dec, state "Renting", nothing paid) but are no longer in the back office's file of 21 Dec. A load never removes an order, so they
-- still counted as two December rentals. This removes exactly those two and brings the Kiosk usage by month up to date.
-- They are found by rule, not by number: still "Renting" on 8 Dec 2026 and not brought up to date by the file of 21 Dec (every order
-- that file lists and changed carries that file's mark). It stops unless it finds exactly two (or none: safe to run twice).
do $$
declare n int;
begin
  select count(*) into n from public.rental_orders o
   where o.state = 'Renting' and o.day = date '2026-12-08' and o.payment_amount = 0
     and o.upload_id = (select id from public.rental_uploads order by started_at limit 1);
  if n not in (0, 2) then raise exception 'Expected the two orders of 8 Dec 2026, found %. Nothing was removed.', n; end if;
  delete from public.rental_orders o
   where o.state = 'Renting' and o.day = date '2026-12-08' and o.payment_amount = 0
     and o.upload_id = (select id from public.rental_uploads order by started_at limit 1);
  perform public.rental_usage_refresh(array[date '2026-12-01']);
end $$;
