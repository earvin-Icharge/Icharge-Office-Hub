-- Release 1.0.28 (owner's report, 17 Dec 2026): one internal note was saved three times on a slow connection.
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.28', now(),
'Saving: a save is now sent once, even when its button is pressed again on a slow connection. While a save is on its way its buttons are dimmed; please wait for the green line. On a customer service case the message box is empty again after a message is saved.',
'保存：即使网络较慢时多次点击按钮，保存也只会发送一次。保存进行中时按钮会变淡，请等待绿色提示出现。客服工单中，消息保存后输入框会自动清空。');
