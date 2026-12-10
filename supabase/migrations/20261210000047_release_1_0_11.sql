-- Release 1.0.11: rental orders from the back office feed the Dashboard.
insert into public.app_releases (version, released_at, whats_new_en, whats_new_zh) values ('1.0.11', now(),
'Dashboard (Leaders): the rental order Excel file from the back office can now be uploaded on "Enter monthly figures". Rentals a day, sales a day, repeat customers, kiosks with rentals and orders waiting for payment are worked out from it, and a new Rentals page shows each month in detail (top kiosks, quiet kiosks, time of day, staff, how the money is split).',
'仪表板（领导）：现在可以在“录入月度数据”上传后台的租借订单 Excel 文件。每日租借、每日销售额、回头客、有租借的设备和待付款订单都由它计算得出；新的“租借”页面按月显示详情（销售额最高的设备、变安静的设备、时段、人员、金额分配）。');
