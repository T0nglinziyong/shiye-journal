insert into public.shiye_records values
('10000000001','assets','a3','{"id":"a3","blobId":"b3","imageHash":"h3"}'),
('10000000001','blobs','b3','{"id":"b3","storageProvider":"cloudbase","storagePath":"10000000001/blob3"}')
on conflict do nothing;
begin;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$
declare feature jsonb:='{"version":4,"width":10,"height":10,"count":0,"sift":"eJwDAAAAAAE=","summary":{"labMedian":[210,130,130]}}';
  vector_a jsonb; vector_b jsonb;
begin
  perform public.shiye_upsert_material_features_v1('10000000001',
    jsonb_build_array(jsonb_build_object('assetId','a1','blobId','b1','imageHash','h1','words','[2]'::jsonb,'feature',feature),
      jsonb_build_object('assetId','a3','blobId','b3','imageHash','h3','words','[2]'::jsonb,'feature',feature)));
  perform public.shiye_upsert_material_features_v1('10000000002',
    jsonb_build_array(jsonb_build_object('assetId','a2','blobId','b2','imageHash','h2','words','[2]'::jsonb,'feature',feature)));
  vector_a:=to_jsonb(array[1.0]::numeric[])||to_jsonb(array_fill(0.0::numeric,array[767]));
  vector_b:=to_jsonb(array[0.8,0.6]::numeric[])||to_jsonb(array_fill(0.0::numeric,array[766]));
  if public.shiye_upsert_material_image_vectors_v2('10000000001',
    jsonb_build_array(jsonb_build_object('assetId','a1','blobId','b1','imageHash','h1',
      'modelKey','siglip2-base-patch16-384-768-v1','embedding',vector_a,
      'appearance',jsonb_build_object('labHistogram',to_jsonb(array_fill(0.125::numeric,array[24])),
        'texture',to_jsonb(array_fill(0.5::numeric,array[4])))),
      jsonb_build_object('assetId','a3','blobId','b3','imageHash','h3',
      'modelKey','siglip2-base-patch16-384-768-v1','embedding',vector_b,
      'appearance',jsonb_build_object('labHistogram',to_jsonb(array_fill(0.125::numeric,array[24])),
        'texture',to_jsonb(array_fill(0.5::numeric,array[4]))))))<>2 then
    raise exception 'Image vectors were not stored';
  end if;
  perform public.shiye_upsert_material_image_vectors_v2('10000000002',
    jsonb_build_array(jsonb_build_object('assetId','a2','blobId','b2','imageHash','h2',
      'modelKey','siglip2-base-patch16-384-768-v1','embedding',vector_a,
      'appearance',jsonb_build_object('labHistogram',to_jsonb(array_fill(0.125::numeric,array[24])),
        'texture',to_jsonb(array_fill(0.5::numeric,array[4]))))));
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000001',true);
do $$
declare results jsonb;
begin
  results:=public.shiye_material_image_vectors_delta_v2(0,200);
  if jsonb_array_length(results)<>2 or results->0->>'assetId'<>'a1' or
    results->1->>'assetId'<>'a3' then
    raise exception 'Image vector delta leaked another account or missed owned material: %',results;
  end if;
  if (select count(*) from public.shiye_material_image_embedding_missing_ids_v2())<>0 then
    raise exception 'Indexed image was still marked missing';
  end if;
end $$;
reset role;
update public.shiye_records set record='{"id":"a3","blobId":"b3","imageHash":"changed"}'
  where user_id='10000000001' and store='assets' and id='a3';
set local role authenticated;
do $$
begin
  if jsonb_array_length(public.shiye_material_image_vectors_delta_v2(0,200))<>1 then
    raise exception 'Stale image vector remained in account delta';
  end if;
  if (select count(*) from public.shiye_material_image_embedding_missing_ids_v2())<>1 then
    raise exception 'Changed image must be reindexed';
  end if;
end $$;
rollback;
