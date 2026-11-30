update public.shiye_records set record=record||'{"fileSizeBytes":1800}'::jsonb
where user_id='10000000001' and store='assets' and id='a1';
update public.shiye_records set record=record||'{"fileSizeBytes":90000}'::jsonb
where user_id='10000000002' and store='assets' and id='a2';
insert into public.shiye_material_features(user_id,asset_id,blob_id,image_hash,words,feature)
values
('10000000001','a1','b1','h1',array[2],'{"version":3,"width":10,"height":10,"count":100}'::jsonb),
('10000000002','a2','b2','h2',array[2],'{"version":3,"width":10,"height":10,"count":350}'::jsonb);
