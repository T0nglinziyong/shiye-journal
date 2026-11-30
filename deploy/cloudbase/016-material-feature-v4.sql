-- Reindex small files without the old 50%-of-source cap. The old v4 two-bit
-- packing remains readable, but new small-file indexes prefer full 4-bit SIFT.
-- Missing legacy file-size metadata is covered when the old point count is low.
update public.shiye_material_features f
set image_hash='reindex-small-full:'||f.image_hash
from public.shiye_records a
where a.user_id=f.user_id and a.store='assets' and a.id=f.asset_id
  and f.feature->>'version' in ('3','4')
  and (case when a.record->>'fileSizeBytes' ~ '^[0-9]{1,9}$'
            then (a.record->>'fileSizeBytes')::bigint<=65536 else false end
       or (f.feature->>'version'='4' and (f.feature->>'count')::integer<90)
       or (f.feature->>'version'='3' and (f.feature->>'count')::integer<90))
  and f.image_hash not like 'reindex-small-full:%';

create index if not exists shiye_material_feature_lab_l_v4
  on public.shiye_material_features(user_id,
    ((feature #>> '{summary,labMedian,0}')::integer))
  where feature->>'version' in ('3','4');

create or replace function public.shiye_material_region_candidates_v1(
  p_user_id text,p_regions jsonb,p_limit integer default 3)
returns table(region_index integer,asset_id text,feature jsonb,score numeric)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
     jsonb_typeof(p_regions)<>'array' or jsonb_array_length(p_regions)>24 or
     p_limit<1 or p_limit>8 then
    raise exception '分割候选参数无效' using errcode='22023';
  end if;
  return query
    with regions as (
      select (ordinality-1)::integer as idx,
        (value #>> '{labMedian,0}')::integer as l,
        (value #>> '{labMedian,1}')::integer as a,
        (value #>> '{labMedian,2}')::integer as b,
        greatest(0.01,(value->>'ratio')::numeric) as aspect
      from jsonb_array_elements(p_regions) with ordinality
    ), ranked as (
      select q.idx,f.asset_id,f.feature,
        (abs(q.l-(f.feature #>> '{summary,labMedian,0}')::integer)/18.0+
         abs(q.a-(f.feature #>> '{summary,labMedian,1}')::integer)/14.0+
         abs(q.b-(f.feature #>> '{summary,labMedian,2}')::integer)/14.0+
         least(1.5,abs(ln(q.aspect / greatest(0.01,
           (f.feature->>'width')::numeric/greatest(1,(f.feature->>'height')::numeric)))))*0.5
        ) as distance
      from regions q
      join public.shiye_material_features f on f.user_id=p_user_id
        and f.feature->>'version' in ('3','4')
        and (f.feature #>> '{summary,labMedian,0}')::integer between q.l-55 and q.l+55
      join public.shiye_records r on r.user_id=f.user_id and r.store='assets' and r.id=f.asset_id
      where coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash
        and r.record->>'blobId'=f.blob_id
        and coalesce((r.record->>'hidden')::boolean,false)=false
        and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
        and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
    ), ordered as (
      select ranked.*,row_number() over(partition by ranked.idx order by ranked.distance,ranked.asset_id) as rank
      from ranked
    )
    select ordered.idx,ordered.asset_id,ordered.feature,
      round((1/(1+ordered.distance))::numeric,4)
    from ordered where ordered.rank<=p_limit
    order by ordered.idx,ordered.rank;
end $$;
revoke all on function public.shiye_material_region_candidates_v1(text,jsonb,integer)
  from public,anon,authenticated;
grant execute on function public.shiye_material_region_candidates_v1(text,jsonb,integer)
  to service_role;
