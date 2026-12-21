-- Release 1.0.31 (owner's request of 21 Dec 2026, "fix the color theme to a more darker one", on a picture of the side menu).
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.31', now(),
'Buttons, tags and the highlighted menu item are now a deeper dark green with white text, a step darker than in 1.0.30.',
'按钮、标签和菜单中当前选中的项目现在使用更深的深绿色和白色文字，比 1.0.30 更深一级。');
