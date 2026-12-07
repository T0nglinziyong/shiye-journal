-- A user-drawn region gets its own shortlist. Colour is deliberately unbounded:
-- even a textureless or strongly recoloured region has a reviewable best match
-- when this account has indexed materials. This never confirms stock usage.
create or replace function public.shiye_material_match_manual_candidates_v1(
  p_user_id text,p_regions jsonb)
returns table(asset_id text,feature jsonb,overlap integer,score numeric,
  match_source text,region_index integer)
language plpgsql security definer set search_path='' as $$
begin
  if current_setting('request.jwt.claim.role',true)<>'service_role' or
     jsonb_typeof(p_regions)<>'array' or jsonb_array_length(p_regions)>6 or
     exists(select 1 from jsonb_array_elements(p_regions) q where
       jsonb_typeof(q->'words')<>'array' or jsonb_array_length(q->'words')>288) then
    raise exception '手动匹配参数无效' using errcode='22023';
  end if;
  return query
    with regions as (
      select (q.value->>'manualIndex')::integer as idx,
        (q.value #>> '{labMedian,0}')::integer as l,
        (q.value #>> '{labMedian,1}')::integer as a,
        (q.value #>> '{labMedian,2}')::integer as b,
        greatest(.01,(q.value->>'ratio')::numeric) as aspect,
        array(select x::integer from jsonb_array_elements_text(q.value->'words') x) as words
      from jsonb_array_elements(p_regions) q
    ), eligible as (
      select f.asset_id,f.feature,f.words
      from public.shiye_material_features f
      join public.shiye_records r on r.user_id=f.user_id and r.store='assets' and r.id=f.asset_id
      where f.user_id=p_user_id and f.feature->>'version' in ('3','4')
        and coalesce(r.record->>'imageHash','blob:'||(r.record->>'blobId'))=f.image_hash
        and r.record->>'blobId'=f.blob_id
        and coalesce((r.record->>'hidden')::boolean,false)=false
        and coalesce((r.record->>'isProjectInternal')::boolean,false)=false
        and coalesce((r.record->>'isCreativePreset')::boolean,false)=false
    ), texture_hits as (
      select q.idx,t.asset_id,count(*)::integer as overlap
      from regions q
      cross join lateral unnest(q.words) as query_word(value)
      join public.shiye_material_feature_tokens t on t.user_id=p_user_id and t.word=query_word.value
      group by q.idx,t.asset_id
    ), scored as (
      select q.idx,e.asset_id,coalesce(h.overlap,0) as overlap,
        round((1/(1+abs(q.l-(e.feature #>> '{summary,labMedian,0}')::integer)/18.0+
          abs(q.a-(e.feature #>> '{summary,labMedian,1}')::integer)/14.0+
          abs(q.b-(e.feature #>> '{summary,labMedian,2}')::integer)/14.0+
          least(1.5,abs(ln(q.aspect/greatest(.01,
            (e.feature->>'width')::numeric/greatest(1,(e.feature->>'height')::numeric)))))*.5
          ))::numeric,4) as colour_score,
        e.feature
      from regions q cross join eligible e
      left join texture_hits h on h.idx=q.idx and h.asset_id=e.asset_id
    ), ranked as (
      select s.*,
        row_number() over(partition by s.idx order by s.overlap desc,s.colour_score desc,s.asset_id) as texture_rank,
        row_number() over(partition by s.idx order by s.colour_score desc,s.overlap desc,s.asset_id) as colour_rank
      from scored s
    )
    select r.asset_id,r.feature,r.overlap,
      (r.colour_score+least(1,r.overlap::numeric/12))::numeric as score,
      'manual'::text,r.idx
    from ranked r where r.texture_rank<=8 or r.colour_rank<=4
    order by r.idx,(r.colour_score+least(1,r.overlap::numeric/12)) desc,r.asset_id;
end $$;
revoke all on function public.shiye_material_match_manual_candidates_v1(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.shiye_material_match_manual_candidates_v1(text,jsonb)
  to service_role;
