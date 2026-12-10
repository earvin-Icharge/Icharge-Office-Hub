-- Release 1.0.8: the blank page after Save is fixed (the app moved to Next 16.5.1, whose screen-drawing engine has the correction).
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.8', now(),
'Fixed: after Save, the page sometimes stayed blank until it was reloaded. It now shows the result right away.
The app now runs on a newer version of its building blocks (this is what fixed it). Nothing else changes for you.',
'已修复：保存后页面有时会一直空白，需要重新加载才显示。现在保存后会立即显示结果。
应用已升级到更新版本的基础框架（问题由此修复）。其他使用方式不变。');
