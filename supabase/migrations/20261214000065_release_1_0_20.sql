-- Release 1.0.20 (owner's go-ahead, 14 Dec 2026): "Upload file" lists a file only when it really arrived, and says so when it did not.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.20', now(),
'Files: "Upload file" now checks that the file really arrived before it shows in the list. If an upload did not finish (for example the signal dropped), you see "The upload did not finish. Please try again." instead of a file that cannot be opened.',
'文件：“上传文件”现在会先确认文件确实已上传，再显示在列表中。如果上传未完成（例如信号中断），会显示“上传未完成，请重试。”，而不是一个打不开的文件。');
