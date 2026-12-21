-- Release 1.0.30 (owner's request of 21 Dec 2026, "a darker green, not light green, for comfort viewing"; answers: buttons and tags, medium dark).
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.30', now(),
'Easier on the eyes: buttons and tags are now a darker iCharge green with white text, instead of the bright light green. Charts, the menu and the logo keep their colours.',
'看起来更舒适：按钮和标签现在使用较深的 iCharge 绿色和白色文字，不再是亮浅绿色。图表、菜单和标志的颜色保持不变。');
