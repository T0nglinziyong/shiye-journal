-- Official Google SigLIP 2 image vectors (768 dimensions). This migration leaves
-- the earlier 384-dimensional DINOv2 table untouched for safe rollback.
-- Validate in an isolated database and back up production before applying.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
create schema if not exists shiye_extensions;
revoke create on schema shiye_extensions from public,anon,authenticated;
create extension if not exists vector with schema shiye_extensions;
create sequence if not exists public.shiye_material_siglip2_vector_revision;
do $install$
declare ns name;
begin
  select n.nspname into strict ns from pg_extension e
    join pg_namespace n on n.oid=e.extnamespace where e.extname='vector';
  execute format($ddl$create table if not exists public.shiye_material_siglip2_vectors (
    user_id text not null references public.shiye_accounts(user_id) on delete cascade,
    asset_id text not null,
    blob_id text not null,
    image_hash text not null,
    model_key text not null,
    embedding %I.vector(768) not null,
    appearance jsonb not null default '{}'::jsonb,
    revision bigint not null default nextval('public.shiye_material_siglip2_vector_revision'),
    indexed_at timestamptz not null default now(),
    primary key(user_id,asset_id),
    foreign key(user_id,asset_id) references public.shiye_material_features(user_id,asset_id) on delete cascade
  )$ddl$,ns);
end $install$;
alter table public.shiye_material_siglip2_vectors enable row level security;
revoke all on public.shiye_material_siglip2_vectors from public,anon,authenticated;
create index if not exists shiye_material_siglip2_vectors_owner_model
  on public.shiye_material_siglip2_vectors(user_id,model_key);
create index if not exists shiye_material_siglip2_vectors_owner_revision
  on public.shiye_material_siglip2_vectors(user_id,revision);

create or replace function public.shiye_material_image_embedding_missing_v2(
  p_user_id text,p_after text default '',p_limit integer default 60,p_asset_ids text[] default null)
returns table(asset_id text,blob_id text,image_hash text,storage_path text)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
    p_limit<1 or p_limit>100 or cardinality(p_asset_ids)>20 then
    raise exception '索引查询参数无效' using errcode='22023';
  end if;
  return query
    select a.id,a.record->>'blobId',
      coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')),
      b.record->>'storagePath'
    from public.shiye_records a
    join public.shiye_records b on b.user_id=a.user_id and b.store='blobs'
      and b.id=a.record->>'blobId'
    left join public.shiye_material_siglip2_vectors v on v.user_id=a.user_id and v.asset_id=a.id
    where a.user_id=p_user_id and a.store='assets' and a.id>p_after
      and (p_asset_ids is null or a.id=any(p_asset_ids))
      and a.id ~ '^[A-Za-z0-9_-]{1,100}$'
      and coalesce((a.record->>'hidden')::boolean,false)=false
      and coalesce((a.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((a.record->>'isCreativePreset')::boolean,false)=false
      and b.record->>'storageProvider'='cloudbase'
      and (v.asset_id is null or v.blob_id<>a.record->>'blobId' or
        v.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')) or
        v.model_key<>'siglip2-base-patch16-384-768-v1')
    order by a.id limit p_limit;
end $$;
revoke all on function public.shiye_material_image_embedding_missing_v2(text,text,integer,text[]) from public,anon,authenticated;
grant execute on function public.shiye_material_image_embedding_missing_v2(text,text,integer,text[]) to service_role;

create or replace function public.shiye_material_image_embedding_missing_ids_v2(
  p_after text default '',p_limit integer default 500)
returns table(asset_id text) language plpgsql security definer set search_path='' as $$
declare who text:=auth.uid();
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if p_limit not between 1 and 500 then
    raise exception '图像索引分页参数无效' using errcode='22023';
  end if;
  return query
    select a.id from public.shiye_records a
    join public.shiye_records b on b.user_id=a.user_id and b.store='blobs'
      and b.id=a.record->>'blobId'
    left join public.shiye_material_siglip2_vectors v on v.user_id=a.user_id and v.asset_id=a.id
    where a.user_id=who and a.store='assets' and a.id>p_after
      and a.id ~ '^[A-Za-z0-9_-]{1,100}$'
      and coalesce((a.record->>'hidden')::boolean,false)=false
      and coalesce((a.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((a.record->>'isCreativePreset')::boolean,false)=false
      and b.record->>'storageProvider'='cloudbase'
      and (v.asset_id is null or v.blob_id<>a.record->>'blobId' or
        v.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')) or
        v.model_key<>'siglip2-base-patch16-384-768-v1')
    order by a.id limit p_limit;
end $$;
revoke all on function public.shiye_material_image_embedding_missing_ids_v2(text,integer) from public,anon;
grant execute on function public.shiye_material_image_embedding_missing_ids_v2(text,integer) to authenticated;

create or replace function public.shiye_upsert_material_image_vectors_v2(p_user_id text,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; asset jsonb; count_written integer:=0; ns name; component jsonb;
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' then
    raise exception '服务端权限不足' using errcode='28000';
  end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or
    jsonb_array_length(p_items) not between 1 and 20 or octet_length(p_items::text)>250000 then
    raise exception '图像向量批次无效' using errcode='22023';
  end if;
  select n.nspname into strict ns from pg_extension e
    join pg_namespace n on n.oid=e.extnamespace where e.extname='vector';
  for item in select value from jsonb_array_elements(p_items) loop
    select record into asset from public.shiye_records
      where user_id=p_user_id and store='assets' and id=item->>'assetId';
    if asset is null or asset->>'blobId'<>item->>'blobId' or
      coalesce(asset->>'imageHash','blob:'||(asset->>'blobId'))<>item->>'imageHash' then continue; end if;
    if jsonb_typeof(item->'embedding')<>'array' or
      jsonb_array_length(item->'embedding')<>768 or
      item->>'modelKey'<>'siglip2-base-patch16-384-768-v1' or
      jsonb_typeof(item->'appearance'->'labHistogram')<>'array' or
      jsonb_array_length(item->'appearance'->'labHistogram')<>24 or
      jsonb_typeof(item->'appearance'->'texture')<>'array' or
      jsonb_array_length(item->'appearance'->'texture')<>4 then
      raise exception '图像向量维度或模型无效' using errcode='22023';
    end if;
    for component in select value from jsonb_array_elements(item->'embedding') loop
      if jsonb_typeof(component)<>'number' or abs((component#>>'{}')::numeric)>1 then
        raise exception '图像向量数值无效' using errcode='22023';
      end if;
    end loop;
    execute format($write$
      insert into public.shiye_material_siglip2_vectors(user_id,asset_id,blob_id,image_hash,model_key,embedding,appearance)
      values($1,$2,$3,$4,$5,$6::%I.vector(768),$7)
      on conflict(user_id,asset_id) do update set blob_id=excluded.blob_id,
        image_hash=excluded.image_hash,model_key=excluded.model_key,
        embedding=excluded.embedding,appearance=excluded.appearance,
        revision=nextval('public.shiye_material_siglip2_vector_revision'),indexed_at=now()
    $write$,ns) using p_user_id,item->>'assetId',item->>'blobId',item->>'imageHash',
      item->>'modelKey',(item->'embedding')::text,item->'appearance';
    count_written:=count_written+1;
  end loop;
  return count_written;
end $$;
revoke all on function public.shiye_upsert_material_image_vectors_v2(text,jsonb) from public,anon,authenticated;
grant execute on function public.shiye_upsert_material_image_vectors_v2(text,jsonb) to service_role;

create or replace function public.shiye_material_image_vectors_delta_v2(
  p_after_revision bigint default 0,p_limit integer default 200)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who text:=auth.uid(); result jsonb;
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if p_after_revision<0 or p_limit not between 1 and 500 then
    raise exception '图像索引增量参数无效' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('revision',rows.revision,
      'assetId',rows.asset_id,'blobId',rows.blob_id,'imageHash',rows.image_hash,
      'modelKey',rows.model_key,'embedding',rows.embedding::text,
      'labHistogram',rows.appearance->'labHistogram',
      'texture',rows.appearance->'texture') order by rows.revision),'[]'::jsonb)
    into result from (select v.* from public.shiye_material_siglip2_vectors v
      join public.shiye_records r on r.user_id=v.user_id and r.store='assets' and r.id=v.asset_id
      where v.user_id=who and v.revision>p_after_revision
        and v.model_key='siglip2-base-patch16-384-768-v1'
        and coalesce((r.record->>'hidden')::boolean,false)=false
        and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
        and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
      order by v.revision limit p_limit) rows;
  return result;
end $$;
revoke all on function public.shiye_material_image_vectors_delta_v2(bigint,integer) from public,anon;
grant execute on function public.shiye_material_image_vectors_delta_v2(bigint,integer) to authenticated;

-- Service-only cursor for a resumable, all-account backfill. Never returns
-- image bytes or private metadata to a browser session.
create or replace function public.shiye_material_image_backfill_v2(
  p_after_user text default '',p_after_asset text default '',p_limit integer default 20)
returns table(user_id text,asset_id text,blob_id text,image_hash text,storage_path text,feature_missing boolean)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
    p_limit not between 1 and 20 then
    raise exception '回填查询参数无效' using errcode='22023';
  end if;
  return query
    select a.user_id,a.id,a.record->>'blobId',
      coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')),
      b.record->>'storagePath',
      (f.asset_id is null or f.blob_id<>a.record->>'blobId' or
        f.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')))
    from public.shiye_records a
    join public.shiye_records b on b.user_id=a.user_id and b.store='blobs'
      and b.id=a.record->>'blobId'
    left join public.shiye_material_siglip2_vectors v
      on v.user_id=a.user_id and v.asset_id=a.id
    left join public.shiye_material_features f
      on f.user_id=a.user_id and f.asset_id=a.id
    where a.store='assets' and (a.user_id,a.id)>(p_after_user,p_after_asset)
      and a.id ~ '^[A-Za-z0-9_-]{1,100}$'
      and coalesce((a.record->>'hidden')::boolean,false)=false
      and coalesce((a.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((a.record->>'isCreativePreset')::boolean,false)=false
      and b.record->>'storageProvider'='cloudbase'
      and (v.asset_id is null or v.blob_id<>a.record->>'blobId' or
        v.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')) or
        v.model_key<>'siglip2-base-patch16-384-768-v1')
    order by a.user_id,a.id limit p_limit;
end $$;
revoke all on function public.shiye_material_image_backfill_v2(text,text,integer) from public,anon,authenticated;
grant execute on function public.shiye_material_image_backfill_v2(text,text,integer) to service_role;
notify pgrst,'reload schema';
commit;
