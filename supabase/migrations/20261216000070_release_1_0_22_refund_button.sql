-- Release 1.0.22, same day: one line added to its What's new note. The whole-app text-fit scan of this release found that the
-- "Mark paid" button on Refund requests ran past its card on phones (an older page). Only the note's text changes here.
update public.app_releases
   set whats_new_en = whats_new_en || ' Refund requests: on phones the "Mark paid" button now stays inside its card.',
       whats_new_zh = whats_new_zh || ' 退款申请：在手机上，“标记已付款”按钮现在不会超出卡片。'
 where version = '1.0.22'
   and whats_new_en not like '%Mark paid%';
