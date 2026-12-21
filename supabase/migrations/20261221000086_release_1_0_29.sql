-- Release 1.0.29 (owner's answer of 21 Dec 2026, "Remove automatically"): a full rental file also removes the orders the back office no longer lists.
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.29', now(),
'Rental orders (Leaders): when you upload the back office''s rental file, orders the file no longer lists, between its first and last order, are now removed, and the upload box lists them. To keep the figures safe, nothing is removed when a line of the file was not saved, when the file is older than the orders already in the app, or when more than 50 would go at once; the box then says why.',
'租借订单（领导）：上传后台的租借订单文件时，在文件的第一个和最后一个订单之间、文件中已不再列出的订单现在会被删除，上传框会列出这些订单。为保证数据安全，以下情况不会删除任何订单：文件中有行未保存、文件比应用中已有的订单旧、或一次要删除超过 50 个；此时上传框会说明原因。');
