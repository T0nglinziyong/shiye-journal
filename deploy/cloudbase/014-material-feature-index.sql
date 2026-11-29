-- One image version produces one reusable SIFT feature set. The inverted
-- token table lets one account-scoped database query return ranked matches.
create table if not exists public.shiye_material_features (
  user_id text not null references public.shiye_accounts(user_id) on delete cascade,
  asset_id text not null,
  blob_id text not null,
  image_hash text not null,
  words integer[] not null,
  feature jsonb not null,
  indexed_at timestamptz not null default now(),
  primary key (user_id, asset_id)
);
create index if not exists shiye_material_features_words on public.shiye_material_features using gin(words);
alter table public.shiye_material_features enable row level security;
revoke all on public.shiye_material_features from public,anon,authenticated;
create table if not exists public.shiye_material_feature_tokens (
  user_id text not null,
  word integer not null,
  asset_id text not null,
  primary key(user_id,word,asset_id),
  foreign key(user_id,asset_id) references public.shiye_material_features(user_id,asset_id) on delete cascade
);
create index if not exists shiye_material_feature_tokens_asset on public.shiye_material_feature_tokens(user_id,asset_id);
alter table public.shiye_material_feature_tokens enable row level security;
revoke all on public.shiye_material_feature_tokens from public,anon,authenticated;

create or replace function public.shiye_prune_material_features_v1()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.store<>'assets' then return null; end if;
  if tg_op='DELETE' then
    delete from public.shiye_material_features where user_id=old.user_id and asset_id=old.id;
  elsif new.record->>'blobId' is distinct from old.record->>'blobId' or
        new.record->>'imageHash' is distinct from old.record->>'imageHash' or
        new.record->>'hidden'='true' then
    delete from public.shiye_material_features where user_id=old.user_id and asset_id=old.id;
  end if;
  return null;
end $$;
drop trigger if exists shiye_prune_material_features on public.shiye_records;
create trigger shiye_prune_material_features after update or delete on public.shiye_records
  for each row execute function public.shiye_prune_material_features_v1();

create or replace function public.shiye_upsert_material_features_v1(p_user_id text,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb; asset jsonb; count_written integer := 0;
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' then
    raise exception '服务端权限不足' using errcode='28000';
  end if;
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)>24 then
    raise exception '索引批次无效' using errcode='22023';
  end if;
  for item in select value from jsonb_array_elements(p_items) loop
    select record into asset from public.shiye_records
      where user_id=p_user_id and store='assets' and id=item->>'assetId';
    if asset is null or asset->>'blobId'<>item->>'blobId' or
       coalesce(asset->>'imageHash','blob:'||(asset->>'blobId'))<>item->>'imageHash' then continue; end if;
    if jsonb_typeof(item->'words')<>'array' or jsonb_array_length(item->'words')>3000 or
       jsonb_typeof(item->'feature')<>'object' or length((item->'feature')::text)>250000 then
      raise exception '素材特征无效' using errcode='22023';
    end if;
    insert into public.shiye_material_features(user_id,asset_id,blob_id,image_hash,words,feature)
      select p_user_id,item->>'assetId',item->>'blobId',item->>'imageHash',
             array(select value::integer from jsonb_array_elements_text(item->'words')),item->'feature'
      on conflict(user_id,asset_id) do update set blob_id=excluded.blob_id,
        image_hash=excluded.image_hash,words=excluded.words,feature=excluded.feature,indexed_at=now();
    delete from public.shiye_material_feature_tokens
      where user_id=p_user_id and asset_id=item->>'assetId';
    insert into public.shiye_material_feature_tokens(user_id,word,asset_id)
      select p_user_id,value::integer,item->>'assetId'
      from (select distinct value from jsonb_array_elements_text(item->'words')) unique_words;
    count_written := count_written+1;
  end loop;
  return count_written;
end $$;
revoke all on function public.shiye_upsert_material_features_v1(text,jsonb) from public,anon,authenticated;
grant execute on function public.shiye_upsert_material_features_v1(text,jsonb) to service_role;

create or replace function public.shiye_material_feature_missing_v1(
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
    left join public.shiye_material_features f on f.user_id=a.user_id and f.asset_id=a.id
    where a.user_id=p_user_id and a.store='assets' and a.id>p_after
      and (p_asset_ids is null or a.id=any(p_asset_ids))
      and a.id ~ '^[A-Za-z0-9_-]{1,100}$'
      and coalesce((a.record->>'hidden')::boolean,false)=false
      and coalesce((a.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((a.record->>'isCreativePreset')::boolean,false)=false
      and b.record->>'storageProvider'='cloudbase'
      and (f.asset_id is null or f.blob_id<>a.record->>'blobId' or
           f.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')))
    order by a.id limit p_limit;
end $$;
revoke all on function public.shiye_material_feature_missing_v1(text,text,integer,text[]) from public,anon,authenticated;
grant execute on function public.shiye_material_feature_missing_v1(text,text,integer,text[]) to service_role;

create or replace function public.shiye_material_feature_candidates_v1(
  p_user_id text,p_words integer[],p_limit integer default 80)
returns table(asset_id text,feature jsonb,overlap integer,score numeric)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
     cardinality(p_words)>6000 or p_limit<1 or p_limit>120 then
    raise exception '候选检索参数无效' using errcode='22023';
  end if;
  return query
    with query_words as (select distinct unnest(p_words) as word),
    hits as (
      select t.asset_id,count(*)::integer as overlap
      from query_words q join public.shiye_material_feature_tokens t
        on t.user_id=p_user_id and t.word=q.word
      group by t.asset_id
    )
    select f.asset_id,f.feature,h.overlap,
      round((h.overlap::numeric/sqrt(greatest(cardinality(f.words),1)::numeric)),3) as score
    from hits h join public.shiye_material_features f
      on f.user_id=p_user_id and f.asset_id=h.asset_id
    join public.shiye_records r on r.user_id=f.user_id and r.store='assets' and r.id=f.asset_id
    where coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash
      and r.record->>'blobId'=f.blob_id
      and coalesce((r.record->>'hidden')::boolean,false)=false
      and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
    order by 4 desc, 3 desc, f.asset_id
    limit p_limit;
end $$;
revoke all on function public.shiye_material_feature_candidates_v1(text,integer[],integer) from public,anon,authenticated;
grant execute on function public.shiye_material_feature_candidates_v1(text,integer[],integer) to service_role;

-- Index preparation is separate from matching. This exposes only stale IDs,
-- never image paths or another account's feature records.
create or replace function public.shiye_material_feature_missing_ids_v1()
returns table(asset_id text) language plpgsql security definer set search_path='' as $$
declare who text := auth.uid();
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  return query
    select a.id from public.shiye_records a
    join public.shiye_records b on b.user_id=a.user_id and b.store='blobs'
      and b.id=a.record->>'blobId'
    left join public.shiye_material_features f on f.user_id=a.user_id and f.asset_id=a.id
    where a.user_id=who and a.store='assets'
      and a.id ~ '^[A-Za-z0-9_-]{1,100}$'
      and coalesce((a.record->>'hidden')::boolean,false)=false
      and coalesce((a.record->>'isProjectInternal')::boolean,false)=false
      and coalesce((a.record->>'isCreativePreset')::boolean,false)=false
      and b.record->>'storageProvider'='cloudbase'
      and (f.asset_id is null or f.blob_id<>a.record->>'blobId' or
           f.image_hash<>coalesce(a.record->>'imageHash','blob:'||(a.record->>'blobId')))
    order by a.id limit 5000;
end $$;
revoke all on function public.shiye_material_feature_missing_ids_v1() from public,anon;
grant execute on function public.shiye_material_feature_missing_ids_v1() to authenticated;

alter table public.shiye_compute_jobs drop constraint if exists shiye_compute_jobs_kind_check;
alter table public.shiye_compute_jobs add constraint shiye_compute_jobs_kind_check
  check (kind in ('material-recognition','material-segmentation','journal-material-match','material-feature-index'));
alter table public.shiye_compute_jobs drop constraint if exists shiye_compute_jobs_model_check;
alter table public.shiye_compute_jobs add constraint shiye_compute_jobs_model_check
  check (model in ('sam2-tiny','sam2-small','sam2-large','sift-v1','sift-v2'));

create or replace function public.shiye_enqueue_compute_job_v1(
  p_id uuid,p_request_id uuid,p_kind text,p_model text,p_parameters jsonb,p_input_path text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who text := auth.uid(); row public.shiye_compute_jobs%rowtype; ids jsonb;
begin
  if who is null or not exists(select 1 from public.shiye_accounts where user_id=who) then
    raise exception '请先登录拾页账号' using errcode='28000';
  end if;
  if not ((p_kind in ('material-recognition','material-segmentation') and
           p_model in ('sam2-tiny','sam2-small','sam2-large')) or
          (p_kind='journal-material-match' and p_model='sift-v2') or
          (p_kind='material-feature-index' and p_model='sift-v2')) or
     jsonb_typeof(p_parameters)<>'object' or pg_catalog.length(p_parameters::text)>2048 then
    raise exception '识别任务参数无效' using errcode='22023';
  end if;
  if p_kind='material-feature-index' then
    ids := p_parameters->'assetIds';
    if p_input_path<>who||'/compute/'||p_id::text||'/index' or
       jsonb_typeof(ids)<>'array' or jsonb_array_length(ids)<1 or jsonb_array_length(ids)>20 or
       exists(select 1 from jsonb_array_elements_text(ids) as v(value)
         where length(value)>100 or value !~ '^[A-Za-z0-9_-]+$') then
      raise exception '索引素材编号无效' using errcode='22023';
    end if;
  elsif p_input_path<>who||'/compute/'||p_id::text||'/input.png' or
      not exists(select 1 from storage.objects where bucket_id='shiye-private' and name=p_input_path) then
    raise exception '识别输入尚未上传' using errcode='22023';
  end if;
  insert into public.shiye_compute_jobs(id,user_id,request_id,kind,model,parameters,input_path)
    values(p_id,who,p_request_id,p_kind,p_model,p_parameters,p_input_path)
    on conflict (user_id,request_id) do nothing;
  select * into row from public.shiye_compute_jobs where user_id=who and request_id=p_request_id;
  if row.id<>p_id or row.kind<>p_kind or row.model<>p_model or row.parameters<>p_parameters or row.input_path<>p_input_path then
    raise exception '任务幂等编号已用于不同输入' using errcode='22023';
  end if;
  return pg_catalog.jsonb_build_object('id',row.id,'status',row.status);
end $$;
revoke all on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) from public,anon;
grant execute on function public.shiye_enqueue_compute_job_v1(uuid,uuid,text,text,jsonb,text) to authenticated;
