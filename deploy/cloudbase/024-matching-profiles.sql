-- Supplemental features only. Installing this migration opts in no accounts.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table if not exists public.shiye_matching_profiles_v1 (
 user_id text not null, asset_id text not null, blob_id text not null, image_hash text not null,
 model_key text not null, vector_revision bigint not null, profile jsonb not null,
 profile_version text not null default 'siglip2-121-v1', created_at timestamptz not null default now(),
 primary key(user_id,asset_id),
 foreign key(user_id,asset_id) references public.shiye_material_siglip2_vectors(user_id,asset_id) on delete cascade,
 check(profile->>'schema'='shiye.match/2' and jsonb_typeof(profile->'groups')='object')
);
alter table public.shiye_matching_profiles_v1 enable row level security;
revoke all on public.shiye_matching_profiles_v1 from public,anon,authenticated,service_role;
drop policy if exists owner_read_profiles_v1 on public.shiye_matching_profiles_v1;
create policy owner_read_profiles_v1 on public.shiye_matching_profiles_v1 for select to authenticated
 using(user_id=(select auth.uid()));
grant select on public.shiye_matching_profiles_v1 to authenticated;

-- One fixed mean of unit image vectors per opted-in account, never re-normalized.
-- Only a database operator can provision a scope. No public account lookup.
create table if not exists public.shiye_matching_scopes_v1 (
 scope text primary key check(scope ~ '^[a-z0-9_-]{1,48}$'),
 user_id text not null unique references public.shiye_accounts(user_id) on delete cascade,
 center real[] not null check(array_ndims(center)=1 and cardinality(center)=768)
);
alter table public.shiye_matching_scopes_v1 enable row level security;
revoke all on public.shiye_matching_scopes_v1 from public,anon,authenticated,service_role;

-- Only return the current matching image / measured summary pair.
create or replace view public.shiye_matching_sources_v1 as
 select v.user_id,v.asset_id,v.blob_id,v.image_hash,v.model_key,v.revision,v.embedding,
   v.appearance,f.feature->'summary' as visual
 from public.shiye_material_siglip2_vectors v
 join public.shiye_records r on r.user_id=v.user_id and r.store='assets' and r.id=v.asset_id
   and v.blob_id=r.record->>'blobId'
   and v.image_hash=coalesce(nullif(r.record->>'imageHash',''),'blob:'||(r.record->>'blobId'))
 join public.shiye_material_features f on f.user_id=v.user_id and f.asset_id=v.asset_id
   and f.blob_id=v.blob_id and f.image_hash=v.image_hash
 where v.model_key='siglip2-base-patch16-384-768-v1'
   and coalesce(r.record->>'hidden','false')<>'true'
   and coalesce(r.record->>'isProjectInternal','false')<>'true'
   and coalesce(r.record->>'isCreativePreset','false')<>'true'
   and coalesce(r.record->>'isBuiltinMaterial','false')<>'true'
   and coalesce(r.record->>'sourceIdentifier','')<>'shiye-current-builtin';
revoke all on public.shiye_matching_sources_v1 from public,anon,authenticated,service_role;

create or replace function public.shiye_matching_pending_v1(p_scope text,p_after text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare target public.shiye_matching_scopes_v1%rowtype; batch jsonb;
begin
 if current_setting('request.jwt.claim.role',true) is distinct from 'service_role' then
   raise exception 'Service role required' using errcode='28000';
 end if;
 select * into strict target from public.shiye_matching_scopes_v1 where scope=p_scope;
 select coalesce(jsonb_agg(jsonb_build_object(
   'assetId',s.asset_id,'revision',s.revision::text,'embedding',s.embedding::text,
   'visual',s.visual,'labHistogram',s.appearance->'labHistogram',
   'textureStats',s.appearance->'texture') order by s.asset_id),'[]'::jsonb) into batch
 from (
   select v.* from public.shiye_matching_sources_v1 v
   where v.user_id=target.user_id and v.asset_id>p_after and not exists (
     select 1 from public.shiye_matching_profiles_v1 p
     where p.user_id=v.user_id and p.asset_id=v.asset_id and p.vector_revision=v.revision
       and p.model_key=v.model_key and p.image_hash=v.image_hash and p.blob_id=v.blob_id
       and p.profile_version='siglip2-121-v1')
   order by v.asset_id limit 20
 ) s;
 return jsonb_build_object('version','siglip2-121-v1','items',batch,
   'center',case when jsonb_array_length(batch)>0 then target.center end);
end $$;
revoke all on function public.shiye_matching_pending_v1(text,text) from public,anon,authenticated;
grant execute on function public.shiye_matching_pending_v1(text,text) to service_role;

create or replace function public.shiye_matching_commit_v1(p_scope text,p_version text,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare who text; item jsonb; src record; k text; n integer; a jsonb; written integer:=0;
begin
 if current_setting('request.jwt.claim.role',true) is distinct from 'service_role' then
   raise exception 'Service role required' using errcode='28000';
 end if;
 select user_id into strict who from public.shiye_matching_scopes_v1 where scope=p_scope for share;
 if p_version is distinct from 'siglip2-121-v1' or jsonb_typeof(p_items) is distinct from 'array'
   or jsonb_array_length(p_items) not between 1 and 20 or octet_length(p_items::text)>200000 then
   raise exception 'Invalid profile batch';
 end if;
 for item in select value from jsonb_array_elements(p_items) order by value->>'assetId' loop
   -- Compare and lock before writing. Re-read physical measurements from the database.
   select * into src from public.shiye_matching_sources_v1
    where user_id=who and asset_id=item->>'assetId' and revision::text=item->>'revision' for share;
   if not found then continue; end if;
   for k,n in select * from (values ('role',10),('content',13),('layout',24),('color',21),
     ('shape',6),('style',6),('texture',5),('mood',6),('theme',30)) groups_v1 loop
     a:=item->'groups'->k;
     if jsonb_typeof(a) is distinct from 'array' or jsonb_array_length(a)<>n or
       exists(select 1 from jsonb_array_elements(a) where jsonb_typeof(value)<>'number'
         or (value::text)::numeric not between 0 and 1) or
       abs(1-(select sum(value::numeric) from jsonb_array_elements_text(a)))>.00001 or
       jsonb_typeof(item->'evidence'->k) is distinct from 'number' or
       (item->'evidence'->>k)::numeric not between 0 and 1 then
       raise exception 'Invalid profile distribution';
     end if;
   end loop;
   insert into public.shiye_matching_profiles_v1 as prev
    (user_id,asset_id,blob_id,image_hash,model_key,vector_revision,profile_version,profile)
   values(who,src.asset_id,src.blob_id,src.image_hash,src.model_key,src.revision,p_version,
    jsonb_build_object('schema','shiye.match/2','modelKey',src.model_key,
      'encoderRevision','f775b65a79762255128c981547af89addcfe0f88',
      'groups',item->'groups','evidence',item->'evidence','visual',src.visual,
      'labHistogram',src.appearance->'labHistogram','textureStats',src.appearance->'texture'))
   on conflict(user_id,asset_id) do update set
    blob_id=excluded.blob_id,image_hash=excluded.image_hash,model_key=excluded.model_key,
    vector_revision=excluded.vector_revision,profile_version=excluded.profile_version,
    profile=excluded.profile,created_at=now()
   where (prev.vector_revision,prev.profile_version,prev.blob_id,prev.image_hash,prev.model_key)
     is distinct from (excluded.vector_revision,excluded.profile_version,excluded.blob_id,excluded.image_hash,excluded.model_key);
   if found then written:=written+1; end if;
 end loop;
 return written;
end $$;
revoke all on function public.shiye_matching_commit_v1(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.shiye_matching_commit_v1(text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
