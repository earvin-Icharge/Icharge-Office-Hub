-- Release 1.0.32 (owner's request of 21 Dec 2026, on a picture of the Dashboard: "even this also. I don't think it's really comfortable
-- in the eyes using light green"). What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.32', now(),
'No more bright light green on the pages: bars, battery bars, the edges of the figure tiles and the chart greens are now deeper greens, and the pale green boxes are a soft grey-green. The bright iCharge green stays only on the logo and the dark menu.',
'页面上不再使用亮浅绿色：条形图、电池进度条、数据卡片的边框和图表的绿色现在都改为更深的绿色，浅绿色的提示框改为柔和的灰绿色。亮色的 iCharge 绿色只保留在标志和深色菜单上。');
