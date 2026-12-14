-- Release 1.0.19 (owner's choice, 14 Dec 2026): "Upload new version" on an uploaded file, so there is one current file; older versions are kept.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.19', now(),
'Files: every uploaded file now has an "Upload new version" button (tasks, projects, issues, client contract files and disciplinary records). Edited a file? Upload it there: the new copy takes the file''s place, so there is one current file and no copies side by side.
The file shows "Version 2", the date and who uploaded it. Older versions are kept under "older versions" and can still be opened.',
'文件：每个已上传的文件现在都有“上传新版本”按钮（任务、项目、问题、客户合同文件和纪律记录）。修改了文件？请在那里上传：新文件会取代原文件，只保留一份当前文件，不再有多份副本并排。
文件会显示“版本 2”、日期和上传人。旧版本保留在“旧版本”下，仍可打开。');
