-- Release 1.0.14: "Sign in with Microsoft" shows Microsoft's account list, so a person with two Microsoft accounts can choose.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.14', now(),
'Sign in with Microsoft now shows Microsoft''s list of accounts every time, so you can choose which account to use. Before, a person with two Microsoft accounts on the same device (for example their own and a shared mailbox) was signed in with the wrong one and could not choose.',
'使用 Microsoft 登录时，现在每次都会显示 Microsoft 的账户列表，您可以选择要使用的账户。此前，在同一设备上有两个 Microsoft 账户的人（例如自己的账户和共享邮箱）会被自动用错误的账户登录，无法选择。');
