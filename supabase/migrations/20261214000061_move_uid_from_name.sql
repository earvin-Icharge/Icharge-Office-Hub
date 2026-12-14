-- Owner's decision, 14 Dec 2026: before version 1.0.18 a case had no Customer UID box, and the team typed the customer's UID
-- in the Customer name box. Move those UIDs into the new box.
-- Only cases whose name box holds nothing but a UID (the letter U and 6 or more digits) and that have no UID yet; a real name is never touched.
-- No line is written on the trail: nothing was done on the case, and its "Last update" must stay true.
-- To undo: for these cases the old name box was exactly the UID (set customer_name = customer_uid).
update public.cs_cases
   set customer_uid = public.clean_customer_uid(customer_name), customer_name = null
 where customer_uid is null and anonymized_at is null and customer_name ~ '^\s*[Uu][0-9]{6,}\s*$';
