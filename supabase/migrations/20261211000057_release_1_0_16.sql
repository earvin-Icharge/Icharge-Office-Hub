-- Release 1.0.16: each kiosk's model, from the back office's kiosk list (owner's request and answers, 11 Dec 2026).
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.16', now(),
'Kiosk models (Leaders): Dashboard > Rentals > "See every kiosk and its model" lists every kiosk with its place, model, screen and last rental. Pick a model or search for a place or serial number.
The model comes from the back office''s kiosk list: 4 slots = iCharge 4, 6 = iCharge 6, 8 = 8 Plus, 12 without a screen = iCharge 12, 12 with a screen = 12 Pro. Kiosks with 24 slots show "24 Max or 24 Pro Max" for now.
The model also shows on each kiosk gone quiet and on a client''s kiosks. A newer kiosk list can be uploaded on Dashboard > Business figures.',
'设备型号（领导）：仪表板 > 租借 >“查看每台设备及其型号”列出每台设备的地点、型号、屏幕和最近租借。可按型号筛选，或搜索地点、序列号。
型号来自后台的设备列表：4 个仓位 = iCharge 4，6 个 = iCharge 6，8 个 = 8 Plus，12 个无屏幕 = iCharge 12，12 个带屏幕 = 12 Pro。24 个仓位的设备暂时显示“24 Max 或 24 Pro Max”。
型号也显示在每台变安静的设备和客户的设备上。可在仪表板 > 月度业务数据上传更新的设备列表。');
