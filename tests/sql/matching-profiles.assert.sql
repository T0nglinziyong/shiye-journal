-- Reuse the isolated image-vector fixture inside a rolled-back transaction.
begin;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$
declare
  feature jsonb:='{"version":4,"width":10,"height":10,"count":0,"sift":"eJwDAAAAAAE=","summary":{"labMedian":[210,130,130]}}';
  vec jsonb:=to_jsonb(array[1.0]::numeric[])||to_jsonb(array_fill(0.0::numeric,array[767]));
begin
  perform public.shiye_upsert_material_features_v1('10000000001',
    jsonb_build_array(jsonb_build_object('assetId','a1','blobId','b1','imageHash','h1','words','[2]'::jsonb,'feature',feature)));
  perform public.shiye_upsert_material_image_vectors_v2('10000000001',
    jsonb_build_array(jsonb_build_object('assetId','a1','blobId','b1','imageHash','h1',
      'modelKey','siglip2-base-patch16-384-768-v1','embedding',vec,
      'appearance',jsonb_build_object('labHistogram',to_jsonb(array_fill(0.125::numeric,array[24])),
        'texture',to_jsonb(array_fill(0.5::numeric,array[4]))))));
end $$;
reset role;
insert into public.shiye_matching_scopes_v1(scope,user_id,center)
 select 'test',user_id,shiye_extensions.avg(embedding)::real[]
 from public.shiye_matching_sources_v1 where user_id='10000000001' group by user_id;
set local role service_role;
do $$
declare p jsonb; payload jsonb; dist jsonb; confidence jsonb;
begin
 p:=public.shiye_matching_pending_v1('test','');
 if jsonb_array_length(p->'items')<>1 or jsonb_array_length(p->'center')<>768 then raise exception 'missing source'; end if;
 select jsonb_object_agg(k,to_jsonb(array_fill(1.0/n,array[n]))),jsonb_object_agg(k,0)
 into dist,confidence from (values ('role',10),('content',13),('layout',24),('color',21),
   ('shape',6),('style',6),('texture',5),('mood',6),('theme',30)) as g(k,n);
 payload:=jsonb_build_array(jsonb_build_object('assetId','a1','revision',p#>>'{items,0,revision}',
    'groups',dist,'evidence',confidence));
 if public.shiye_matching_commit_v1('test','siglip2-121-v1',jsonb_set(payload,'{0,revision}','"0"'))<>0
   then raise exception 'stale accepted'; end if;
 begin
   perform public.shiye_matching_commit_v1('test','siglip2-121-v1',jsonb_set(payload,'{0,groups,role}','[]'));
   raise exception 'invalid accepted' using errcode='22023';
 exception when raise_exception then null;
 end;
 if public.shiye_matching_commit_v1('test','siglip2-121-v1',payload)<>1 then raise exception 'write failed'; end if;
 if public.shiye_matching_commit_v1('test','siglip2-121-v1',payload)<>0 then raise exception 'duplicate write'; end if;
 if public.shiye_matching_pending_v1('test','')->'items'<>'[]'::jsonb then raise exception 'still pending'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000001',true);
do $$
begin
 if (select count(*) from public.shiye_matching_profiles_v1)<>1 then raise exception 'owner cannot read'; end if;
 if has_function_privilege('authenticated','public.shiye_matching_pending_v1(text,text)','execute')
    or has_function_privilege('authenticated','public.shiye_matching_commit_v1(text,text,jsonb)','execute')
    or has_table_privilege('authenticated','public.shiye_matching_sources_v1','select')
    or has_table_privilege('anon','public.shiye_matching_profiles_v1','select')
    or has_table_privilege('authenticated','public.shiye_matching_profiles_v1','insert')
    then raise exception 'permission leak'; end if;
 perform set_config('request.jwt.claim.sub','10000000002',true);
 if exists(select 1 from public.shiye_matching_profiles_v1) then raise exception 'cross-account read'; end if;
end $$;
reset role;
update public.shiye_material_siglip2_vectors set revision=revision+1 where asset_id='a1';
do $$
begin
 if jsonb_array_length(public.shiye_matching_pending_v1('test','')->'items')<>1 then raise exception 'revision missed'; end if;
 update public.shiye_records set record=record||'{"imageHash":"changed"}' where id='a1';
 if public.shiye_matching_pending_v1('test','')->'items'<>'[]'::jsonb then raise exception 'stale source'; end if;
 delete from public.shiye_material_siglip2_vectors where asset_id='a1';
 if exists(select 1 from public.shiye_matching_profiles_v1) then raise exception 'orphan profile'; end if;
end $$;
rollback;
