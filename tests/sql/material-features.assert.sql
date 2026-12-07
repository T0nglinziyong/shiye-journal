begin;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select set_config('request.jwt.claims','{"role":"service_role"}',true);
do $$ begin
  if (select count(*) from public.shiye_material_feature_missing_v1('10000000001'))<>1 then
    raise exception 'Small source must be reindexed for the fixed capacity';
  end if;
  if (select count(*) from public.shiye_material_feature_missing_v1('10000000002'))<>1 then
    raise exception 'Large source must be reindexed for the same capacity';
  end if;
end $$;
select public.shiye_upsert_material_features_v1('10000000001',
  '[{"assetId":"a1","blobId":"b1","imageHash":"h1","words":[2,4],"feature":{"version":3,"width":10,"height":10,"count":0,"sift":"eJwDAAAAAAE=","summary":{"labMedian":[210,130,130]}}}]');
do $$ begin
  if (select count(*) from public.shiye_material_feature_missing_v1('10000000001'))<>0 then
    raise exception 'Cached image version must not be downloaded again';
  end if;
  if (select count(*) from public.shiye_material_feature_candidates_v1('10000000001',array[4,8],80))<>1 then
    raise exception 'Indexed candidate lookup failed';
  end if;
  if (select count(*) from public.shiye_material_feature_candidates_v1('10000000002',array[4,8],80))<>0 then
    raise exception 'Features leaked across accounts';
  end if;
  if (select count(*) from public.shiye_material_region_candidates_v1('10000000001',
      '[{"labMedian":[211,129,130],"ratio":1}]',3))<>1 then
    raise exception 'Segment colour lookup failed';
  end if;
  if (select count(*) from public.shiye_material_region_candidates_v1('10000000002',
      '[{"labMedian":[211,129,130],"ratio":1}]',3))<>0 then
    raise exception 'Segment colour lookup leaked across accounts';
  end if;
end $$;
select public.shiye_upsert_material_features_v1('10000000001',
  '[{"assetId":"a1","blobId":"b1","imageHash":"h1","words":[2,4],"feature":{"version":4,"width":10,"height":10,"count":0,"sift":"eJwDAAAAAAE=","summary":{"labMedian":[210,130,130]}}}]');
do $$ begin
  if (select count(*) from public.shiye_material_region_candidates_v1('10000000001',
      '[{"labMedian":[211,129,130],"ratio":1}]',3))<>1 then
    raise exception 'Compact v4 region lookup failed';
  end if;
  if (select count(*) from public.shiye_material_match_candidates_v2('10000000001',
      array[4], '[{"labMedian":[211,129,130],"ratio":1}]'))<>1 then
    raise exception 'Combined texture and colour lookup must return one feature per asset';
  end if;
  if (select count(*) from public.shiye_material_match_candidates_v2('10000000001',
      array[4], '[{"labMedian":[211,129,130],"ratio":1,"words":[4]}]')
      where region_index=0)<>1 then
    raise exception 'Texture-ranked candidates must keep their strongest local box';
  end if;
  if (select count(*) from public.shiye_material_match_candidates_v2('10000000002',
      array[4], '[{"labMedian":[211,129,130],"ratio":1}]'))<>0 then
    raise exception 'Combined lookup leaked across accounts';
  end if;
  if (select count(*) from public.shiye_material_match_candidates_v2('10000000001',
      array[]::integer[], '[{"labMedian":[211,129,130],"ratio":1}]')
      where match_source='segment')<>1 then
    raise exception 'Low-texture colour-only lookup failed';
  end if;
  if (select count(*) from public.shiye_material_match_candidates_v2('10000000001',
      array[]::integer[],(select jsonb_agg(jsonb_build_object(
        'labMedian',jsonb_build_array(211,129,130),'ratio',1,'words',jsonb_build_array(4)))
        from generate_series(1,25)),40,160))<>1 then
    raise exception 'Dense-page automatic regions must retain the indexed material';
  end if;
  if (select count(*) from public.shiye_material_match_manual_candidates_v1('10000000001',
      '[{"manualIndex":0,"labMedian":[25,20,20],"ratio":1,"words":[]},
        {"manualIndex":1,"labMedian":[210,130,130],"ratio":1,"words":[4]}]'))<>2 then
    raise exception 'Every user-drawn region needs a candidate, even without texture or close colour';
  end if;
  if (select count(*) from public.shiye_material_match_manual_candidates_v1('10000000002',
      '[{"manualIndex":0,"labMedian":[210,130,130],"ratio":1,"words":[4]}]'))<>0 then
    raise exception 'Manual matching leaked across accounts';
  end if;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated"}',true);
do $$ begin
  begin
    perform * from public.shiye_material_match_candidates_v2('10000000001',
      array[]::integer[],'[]'::jsonb,40,180);
    raise exception 'Non-service role must not read material match candidates';
  exception when sqlstate '22023' then null;
  end;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.shiye_material_feature_tokens
      where user_id='10000000001' and asset_id='a1')<>2 then
    raise exception 'Inverted index was not populated';
  end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000001',true);
do $$ begin
  if (select count(*) from public.shiye_material_feature_missing_ids_v1())<>0 then
    raise exception 'Indexed asset should be absent from client preparation list';
  end if;
end $$;
select set_config('request.jwt.claim.sub','10000000001',true);
reset role;
update public.shiye_records set record='{"id":"a1","blobId":"b1","imageHash":"h1-new"}'
  where user_id='10000000001' and store='assets' and id='a1';
set local role service_role;
do $$ begin
  if (select count(*) from public.shiye_material_feature_missing_v1('10000000001'))<>1 then
    raise exception 'Changed image must be reindexed';
  end if;
  if (select count(*) from public.shiye_material_feature_candidates_v1('10000000001',array[4],80))<>0 then
    raise exception 'Stale image version remained eligible';
  end if;
  if (select count(*) from public.shiye_material_match_manual_candidates_v1('10000000001',
      '[{"manualIndex":0,"labMedian":[210,130,130],"ratio":1,"words":[4]}]'))<>0 then
    raise exception 'Manual matching returned a stale material feature';
  end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.shiye_material_feature_tokens
      where user_id='10000000001' and asset_id='a1')<>0 then
    raise exception 'Stale inverted-index rows remained eligible';
  end if;
end $$;
set local role authenticated;
do $$ begin
  if (select count(*) from public.shiye_material_feature_missing_ids_v1())<>1 then
    raise exception 'Changed image should be exposed for background reindexing';
  end if;
end $$;
rollback;
