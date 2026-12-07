-- Rank each automatically proposed material independently. The old 24-region,
-- 24-colour global shortlist lost intact stickers on dense sheets even when
-- their FastSAM masks and indexed features existed. Keep the same RPC shape so
-- the worker can switch after this migration is installed.
create or replace function public.shiye_material_match_candidates_v2(
  p_user_id text,p_words integer[],p_regions jsonb,
  p_texture_limit integer default 40,p_colour_limit integer default 160)
returns table(asset_id text,feature jsonb,overlap integer,score numeric,
  match_source text,region_index integer)
language plpgsql security definer set search_path='' as $$
begin
  if coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role'),'')<>'service_role' or
     cardinality(p_words)>2400 or jsonb_typeof(p_regions)<>'array' or
     jsonb_array_length(p_regions)>192 or p_texture_limit<1 or
     p_texture_limit>40 or p_colour_limit<0 or p_colour_limit>180 or
     exists(select 1 from jsonb_array_elements(p_regions) q where
       q.value ? 'words' and (jsonb_typeof(q.value->'words')<>'array' or
       jsonb_array_length(q.value->'words')>288)) then
    raise exception '匹配候选参数无效' using errcode='22023';
  end if;
  return query
    with regions as (
      select (q.ordinality-1)::integer as idx,
        (q.value #>> '{labMedian,0}')::integer as l,
        (q.value #>> '{labMedian,1}')::integer as a,
        (q.value #>> '{labMedian,2}')::integer as b,
        greatest(.01::double precision,(q.value->>'ratio')::double precision) as aspect,
        array(select w::integer from jsonb_array_elements_text(
          coalesce(q.value->'words','[]'::jsonb)) w) as words
      from jsonb_array_elements(p_regions) with ordinality q
    ), eligible as (
      select f.asset_id,f.feature,f.words,
        (f.feature #>> '{summary,labMedian,0}')::integer as l,
        (f.feature #>> '{summary,labMedian,1}')::integer as a,
        (f.feature #>> '{summary,labMedian,2}')::integer as b,
        greatest(.01::double precision,
          (f.feature->>'width')::double precision /
          greatest(1,(f.feature->>'height')::integer)) as aspect
      from public.shiye_material_features f
      join public.shiye_records r on r.user_id=f.user_id and
        r.store='assets' and r.id=f.asset_id
      where f.user_id=p_user_id and f.feature->>'version' in ('3','4') and
        coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash and
        r.record->>'blobId'=f.blob_id and
        coalesce((r.record->>'hidden')::boolean,false)=false and
        coalesce((r.record->>'isProjectInternal')::boolean,false)=false and
        coalesce((r.record->>'isCreativePreset')::boolean,false)=false
    ), global_hits as (
      select t.asset_id,count(*)::integer as hits
      from (select distinct unnest(p_words) as word) q
      join public.shiye_material_feature_tokens t on
        t.user_id=p_user_id and t.word=q.word
      group by t.asset_id
    ), global_ranked as (
      select e.asset_id,g.hits,
        round(g.hits::numeric/sqrt(greatest(cardinality(e.words),1)::numeric),3) as rank_score
      from global_hits g join eligible e on e.asset_id=g.asset_id
      order by rank_score desc,g.hits desc,e.asset_id
      limit p_texture_limit
    ), region_hits as (
      select q.idx,t.asset_id,count(*)::integer as hits
      from regions q cross join lateral unnest(q.words) as rw(word)
      join public.shiye_material_feature_tokens t on
        t.user_id=p_user_id and t.word=rw.word
      group by q.idx,t.asset_id
    ), scored as (
      select q.idx,e.asset_id,coalesce(h.hits,0) as hits,
        round((1.0::double precision/(1.0+abs(q.l-e.l)/18.0::double precision+
          abs(q.a-e.a)/14.0::double precision+
          abs(q.b-e.b)/14.0::double precision+
          least(1.5::double precision,abs(ln(q.aspect/e.aspect)))*.5
          ))::numeric,4) as colour_score
      from regions q cross join eligible e
      left join region_hits h on h.idx=q.idx and h.asset_id=e.asset_id
    ), ranked as (
      select s.*,
        row_number() over(partition by s.idx order by s.hits desc,
          s.colour_score desc,s.asset_id) as texture_rank,
        row_number() over(partition by s.idx order by s.colour_score desc,
          s.hits desc,s.asset_id) as colour_rank
      from scored s
    ), regional as (
      select r.asset_id,max(r.hits) as hits,max(r.colour_score) as colour_score,
        (array_agg(r.idx order by r.hits desc,r.colour_score desc,r.idx))[1] as idx
      from ranked r where (r.hits>0 and r.texture_rank<=16) or r.colour_rank<=8
      group by r.asset_id
      order by max(r.colour_score) desc,max(r.hits) desc,r.asset_id
      limit p_colour_limit
    ), selected as (
      select g.asset_id,g.hits,g.rank_score as rank_score,
        'database'::text as source,r.idx from global_ranked g
      left join regional r on r.asset_id=g.asset_id
      union all
      select r.asset_id,r.hits,r.colour_score as rank_score,
        'segment'::text as source,r.idx from regional r
      where not exists(select 1 from global_ranked g where g.asset_id=r.asset_id)
    )
    select e.asset_id,e.feature,s.hits,round(s.rank_score::numeric,4),s.source,s.idx
    from selected s join eligible e on e.asset_id=s.asset_id
    order by case when s.source='database' then 0 else 1 end,
      s.rank_score desc,e.asset_id;
end $$;
