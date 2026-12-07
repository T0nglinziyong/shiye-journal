-- One account-scoped lookup for texture and colour evidence. Rank narrow IDs
-- first, then fetch each selected feature once, even if many regions hit it.
create or replace function public.shiye_material_match_candidates_v2(
  p_user_id text,p_words integer[],p_regions jsonb,
  p_texture_limit integer default 30,p_colour_limit integer default 16)
returns table(asset_id text,feature jsonb,overlap integer,score numeric,
  match_source text,region_index integer)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
     cardinality(p_words)>2400 or jsonb_typeof(p_regions)<>'array' or
     jsonb_array_length(p_regions)>24 or p_texture_limit<1 or
     p_texture_limit>40 or p_colour_limit<0 or p_colour_limit>24 then
    raise exception '匹配候选参数无效' using errcode='22023';
  end if;
  return query
    with query_words as (select distinct unnest(p_words) as word),
    hits as (
      select t.asset_id,count(*)::integer as overlap
      from query_words q join public.shiye_material_feature_tokens t
        on t.user_id=p_user_id and t.word=q.word
      group by t.asset_id
    ), texture_ranked as (
      select f.asset_id,h.overlap,
        round((h.overlap::numeric/sqrt(greatest(cardinality(f.words),1)::numeric)),3) as score
      from hits h join public.shiye_material_features f
        on f.user_id=p_user_id and f.asset_id=h.asset_id
      join public.shiye_records r on r.user_id=f.user_id and r.store='assets' and r.id=f.asset_id
      where coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash
        and r.record->>'blobId'=f.blob_id
        and coalesce((r.record->>'hidden')::boolean,false)=false
        and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
        and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
      order by score desc,h.overlap desc,f.asset_id
      limit p_texture_limit
    ), regions as (
      select (ordinality-1)::integer as idx,
        (value #>> '{labMedian,0}')::integer as l,
        (value #>> '{labMedian,1}')::integer as a,
        (value #>> '{labMedian,2}')::integer as b,
        greatest(.01,(value->>'ratio')::numeric) as aspect
      from jsonb_array_elements(p_regions) with ordinality
    ), colour_ranked as (
      select q.idx,f.asset_id,
        round((1/(1+abs(q.l-(f.feature #>> '{summary,labMedian,0}')::integer)/18.0+
          abs(q.a-(f.feature #>> '{summary,labMedian,1}')::integer)/14.0+
          abs(q.b-(f.feature #>> '{summary,labMedian,2}')::integer)/14.0+
          least(1.5,abs(ln(q.aspect/greatest(.01,
            (f.feature->>'width')::numeric/greatest(1,(f.feature->>'height')::numeric)))))*.5
          ))::numeric,4) as score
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
    ), colour_per_region as (
      select c.*,row_number() over(partition by c.idx order by c.score desc,c.asset_id) as rank
      from colour_ranked c
    ), colour_unique as (
      select c.asset_id,max(c.score) as score,
        (array_agg(c.idx order by c.score desc,c.idx))[1] as idx
      from colour_per_region c
      where c.rank<=2 and not exists(
        select 1 from texture_ranked t where t.asset_id=c.asset_id)
      group by c.asset_id
      order by max(c.score) desc,c.asset_id
      limit p_colour_limit
    ), selected as (
      select t.asset_id,t.overlap,t.score,'database'::text as source,null::integer as idx
      from texture_ranked t
      union all
      select c.asset_id,0,c.score,'color'::text,c.idx from colour_unique c
    )
    select f.asset_id,f.feature,s.overlap,s.score,s.source,s.idx
    from selected s join public.shiye_material_features f
      on f.user_id=p_user_id and f.asset_id=s.asset_id
    order by case when s.source='database' then 0 else 1 end,s.score desc,f.asset_id;
end $$;
revoke all on function public.shiye_material_match_candidates_v2(text,integer[],jsonb,integer,integer)
  from public,anon,authenticated;
grant execute on function public.shiye_material_match_candidates_v2(text,integer[],jsonb,integer,integer)
  to service_role;
