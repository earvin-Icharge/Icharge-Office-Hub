-- Release 1.0.27 (owner's request, 17 Dec 2026): files uploaded on a project's tasks show on the project by themselves.
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.27', now(),
'Projects: files uploaded on a task now show on the task''s project by themselves, under "From this project''s tasks", filed under their task. No need to upload a file twice. When a file is for one task, please upload it on that task: the project page now suggests this and lists the project''s tasks to choose from.',
'项目：上传到任务的文件现在会自动显示在该任务所属的项目中（“来自此项目的任务”），并归在各自的任务下，无需重复上传。如果文件属于某个任务，请上传到该任务：项目页面现在会给出提示，并列出此项目的任务供您选择。');
