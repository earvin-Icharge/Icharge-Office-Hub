-- Release 1.0.33 (owner's request of 21 Dec 2026, "Make the logo green darker too"; answers: medium dark, app and website only).
-- What's new note, English and Chinese. Applied after the new pages are live (README "Releasing a new version").
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.33', now(),
'The iCharge logo is now a darker green too, in the app, on the website, on the browser tab and on the home-screen icon of the web app. The button on the page that opens from a sign-in link is now dark green as well.',
'iCharge 标志现在也改为较深的绿色，包括应用内、网站、浏览器标签页和网页版主屏幕图标。从登录链接打开的页面上的按钮现在也是深绿色。');
